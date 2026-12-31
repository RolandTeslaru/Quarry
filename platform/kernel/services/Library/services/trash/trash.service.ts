import { ConflictException, Injectable, NotFoundException, NotImplementedException, type OnApplicationBootstrap } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Library } from '@quarry/shared/domain';
import { System } from '@quarry/shared/server/system';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { LibraryDB } from '../../library.db';
import { LineageService } from '../../lineage.service';
import { ResourceRepository } from '../../resource.repository';
import { PURGES_METADATA } from './purges.decorator';

import Resource = Library.Resource;

const log = System.log.withContext('Trash');

const SWEEP     = Principal.SELF('library.trash-sweep');
const GRAVEYARD = Principal.SELF('library.graveyard-sweep');

type PurgeHandler = (rid: Resource.Rid) => Promise<void>;

/**
 * The trash: a resource trashed (it and everything under it read as absent), listed, restored, or purged: its
 * content deleted by its type's `@Purges` handler, its Library row kept as a tombstone (purge.md).
 */
@Injectable()
export class TrashService implements OnApplicationBootstrap {

    private purgeHandlers: Partial<Record<Resource.Type, PurgeHandler>> = {};



    public constructor(
        private readonly discovery:  DiscoveryService,
        private readonly scanner:    MetadataScanner,
        private readonly reflector:  Reflector,
        private readonly gatekeeper: GatekeeperService,
        private readonly repository: ResourceRepository,
        private readonly lineage:    LineageService,
    ) {}



    public onApplicationBootstrap(): void {

        this.purgeHandlers = this.getPurgeHandlers();

        const handlers = Object.keys(this.purgeHandlers).join('\n    ') || 'none';

        log.info(`Purge handlers:\n    ${handlers}`);
    }



    public async trash(principal: Principal, rid: Resource.Rid): Promise<void> {
        await this.repository.trash(principal, rid);
    }



    // Those trashed themselves that the principal can see (RLS), newest first; once a purge starts, gone from here.
    // A page, only to show: whether something is trashed is isLive's to say, which reads the whole trash.
    public async list(
        principal: Principal,
        request:   Library.API.Resource.ListTrash.Request,
    ): Promise<Library.API.Resource.ListTrash.Response> {
        return this.repository.listTrash(principal, request);
    }



    // For the trash and purge dialogs: what goes with these, and the live resources outside them that break.
    public async getImpact(principal: Principal, rids: Resource.Rid[]): Promise<Library.API.Resource.Impact.Response> {

        const rows = await this.repository.getSubtreeMany(principal, rids);

        const resources = rows.map(LibraryDB.Resource.toBase);
        const broken    = await this.lineage.getDownstreamOutsideMany(principal, resources.map(resource => resource.rid));

        return {
            resources,
            broken,
        };
    }



    public async restore(principal: Principal, rids: Resource.Rid[]): Promise<void> {
        await this.repository.restore(principal, rids);
    }



    // One resource trashed itself, by its owner, with everything under it: all marked started (never restored again),
    // each one's handler run, deepest first (a project or folder has none: its row is all it has), then all marked
    // purged, the tombstones. A crash in between is finished by running it again. A type with no handler yet, the
    // resource's or anything's under it, refuses the purge before anything changes.
    public async purge(principal: Principal, rid: Resource.Rid): Promise<void> {

        this.assertPurgeable(Resource.getType(rid));

        await this.gatekeeper.assert(principal, 'manage', rid, { allowTrashed: true });

        const trashed = await this.repository.getTrashed(principal, rid);

        if (!trashed)
            throw new ConflictException('Only a resource in the trash can be purged');

        const subtree = await this.repository.getSubtree(principal, rid);

        for (const resource of subtree)
            this.assertPurgeable(resource.type);

        const rids = subtree.map(resource => resource.rid);

        await this.repository.markPurgeStartedMany(principal, rids, {
            at: trashed.trashed_at!,
            by: trashed.trashed_by,
        });

        for (const resourceRid of rids)
            await this.runPurgeHandler(resourceRid);

        await this.repository.markPurgedMany(principal, rids);
    }



