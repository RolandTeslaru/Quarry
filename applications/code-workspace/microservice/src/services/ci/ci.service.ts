import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CodeWorkspace, type Foundations } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { RealtimeService } from '@quarry/platform-kernel/services/Realtime/realtime.service';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { DurableQueueHandle, InjectDurableQueue } from '@quarry/platform-kernel/infra/durable';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { IdentityService } from '@quarry/platform-kernel/services/Identity/identity.service';
import { CheckRunRepository, type NewCheckRun, type QueuedCheckRuns } from './check-run/check-run.repository';
import { GitRepos } from '../git/git-repos';
import { getErrorMessage, getLogTail, getParseFailedSteps, layOutSteps, readCheckConfig } from './check-config';
import { PublisherService } from '../publisher/publisher.service';

import CI            = CodeWorkspace.CI;
import CheckRun      = CI.Check.Run;
import Event         = CodeWorkspace.Event;
import Git           = CodeWorkspace.Git;
import ListCheckRuns = CI.API.ListCheckRuns;

const WORKER = Principal.SELF('code-workspace.check-worker');
const SWEEP  = Principal.SELF('code-workspace.sweep.check-runs');

// The longest step is 30 minutes: silent longer than this, the worker died.
const SILENT_MINUTES = 35;


// A check run per pushed branch head, one at a time per workspace (docs/design/code-workspaces/checks.md):
//
//   1. queued on a push, canceling the branch's older runs; scheduled once the workspace is free
//   2. taken by the worker (take), each step reported as it ends (reportStep)
//   3. finished by the worker: a passing run publishes its recipes; the workspace's next is scheduled
//   4. failed by the sweep when its worker goes silent
@Injectable()
export class CIService {

    private readonly log = System.log.withContext('CodeWorkspace.CI');

    constructor(
        private readonly gatekeeper:    GatekeeperService,
        private readonly repository:    CheckRunRepository,
        private readonly gitRepos:      GitRepos,
        private readonly identity:      IdentityService,
        private readonly realtime:      RealtimeService,
        private readonly publisher:     PublisherService,
        @InjectDurableQueue(CI.DurableQueue.RunCheck)
        private readonly runCheckQueue: DurableQueueHandle<typeof CI.Queue.RunCheck.Definition>,
    ) {}



    // Never throws: the push has already succeeded.
    public async queueChecksForPush(
        principal: Principal.User,
        rid:       CodeWorkspace.Rid,
        before:    Git.Heads,
    ): Promise<void> {
        try {
            const moved = await this.gitRepos.getMovedHeads(rid, before);

            if (Object.keys(moved).length > 0)
                await this.queueChecksForMovedHeads(principal, rid, moved);
        }
        catch (error) {
            this.log.error(`Couldn't queue checks for a push to ${rid}`, { error });
        }
    }



    public async queueChecksForMovedHeads(
        principal: Principal.User,
        rid:       CodeWorkspace.Rid,
        moved:     Git.Heads,
    ): Promise<QueuedCheckRuns> {

        const runs: NewCheckRun[] = [];

        for (const [branch, commit] of Object.entries(moved) as [Foundations.Branch, Git.Commit][]) {
            try {
                const config = await readCheckConfig(this.gitRepos, rid, commit);

                runs.push({
                    branch,
                    commit,
                    steps:   layOutSteps(config),
                    failure: null,
                });
            }
            catch (error) {
                const message = getErrorMessage(error);

                runs.push({
                    branch,
                    commit,
                    steps:   getParseFailedSteps(message),
                    failure: { step: CheckRun.PARSE_STEP, message },
                });
            }
        }

        // Also cancels the branches' older runs, and schedules one if the workspace is free.
        const queued  = await this.repository.queue(principal, rid, runs);
        const waiting = queued.queued.filter(checkRun => checkRun.rid !== queued.scheduled?.rid);

        this.emitUpdated(queued.canceled);
        this.emitUpdated(waiting);

        if (queued.scheduled) {
            this.emitUpdated([queued.scheduled]);
            await this.runCheckQueue.relay();
        }

        return queued;
    }



