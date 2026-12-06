import { Injectable } from '@nestjs/common';
import { CodeWorkspace, DataConnection, Dataset, Forge, Foundations, Keychain } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogService } from '@quarry/catalog-microservice';
import { ForgeService, type PublishedRecipe } from '@quarry/forge-microservice';

import CI     = CodeWorkspace.CI;
import Recipe = Forge.Recipe;

/** A passing run's manifest → its branch's recipes, as the pusher. Missing outputs are created empty. */
@Injectable()
export class PublisherService {

    constructor(
        private readonly catalog: CatalogService,
        private readonly forge:   ForgeService,
    ) {}

    public async publish(run: CI.Check.Run, rawManifest: unknown): Promise<Recipe[]> {
        const manifest = CI.Manifest.Schema.parse(rawManifest);
        const principal = Principal.delegate(run.pushedBy!, `check-run:${run.rid}`);
        const recipes: PublishedRecipe[] = [];

        for (const transform of manifest.transforms) {
            const inputMapping: Record<CodeWorkspace.Transform.Parameter, Dataset.Rid> = {};
            const outputMapping: Record<CodeWorkspace.Transform.Parameter, Dataset.Rid> = {};
            const recipeInputs: Recipe['inputs'] = {};
            const recipeOutputs: Recipe['outputs'] = {};
            const credentialMapping: Record<CodeWorkspace.Transform.Parameter, Keychain.Credential.Rid> = {};
            const sourceMapping: Record<CodeWorkspace.Transform.Parameter, DataConnection.Source.Rid> = {};

            for (const [parameter, reference] of Foundations.getEntries(transform.inputs)) {
                const dataset = await this.catalog.datasets.getByReference(principal, reference);

                inputMapping[parameter] = dataset.rid;
                recipeInputs[dataset.rid] = { kind: 'dataset', gatekeeperAction: 'read' };
            }

            for (const [parameter, reference] of Foundations.getEntries(transform.outputs)) {
                const dataset = await this.catalog.datasets.getOrCreateByReference(principal, reference);

                outputMapping[parameter] = dataset.rid;
                recipeOutputs[dataset.rid] = { kind: 'dataset', transaction: { type: 'snapshot' } };
            }

            // Its code sees their values: write, as revealing them takes.
            for (const [parameter, credentialRid] of Foundations.getEntries(transform.credentials)) {
                credentialMapping[parameter] = credentialRid;
                recipeInputs[credentialRid] = { kind: 'credential', gatekeeperAction: 'write' };
            }

            // Write on the source, never its credential: Data Connection reveals that to the job.
            for (const [parameter, sourceRid] of Foundations.getEntries(transform.sources)) {
                sourceMapping[parameter] = sourceRid;
                recipeInputs[sourceRid] = { kind: 'source', gatekeeperAction: 'write' };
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
                    credentialMapping,
                    sourceMapping,
                },
                inputs:  recipeInputs,
                outputs: recipeOutputs,
                compute: transform.resources,
            });
        }

        return this.forge.recipes.publish(principal, run.workspaceRid, run.branch, recipes);
    }



    // A workspace gone: none of its transforms' recipes computes anything any more, on any branch, and its lineage goes.
    public async unpublish(principal: Principal, workspaceRid: CodeWorkspace.Rid): Promise<void> {
        await this.forge.recipes.removePublisher(principal, workspaceRid);
    }
}