    // One at a time: a refusal or failure leaves those before it purged.
    public async purgeMany(principal: Principal, rids: Resource.Rid[]): Promise<void> {

        for (const rid of rids)
            await this.purge(principal, rid);
    }



    // Each due resource purged as the system, oldest first: one that fails (a type with no handler yet under it) is
    // logged and stays in the trash for the next run, and the others go on.
    @Sweep(Library.Sweep.Trash.Definition)
    public async sweepTrash(): Promise<Library.Sweep.Trash.Result> {

        const now         = new Date();
        const dueBefore   = Library.Sweep.Trash.getDueBefore(now);
        const stuckBefore = new Date(now.getTime() - Library.Sweep.Trash.STUCK_AFTER_MS);

        const rids = await this.repository.listDue(SWEEP, dueBefore, stuckBefore);

        let purged = 0;
        let failed = 0;

        for (const rid of rids) {
            try {
                await this.purge(SWEEP, rid);

                purged += 1;
            }
            catch (error) {
                const reason = error instanceof Error ? error.message : String(error);

                failed += 1;

                log.warning(`Couldn't purge ${rid} from the trash`, { error: reason });
            }
        }

        return {
            purged,
            failed,
        };
    }



    // Each tombstone deleted once nothing refers to it, deepest first. One something still refers to (a recipe naming
    // it, history Forge keeps) is refused by Postgres and kept; anything else going wrong is logged too.
    @Sweep(Library.Sweep.Graveyard.Definition)
    public async sweepGraveyard(): Promise<Library.Sweep.Graveyard.Result> {

        const rids = await this.repository.listPurged(GRAVEYARD);

        let deleted = 0;
        let kept    = 0;

        for (const rid of rids) {
            try {
                await this.repository.deletePurged(GRAVEYARD, rid);

                deleted += 1;
            }
            catch (error) {
                kept += 1;

                if (!(error instanceof NotFoundException))
                    log.warning(`Couldn't delete ${rid}'s tombstone`, { error: String(error) });
            }
        }

        return {
            deleted,
            kept,
        };
    }



    public hasPurgeHandler(type: Resource.Type): boolean {
        return type in this.purgeHandlers;
    }



    public async runPurgeHandler(rid: Resource.Rid): Promise<void> {

        const handler = this.purgeHandlers[Resource.getType(rid)];

        if (handler)
            await handler(rid);
    }



    // A project or folder is purged with what's under it; anything else needs its type's handler.
    private assertPurgeable(type: Resource.Type): void {

        if (Resource.CONTAINERS.includes(type))
            return;

        if (!this.hasPurgeHandler(type))
            throw new NotImplementedException(`Purging a ${type} isn’t built yet`);
    }



    // A provider in two modules is found twice: same class and method, one handler.
    private getPurgeHandlers(): Partial<Record<Resource.Type, PurgeHandler>> {

        const handlers: Partial<Record<Resource.Type, PurgeHandler>> = {};
        const sources:  Partial<Record<Resource.Type, string>> = {};

        for (const wrapper of this.discovery.getProviders()) {
            const instance = wrapper.instance as Record<string, PurgeHandler> | undefined;

            if (!instance || typeof instance !== 'object')
                continue;

            for (const name of this.scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
                const type = this.reflector.get<Resource.Type | undefined>(PURGES_METADATA, instance[name]);

                if (!type)
                    continue;

                const source = `${instance.constructor.name}.${name}`;

                if (sources[type] && sources[type] !== source)
                    throw new Error(`Two purge handlers for ${type}: ${sources[type]} and ${source}`);

                sources[type]  = source;
                handlers[type] = (rid) => instance[name](rid);
            }
        }

        return handlers;
    }
}