    @SecurityGate('read')
    public async listCheckRuns(
        principal: Principal,
        rid:       CodeWorkspace.Rid,
        query:     ListCheckRuns.Query,
    ): Promise<ListCheckRuns.Response> {

        const { branch, before, limit } = query;

        // One more than a page: if it comes back, there's a next page.
        const runs = await this.repository.list(principal, rid, {
            branch,
            before,
            limit: limit + 1,
        });

        const page = runs.slice(0, limit);
        let nextBefore: CheckRun.Rid | null = null;

        if (runs.length > limit)
            nextBefore = page[page.length - 1].rid;

        return { checkRuns: page, nextBefore };
    }



    @SecurityGate('read')
    public async getCheckRun(
        principal:   Principal,
        rid:         CodeWorkspace.Rid,
        checkRunRid: CheckRun.Rid,
    ): Promise<CheckRun> {

        const checkRun = await this.repository.getInWorkspace(principal, rid, checkRunRid);

        if (!checkRun)
            throw new NotFoundException('Not found');

        return checkRun;
    }



    public async take(rid: CheckRun.Rid): Promise<CI.Check.Taken> {
        const checkRun = await this.repository.take(WORKER, rid);

        if (!checkRun)
            throw new ConflictException("This check run isn't scheduled");

        this.emitUpdated([checkRun]);

        const config = await readCheckConfig(this.gitRepos, checkRun.workspaceRid, checkRun.commit);
        const token  = await this.identity.mintUserToken(checkRun.pushedBy!, 'check');

        return { checkRun, steps: config.steps, token };
    }



    public async reportStep(rid: CheckRun.Rid, index: number, report: CheckRun.StepReport): Promise<CheckRun> {
        const current = await this.repository.get(WORKER, rid);

        if (current?.status !== 'running')
            throw new ConflictException("This check run isn't running");

        const position = CheckRun.getStepPosition(index);

        const updated = await this.repository.reportStep(WORKER, rid, position, {
            ...current.steps[position],
            ...report,
            log: getLogTail(report.log),
        });

        if (!updated)
            throw new ConflictException("This check run isn't running");

        this.emitUpdated([updated]);

        return updated;
    }



    public async finish(rid: CheckRun.Rid, outcome: CheckRun.Outcome): Promise<CheckRun> {
        const current = await this.repository.get(WORKER, rid);

        if (current?.status !== 'running')
            throw new ConflictException("This check run isn't running");

        const steps = CheckRun.Step.skipUnfinished(current.steps);
        const last  = steps.length - 1;

        let status                           = outcome.status;
        let failure: CheckRun.Failure | null = null;
        let published                        = false;

        if (outcome.status === 'failed')
            failure = outcome.failure;

        // A passing run's last step is publishing its recipes.
        if (outcome.status === 'succeeded') {
            const startedAt = new Date();
            let log: string;

            try {
                const recipes = await this.publisher.publish(current, outcome.manifest);

                published = true;
                log       = `Published ${recipes.length} recipe(s)`;
            }
            catch (error) {
                log     = getErrorMessage(error);
                status  = 'failed';
                failure = { step: CheckRun.PUBLISH_STEP, message: log };
            }

            steps[last] = {
                ...steps[last],
                status,
                startedAt,
                finishedAt: new Date(),
                log,
            };
        }

        // Also schedules the workspace's next waiting run, if any.
        const finished = await this.repository.finish(WORKER, rid, {
            status,
            steps,
            failure,
            published,
        });

        if (!finished)
            throw new ConflictException("This check run isn't running");

        this.emitUpdated([finished.run]);

        if (finished.scheduled) {
            this.emitUpdated([finished.scheduled]);
            await this.runCheckQueue.relay();
        }

        return finished.run;
    }



    @Sweep(CI.Sweep.CheckRuns.Definition)
    public async sweep(): Promise<CI.Sweep.CheckRuns.Result> {
        const { failed, scheduled } = await this.repository.failSilent(SWEEP, SILENT_MINUTES, {
            step:    'Worker',
            message: `The worker stopped reporting for ${SILENT_MINUTES} minutes`,
        });

        this.emitUpdated(failed);
        this.emitUpdated(scheduled);

        if (scheduled.length > 0)
            await this.runCheckQueue.relay();

        return { failed: failed.length, scheduled: scheduled.length };
    }



    private emitUpdated(checkRuns: Iterable<CheckRun>): void {
        for (const checkRun of checkRuns)
            this.realtime.emitEvent(Event.checkRunUpdated(checkRun));
    }
}
