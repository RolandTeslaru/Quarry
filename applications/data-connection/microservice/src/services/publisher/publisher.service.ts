import { Injectable } from '@nestjs/common';
import { DataConnection, Forge, Foundations } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ForgeService, type PublishedRecipe } from '@quarry/forge-microservice';
import { ConnectorTemplate } from '../../domain/connector-template';
import { SyncRepository } from '../sync/sync.repository';

import Recipe = Forge.Recipe;
import Source = DataConnection.Source;

/** What a sync's job gets: copying is mostly waiting on the source and storage. */
const SYNC_COMPUTE: Recipe.Compute = { cpuCores: 1, memoryGb: 2 };


// A source's enabled syncs, as its recipes on main: each reads the source, through its connector template's version
// at publishing, and writes its dataset whole (a snapshot). The source is their producer.
@Injectable()
export class PublisherService {

    constructor(
        private readonly syncs: SyncRepository,
        private readonly forge: ForgeService,
    ) {}



    // Forge replaces everything a producer publishes on a branch, so this is always all of the source's syncs.
    public async publish(principal: Principal, source: Source): Promise<void> {

        const template = await ConnectorTemplate.load(source.definitionId);
        const syncs    = await this.syncs.listForSource(principal, source.rid);

        const recipes = syncs
            .filter(sync => sync.enabled)
            .map((sync): PublishedRecipe => ({
                runtimeConfig: {
                    type:             'data-connection',
                    sourceRid:        source.rid,
                    syncRid:          sync.rid,
                    syncConfig:       sync.config,
                    outputDatasetRid: sync.output_dataset_rid,
                    templateVersion:  template.definition.version,
                },
                inputs: {
                    [source.rid]: {
                        kind:             'source',
                        gatekeeperAction: 'write',
                    },
                },
                outputs: {
                    [sync.output_dataset_rid]: {
                        kind:        'dataset',
                        transaction: { type: 'snapshot' },
                    },
                },
                compute: SYNC_COMPUTE,
            }));

        await this.forge.recipes.publish(principal, source.rid, Foundations.MAIN_BRANCH, recipes);
    }



    // A source gone: none of its syncs' recipes computes anything any more, on any branch, and its lineage goes.
    public async unpublish(principal: Principal, sourceRid: Source.Rid): Promise<void> {
        await this.forge.recipes.removePublisher(principal, sourceRid);
    }
}
