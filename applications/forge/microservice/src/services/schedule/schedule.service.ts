import { BadRequestException, Injectable, NotFoundException, type OnApplicationBootstrap } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Dataset, Forge, Foundations, Library } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { afterCommit } from '@quarry/platform-kernel/db/transactional';
import { QueueManager } from '@quarry/platform-kernel/infra/queue';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { Purges } from '@quarry/platform-kernel/services/Library/services/trash/purges.decorator';
import { ForgeService } from '../../forge.service';
import { RecipeService } from '../recipe/recipe.service';
import { ScheduleRepository, type ScheduleDefinition } from './schedule.repository';

import API          = Forge.API;
import Build        = Forge.Build;
import FireSchedule = Forge.Queue.FireSchedule;
import Job          = Forge.Job;
import Recipe       = Forge.Recipe;
import Schedule     = Forge.Schedule;
import Resource     = Library.Resource;
import Transaction  = Catalog.Transaction;

const log = System.log.withContext('Schedules');

const SERVICE = Principal.SELF('forge.schedules');

// Indexed from their datasets' commits, never built by a user's schedule (docs/design/ontology-indexer.md §5).
const UNSCHEDULABLE: ReadonlySet<Resource.Type> = new Set(['object-type', 'link-type']);


// Schedules: a build started on its own, at the times a cron names or on datasets' events (docs/design/schedules.md).
//
// A firing starts a build of its target as its owner, and records the outcome on the schedule: the build it started,
// or why it started none.
//
// Time triggers are BullMQ job schedulers on forge.fire-schedule, one per schedule, keyed by its RID. Postgres holds
// the schedules; Redis, which runs without persistence, only their timers: they're reloaded on boot and whenever its
// connection is ready again. Event triggers come from Catalog's DatasetUpdated and Forge's own JobSucceeded, through
// Forge.EventListener.
@Injectable()
export class ScheduleService implements OnApplicationBootstrap {

    constructor(
        private readonly gatekeeper: GatekeeperService,
        private readonly forge:      ForgeService,
        private readonly recipes:    RecipeService,
        private readonly repository: ScheduleRepository,
        private readonly queues:     QueueManager,
    ) {}



    public async onApplicationBootstrap(): Promise<void> {

        await this.reloadTimers();

        this.queues.onReady(() => {
            this.reloadTimers().catch(error => log.error('Reloading schedule timers failed', { error: String(error) }));
        });
    }



    // Write on its folder is RLS's call on the insert. Its builds run as its creator.
    public async create(principal: Principal.User, request: API.Schedule.Create.Request): Promise<Schedule> {

        const { parentRid, name, description, ...definition } = request;

        await this.assertDefinition(principal, definition);

        const schedule = await this.repository.create(principal, {
            ...definition,
            rid:      Schedule.createRid(),
            name,
            description,
            parentRid,
            ownerRid: principal.userRid,
        });

        await this.setTimer(schedule);

        log.info(`Created ${schedule.rid}`);

        return schedule;
    }



    public async get(principal: Principal, rid: Schedule.Rid): Promise<Schedule> {

        const schedule = await this.repository.get(principal, rid);

        if (!schedule)
            throw new NotFoundException('Not found');

        return schedule;
    }



    public async list(principal: Principal, request: API.Schedule.List.Request): Promise<API.Schedule.List.Response> {
        return this.repository.list(principal, request);
    }



    public async replace(principal: Principal, rid: Schedule.Rid, definition: ScheduleDefinition): Promise<Schedule> {

        await this.assertDefinition(principal, definition);

        const schedule = await this.repository.replace(principal, rid, definition);

        await this.setTimer(schedule);

        return schedule;
    }



    public async setPaused(principal: Principal, rid: Schedule.Rid, paused: boolean): Promise<Schedule> {

        const schedule = await this.repository.setPaused(principal, rid, paused);

        await this.setTimer(schedule);

        return schedule;
    }



    // Fired now, by hand: its build runs as the caller, who needs what a build of its target needs.
    public async run(principal: Principal.User, rid: Schedule.Rid): Promise<Schedule> {

        const schedule = await this.get(principal, rid);

        return this.fire(principal, schedule);
    }



    // Its timer went off: forge.fire-schedule. Trashed, or in a trashed folder, it keeps its timer but doesn't fire.
    public async fireOnTime(rid: Schedule.Rid): Promise<void> {

        const schedule = await this.repository.get(SERVICE, rid);

        if (!schedule)
            return;

        await this.fire(this.getOwner(schedule), schedule);
    }



    // A dataset has a new version: the schedules that fire on its update, unless its build is one they started.
    public async fireOnUpdate(transaction: Transaction): Promise<void> {

        if (transaction.branch !== Foundations.MAIN_BRANCH)
            return;

        let buildRid: Build.Rid | null = null;

        if (transaction.provenance.type === 'forge-job')
            buildRid = transaction.provenance.buildRid;

        await this.fireTriggered('dataset-updated', [Dataset.Rid.parse(transaction.targetRid)], buildRid);
    }



