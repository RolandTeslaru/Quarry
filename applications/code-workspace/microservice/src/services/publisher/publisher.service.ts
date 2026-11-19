import { Injectable } from '@nestjs/common';
import { CodeWorkspace, Dataset, Forge, Foundations } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogService } from '@quarry/catalog-microservice';
import { ForgeService, type PublishedRecipe } from '@quarry/forge-microservice';

import CI = CodeWorkspace.CI;

/** A passing run's manifest → its branch's recipes, as the pusher. Missing outputs are created empty. */
@Injectable()
export class PublisherService {

    constructor(
        private readonly catalog: CatalogService,
        private readonly forge:   ForgeService,
    ) {}

    public async publish(run: CI.CheckRun, rawManifest: unknown): Promise<Forge.Recipe[]> {
        const manifest = CI.Manifest.Schema.parse(rawManifest);
        const principal = Principal.delegate(run.pushedBy!, `check-run:${run.rid}`);
        const recipes: PublishedRecipe[] = [];

        for (const transform of manifest.transforms) {
            const inputMapping: Record<CodeWorkspace.Transform.Parameter, Dataset.Rid> = {};
            const outputMapping: Record<CodeWorkspace.Transform.Parameter, Dataset.Rid> = {};
            const inputDatasetRids: Dataset.Rid[] = [];
            const recipeOutputs: Forge.Recipe['outputs'] = {};

            for (const [parameter, reference] of Foundations.getEntries(transform.inputs)) {
                const dataset = await this.catalog.getByReference(principal, reference);

                inputMapping[parameter] = dataset.rid;

                if (!inputDatasetRids.includes(dataset.rid))
                    inputDatasetRids.push(dataset.rid);
            }

            for (const [parameter, reference] of Foundations.getEntries(transform.outputs)) {
                const dataset = await this.catalog.getOrCreateByReference(principal, reference);

                outputMapping[parameter] = dataset.rid;
                recipeOutputs[dataset.rid] = { kind: 'dataset', transaction: { type: 'snapshot' } };
            }

            recipes.push({
                runtimeConfig: {
                    type:              'code-workspace',
                    workspaceRid:      run.workspaceRid,
                    commit:            run.commit,
                    transform:         transform.name,
                    inputMapping,
                    outputMapping,
                    lastRunParameters: transform.lastRunParameters,
                },
                inputDatasetRids,
                dependencies: {},                       // its code is its producer's, already in its jobs' scope
                outputs: recipeOutputs,
                compute: transform.resources,
            });
        }

        return this.forge.publishRecipes(principal, run.workspaceRid, run.branch, recipes);
    }
}
