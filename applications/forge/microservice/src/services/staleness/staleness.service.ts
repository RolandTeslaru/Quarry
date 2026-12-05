import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { Catalog, type Dataset, Forge, type Foundations, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { CatalogService } from '@quarry/catalog-microservice';
import { type BuiltWith, JobService } from '../job/job.service';
import { RecipeService } from '../recipe/recipe.service';

import Build       = Forge.Build;
import Recipe      = Forge.Recipe;
import Lineage     = Library.Lineage;
import Resource    = Library.Resource;
import Transaction = Catalog.Transaction;


// Whether datasets are what their recipes would compute now. Worked out on every read, never stored. get() in order:
//
//   1. Walk each dataset's lineage up, through datasets only.
//   2. Read, for every dataset on the way: its current recipe, its newest version, and the job and recipe that
//      built that version.
//   3. Give each its reasons: never built, its recipe's logic changed since, or an input moved on since the job
//      pinned it. What no recipe builds is never stale.
//   4. Count how far up each one's nearest stale dataset is.
//
// A build asks getDatasetsToRebuild: the stale datasets it writes, and every dataset it writes below them.
@Injectable()
export class StalenessService {

    constructor(
        private readonly recipes: RecipeService,
        private readonly jobs:    JobService,
        private readonly catalog: CatalogService,
        private readonly library: LibraryService,
    ) {}



    public async get(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branches:    Foundations.Branch[],
    ): Promise<Record<Dataset.Rid, Lineage.Staleness>> {

        const graph = await this.library.lineage.getUpstreamOfMany(
            principal,
            datasetRids,
            branches[0],
            Lineage.Walk.ALL_THE_WAY,
            ['dataset'],
        );

        const upstream = Object.keys(graph.resources) as Dataset.Rid[];

        const recipes   = await this.recipes.forResource.getMany(principal, upstream, branches);
        const versions  = await this.catalog.datasets.getLatestTransactions(principal, upstream);
        const builtWith = await this.jobs.getBuiltWith(principal, versions);

        const reasons:       Record<Resource.Rid, Lineage.Staleness.Reason[]> = {};
        const changedInputs: Record<Resource.Rid, Dataset.Rid[]> = {};

        for (const rid of upstream) {
            changedInputs[rid] = this.getChangedInputs(recipes[rid], builtWith[rid], versions);
            reasons[rid]       = this.getReasons(rid, recipes[rid], builtWith[rid], changedInputs[rid]);
        }

        const distances = Lineage.Staleness.getDistances(graph, reasons);
        const staleness: Record<Dataset.Rid, Lineage.Staleness> = {};

        datasetRids.forEach((rid) => {
            staleness[rid] = {
                reasons:       reasons[rid],
                changedInputs: changedInputs[rid],
                distance:      distances[rid],
            };
        });

        return staleness;
    }



    public async getDatasetsToRebuild(
        principal: Principal,
        plan:      Build.Plan,
        recipes:   Record<Recipe.Rid, Recipe>,
        branches:  Foundations.Branch[],
    ): Promise<Set<Dataset.Rid>> {

        const producers = this.getProducers(recipes);
        const datasets  = Object.keys(producers) as Dataset.Rid[];
        const staleness = await this.get(principal, datasets, branches);
        const rebuild   = new Set<Dataset.Rid>();

        for (const rid of datasets) {
            if (staleness[rid].reasons.length === 0)
                continue;

            rebuild.add(rid);

            // Below a stale dataset, an input is about to change.
            for (const child of Build.Plan.getDescendants(plan, producers[rid].rid))
                for (const output of this.getDatasetOutputs(recipes[child]))
                    rebuild.add(output);
        }

        return rebuild;
    }



    // What no recipe builds is never stale; a version no job built was never built by its recipe.
    private getReasons(
        rid:           Dataset.Rid,
        recipe:        Recipe | undefined,
        built:         BuiltWith | undefined,
        changedInputs: Dataset.Rid[],
    ): Lineage.Staleness.Reason[] {

        if (!recipe)
            return [];

        if (!built)
            return ['never-built'];

        const reasons: Lineage.Staleness.Reason[] = [];

        const then = Recipe.getComputation(built.recipe, rid);
        const now  = Recipe.getComputation(recipe, rid);

        if (!isDeepStrictEqual(then, now))
            reasons.push('logic-changed');

        if (changedInputs.length > 0)
            reasons.push('inputs-changed');

        return reasons;
    }



    // The inputs whose newest version isn't the one the job that built it pinned.
    private getChangedInputs(
        recipe:   Recipe | undefined,
        built:    BuiltWith | undefined,
        versions: Record<Dataset.Rid, Transaction | null>,
    ): Dataset.Rid[] {

        if (!recipe || !built)
            return [];

        const changed: Dataset.Rid[] = [];

        for (const input of Recipe.getDatasetInputs(recipe)) {
            const pinned = built.job.inputs?.[input];

            // Its own output read back isn't an input that moved; one it didn't read then is new logic.
            if (recipe.outputs[input] || pinned === undefined)
                continue;

            if (pinned !== versions[input]?.sequence)
                changed.push(input);
        }

        return changed;
    }



    // Each dataset the recipes write, and the recipe writing it.
    private getProducers(recipes: Record<Recipe.Rid, Recipe>): Record<Dataset.Rid, Recipe> {

        const producers: Record<Dataset.Rid, Recipe> = {};

        for (const recipe of Object.values(recipes))
            for (const rid of this.getDatasetOutputs(recipe))
                producers[rid] = recipe;

        return producers;
    }



    // The datasets a recipe writes: not its other outputs, such as an object type's index.
    private getDatasetOutputs(recipe: Recipe): Dataset.Rid[] {

        const datasets: Dataset.Rid[] = [];

        for (const [rid, output] of Object.entries(recipe.outputs))
            if (output.kind === 'dataset')
                datasets.push(rid as Dataset.Rid);

        return datasets;
    }
}