    // A job succeeded: the schedules that fire on a build of what it wrote, unless its build is one they started.
    public async fireOnBuilt(job: Job): Promise<void> {

        const recipe = await this.recipes.get(SERVICE, job.recipeRid);

        if (recipe.branch !== Foundations.MAIN_BRANCH)
            return;

        const datasetRids = Recipe.getDatasetOutputs(recipe).map(output => output.targetRid);

        await this.fireTriggered('dataset-built', datasetRids, job.buildRid);
    }



    // Each schedule once, however many of the datasets it fires on: none whose own build caused the event.
    private async fireTriggered(
        event:       Schedule.Trigger.Event,
        datasetRids: Dataset.Rid[],
        buildRid:    Build.Rid | null,
    ): Promise<void> {

        const triggered: Record<Schedule.Rid, Schedule> = {};

        for (const datasetRid of datasetRids)
            for (const schedule of await this.repository.listTriggeredBy(SERVICE, event, datasetRid))
                triggered[schedule.rid] = schedule;

        if (Object.keys(triggered).length === 0)
            return;

        const startedBy = await this.getStartingSchedule(buildRid);

        for (const schedule of Object.values(triggered))
            if (schedule.rid !== startedBy)
                await this.fire(this.getOwner(schedule), schedule);
    }



    // The schedule whose build this is: null for a build started by hand, or no build at all (an upload).
    private async getStartingSchedule(buildRid: Build.Rid | null): Promise<Schedule.Rid | null> {

        if (!buildRid)
            return null;

        const { build } = await this.forge.getBuild(SERVICE, buildRid);

        return build.scheduleRid;
    }



    // The firing and any build it started must commit together.
    @Transactional()
    private async fire(principal: Principal, schedule: Schedule): Promise<Schedule> {

        let firing: Schedule.Firing;

        try {
            const request = API.Build.Create.Request.parse({
                target:          schedule.target,
                forceBuild:      schedule.forceBuild,
                failureStrategy: schedule.failureStrategy,
            });

            const { build } = await this.forge.startBuild(principal, request, schedule.rid);

            firing = {
                at:       new Date(),
                outcome:  'started',
                buildRid: build.rid,
                message:  null,
            };
        }
        catch (error) {
            firing = {
                at:       new Date(),
                outcome:  'failed',
                buildRid: null,
                message:  error instanceof Error ? error.message : String(error),
            };
        }

        const updated = await this.repository.recordFiring(SERVICE, schedule.rid, firing);

        afterCommit(SERVICE, `forge.schedule.fired:${schedule.rid}`, () => {
            log.info(`Fired ${schedule.rid}: ${firing.outcome}`, {
                buildRid: firing.buildRid,
                message:  firing.message,
            });
        });

        return updated;
    }



    // No object or link types, no event on a dataset it builds itself; write on what it builds, read on what it watches.
    private async assertDefinition(principal: Principal, definition: ScheduleDefinition): Promise<void> {

        const { trigger, target } = definition;
        const targetRids = new Set(target.resourceRids);

        for (const rid of targetRids)
            if (UNSCHEDULABLE.has(Resource.getType(rid)))
                throw new BadRequestException('A schedule can\'t build object types or link types: they\'re indexed from their datasets');

        await this.gatekeeper.assertAll(principal, 'write', target.resourceRids);

        if (trigger.type === 'event') {
            for (const datasetRid of trigger.datasetRids)
                if (targetRids.has(datasetRid))
                    throw new BadRequestException(`A schedule can't fire on ${datasetRid}: it builds it, so it would fire itself`);

            await this.gatekeeper.assertAll(principal, 'read', trigger.datasetRids);
        }
    }



    // What its builds run as: its owner, named as the schedule acting for them.
    private getOwner(schedule: Schedule): Principal.Delegate {
        return Principal.delegate(schedule.ownerRid, Schedule.getVia(schedule.rid));
    }



    // Its timer, as the schedule is now: a time trigger's when it isn't paused, none otherwise.
    private async setTimer(schedule: Schedule): Promise<void> {

        const { trigger } = schedule;

        if (trigger.type === 'time' && !schedule.paused)
            await this.queues.upsertScheduler(
                FireSchedule.Definition,
                schedule.rid,
                { pattern: trigger.cron, tz: trigger.timeZone },
                { scheduleRid: schedule.rid },
            );
        else
            await this.queues.removeScheduler(FireSchedule.Definition, schedule.rid);
    }



    // Redis's timers made what Postgres says: every active time schedule's set, any other removed.
    private async reloadTimers(): Promise<void> {

        const schedules = await this.repository.listTimeTriggered(SERVICE);
        const active    = new Set<Schedule.Rid>();

        for (const schedule of schedules) {
            active.add(schedule.rid);

            await this.setTimer(schedule);
        }

        for (const id of await this.queues.schedulerIds(FireSchedule.Definition)) {
            // Redis's keys are untyped; setTimer is all that writes them.
            const rid = Schedule.Rid.parse(id);

            if (!active.has(rid))
                await this.queues.removeScheduler(FireSchedule.Definition, rid);
        }

        log.info(`Reloaded ${schedules.length} schedule timer(s)`);
    }



    // Its timer first: outside Postgres, so a crash leaves the row for the rerun.
    @Purges('schedule')
    private async purge(rid: Schedule.Rid): Promise<void> {

        await this.queues.removeScheduler(FireSchedule.Definition, rid);
        await this.repository.delete(SERVICE, rid);
    }
}
