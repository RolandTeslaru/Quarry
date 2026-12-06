import { Injectable } from '@nestjs/common';
import { DataConnection } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { GatekeeperService } from '@quarry/platform-kernel/services/Gatekeeper/gatekeeper.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { SecurityGate } from '@quarry/platform-kernel/services/Gatekeeper/security-gate';
import { DataConnectionDB } from '../../data-connection.db';
import { SourceService } from '../source/source.service';
import { PublisherService } from '../publisher/publisher.service';
import { validateSyncConfig } from './sync-definition';
import { SyncRepository } from './sync.repository';

import API    = DataConnection.API;
import Source = DataConnection.Source;
import Sync   = DataConnection.Sync;

/**
 * Syncs: what to copy from a source into a dataset. Each is a recipe of its source's (PublisherService); running
 * one is a build of its dataset.
 */
@Injectable()
export class SyncService {

    constructor(
        private readonly gatekeeper:   GatekeeperService,
        private readonly sources:      SourceService,
        private readonly catalog:      CatalogService,
        private readonly publisher:    PublisherService,
        private readonly repository:   SyncRepository,
    ) {}



    /**
     * Creates the output dataset (write on its folder: RLS) and the sync, then publishes the
     * source's recipes again, the sync's with them. Gated on the source up front: the dataset
     * would otherwise exist before RLS refuses the sync row.
     */
    @SecurityGate('write')
    public async create(principal: Principal, sourceRid: Source.Rid, request: API.Sync.Create.Request): Promise<Sync> {
        const source = await this.sources.get(principal, sourceRid);
        const config = validateSyncConfig(source, request.config);

        const dataset = await this.catalog.datasets.create(principal, {
            parentRid:   request.output.parentRid,
            name:        request.output.name,
            description: `Raw copy written by sync "${request.name}"`,
        });

        const syncRid = Sync.createRid();

        const row = await this.repository.create(principal, sourceRid, dataset.rid, {
            rid:      syncRid,
            name:     request.name,
            config,
            schedule: request.schedule,
        });

        const sync = DataConnectionDB.Sync.toDomain(row);

        await this.publisher.publish(principal, source);

        return sync;
    }



    // Discover on the source (RLS); 404 if the source is hidden.
    public async list(principal: Principal, sourceRid: Source.Rid): Promise<Sync[]> {
        await this.sources.get(principal, sourceRid);

        const rows = await this.repository.listForSource(principal, sourceRid);

        return rows.map(DataConnectionDB.Sync.toDomain);
    }



    /**
     * The sync's row, then the source's recipes published again without it: its dataset keeps its data and has no
     * current recipe. Gated on the source, as creating one is.
     */
    @SecurityGate('write')
    public async delete(principal: Principal, sourceRid: Source.Rid, syncRid: Sync.Rid): Promise<void> {
        const source = await this.sources.get(principal, sourceRid);

        await this.repository.delete(principal, sourceRid, syncRid);
        await this.publisher.publish(principal, source);
    }
}
