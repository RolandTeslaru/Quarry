import { isDeepStrictEqual } from 'node:util';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Dataset, Durable, Forge, Foundations, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { AllowTrashed, Repository } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ForgeDB } from '../../forge.db';

import Lineage  = Library.Lineage;
import Recipe   = Forge.Recipe;
import Resource = Library.Resource;

/** A recipe as a producer publishes it: Forge fills in the RID, branch, producer and who. */
export interface PublishedRecipe {
    readonly runtimeConfig: Forge.Runtime.Config;
    readonly inputs:        Recipe['inputs'];          // the publisher says at which action
    readonly outputs:       Recipe['outputs'];
    readonly compute:       Recipe.Compute;
}

/** forge.recipe, its inputs and outputs, and forge.current_recipe: one aggregate. */
@Injectable()
export class RecipeRepository extends Repository<ForgeDB.Tables> {

    public constructor(
        private readonly library: LibraryService,
        @InjectDurableEvent(Forge.DurableEvent.RecipeChanged)
        private readonly durableRecipeChangedEvent: DurableEventHandle<typeof Forge.DurableEvent.RecipeChanged>,
    ) {
        super();
    }



    // Replaces everything the producer publishes on the branch: inserts the new recipes, drops the producer's old
    // pointers, points each output at its new recipe, and replaces the producer's lineage: each input → each output
    // dataset, or the producer → each for a recipe with no inputs. An output another producer owns is a conflict.
    // `RecipeChanged` for each output dataset now computed differently, or no longer computed.
    @Transactional()
    @Repository.Operation()
    public async publish(
        principal:   Principal,
        producerRid: Resource.Rid,
        branch:      Foundations.Branch,
        recipes:     PublishedRecipe[],
    ): Promise<Recipe[]> {
        const outputs: Resource.Rid[] = [];

        for (const recipe of recipes)
            outputs.push(...Recipe.getOutputs(recipe));

        const outputRids = new Set(outputs);

        if (outputRids.size !== outputs.length)
            throw new BadRequestException('Two recipes write the same dataset');

        await this.requireUnowned(producerRid, branch, outputs);

        const pointers = await this.trx
            .selectFrom('forge.current_recipe as pointer')
            .innerJoin('forge.recipe as recipe', 'recipe.rid', 'pointer.recipe_rid')
            .select(['pointer.resource_rid', 'pointer.recipe_rid'])
            .where('pointer.branch', '=', branch)
            .where('recipe.producer_rid', '=', producerRid)
            .execute();

        const previousRids = pointers.map(p => p.recipe_rid)
        
        const previousRecipes = await this.getMany(principal, previousRids);
        
        const previous = Object.fromEntries(pointers.map(p => [p.resource_rid, previousRecipes[p.recipe_rid]]))

        await this.trx
            .deleteFrom('forge.current_recipe')
            .where('branch', '=', branch)
            .where('recipe_rid', 'in', (eb) => eb
                .selectFrom('forge.recipe')
                .select('rid')
                .where('producer_rid', '=', producerRid)
                .where('branch', '=', branch))
            .execute();

        const published: Recipe[] = [];

        const edges: Pick<Lineage.Edge, 'upstreamRid' | 'downstreamRid'>[] = [];

        for (const recipe of recipes) {
            published.push(await this.insert(principal, producerRid, branch, recipe));

            const inputDatasetRids = Recipe.getDatasetInputs(recipe);
            const upstreamRids     = inputDatasetRids.length > 0 ? inputDatasetRids : [producerRid];
            const datasetOutputs   = Recipe.getDatasetOutputs(recipe);

            for (const upstreamRid of upstreamRids)
                for (const { targetRid: downstreamRid } of datasetOutputs)
                    edges.push({ upstreamRid, downstreamRid });
        }

        // Lineage into datasets only: an object type declares its own, from its backing dataset. A producer that
        // writes no dataset, before or now, replaces nothing: it would wipe what its object type declared.
        if (writesDatasets(recipes, Object.values(previous)))
            await this.library.lineage.replace(principal, producerRid, branch, edges);       // joins this transaction

        const changes: Durable.Event.InputOf<typeof Forge.DurableEvent.RecipeChanged>[] = [];

        for (const recipe of published)
            for (const { targetRid: datasetRid } of Recipe.getDatasetOutputs(recipe)) {
                const before = previous[datasetRid];

                if (!before || !isDeepStrictEqual(Recipe.getComputation(before, datasetRid), Recipe.getComputation(recipe, datasetRid)))
                    changes.push({ datasetRid, branch, producerRid, recipeRid: recipe.rid });
            }

        for (const outputRid of Object.keys(previous) as Resource.Rid[]) {
            const before = previous[outputRid].outputs[outputRid];

            if (before.kind === 'dataset' && !outputRids.has(outputRid))
                changes.push({ datasetRid: outputRid as Dataset.Rid, branch, producerRid, recipeRid: null });
        }

        await this.durableRecipeChangedEvent.publish(changes.map((payload) => ({ payload, eventId: Foundations.uuidv7() })));

        return published;
    }



    // Every pointer to the producer's recipes, on every branch, removed; its recipes stay, as history.
    // `RecipeChanged` for each dataset no longer computed. Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation()
    public async removePublisher(principal: Principal, @AllowTrashed() producerRid: Resource.Rid): Promise<void> {
        const removed = await this.trx
            .deleteFrom('forge.current_recipe')
            .where('recipe_rid', 'in', (eb) => eb
                .selectFrom('forge.recipe')
                .select('rid')
                .where('producer_rid', '=', producerRid))
            .returning(['resource_rid', 'branch'])
            .execute();

        const changes: Durable.Event.InputOf<typeof Forge.DurableEvent.RecipeChanged>[] = [];

        for (const { resource_rid, branch } of removed)
            if (Resource.getType(resource_rid) === 'dataset')
                changes.push({ datasetRid: resource_rid as Dataset.Rid, branch, producerRid, recipeRid: null });

        await this.durableRecipeChangedEvent.publish(changes.map((payload) => ({ payload, eventId: Foundations.uuidv7() })));
    }



    @Transactional()
    @Repository.Operation()
    public async listCurrentByProducer(
        principal:   Principal,
        producerRid: Resource.Rid,
        branch:      Foundations.Branch,
    ) {

        const rows = await this.trx
            .selectFrom('forge.recipe as recipe')
            .innerJoin('forge.current_recipe as pointer', 'pointer.recipe_rid', 'recipe.rid')
            .select(['recipe.rid', 'recipe.runtime_config as runtimeConfig'])
            .where('recipe.producer_rid', '=', producerRid)
            .where('pointer.branch', '=', branch)
            .distinctOn('recipe.rid')
            .orderBy('recipe.rid')
            .execute();

        return rows.map(row => ({
            rid:           row.rid,
            runtimeConfig: Forge.Runtime.Config.Schema.parse(row.runtimeConfig),
        }));
    }



    // On the first of `branches` that has one; null if none does.
    @Transactional()
    @Repository.Operation()
    public async forResourceGet(
        principal:   Principal,
        resourceRid: Resource.Rid,
        branches:    Foundations.Branch[],
    ): Promise<Recipe | null> {
        const recipes = await this.forResourceGetMany(principal, [resourceRid], branches);

        return recipes[resourceRid] ?? null;
    }



    // Each resource's on the first of `branches` that has one, by resource; one none has is left out.
    @Transactional()
    @Repository.Operation()
    public async forResourceGetMany(
        principal:    Principal,
        resourceRids: Resource.Rid[],
        branches:     Foundations.Branch[],
    ): Promise<Record<Resource.Rid, Recipe>> {
        const byResource: Record<Resource.Rid, Recipe> = {};

        if (resourceRids.length === 0)
            return byResource;

        const pointers = await this.trx
            .selectFrom('forge.current_recipe')
            .selectAll()
            .where('resource_rid', 'in', resourceRids)
            .where('branch', 'in', branches)
            .execute();

        // Each resource's pointer on the earliest of `branches` that has one.
        const chosen: Record<Resource.Rid, Recipe.Rid> = {};

        for (const branch of [...branches].reverse())
            for (const pointer of pointers)
                if (pointer.branch === branch)
                    chosen[pointer.resource_rid] = pointer.recipe_rid;

        const recipes = await this.getMany(principal, Object.values(chosen));

        for (const resourceRid of resourceRids)
            if (chosen[resourceRid])
                byResource[resourceRid] = recipes[chosen[resourceRid]];

        return byResource;
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Recipe.Rid): Promise<Recipe | null> {
        const recipes = await this.getMany(principal, [rid]);

        return recipes[rid] ?? null;
    }



    // With their inputs and outputs; one that isn't there is left out.
    @Transactional()
    @Repository.Operation()
    public async getMany(principal: Principal, rids: Recipe.Rid[]): Promise<Record<Recipe.Rid, Recipe>> {
        const recipes: Record<Recipe.Rid, Recipe> = {};

        if (rids.length === 0)
            return recipes;

        const rows = await this.trx
            .selectFrom('forge.recipe')
            .selectAll()
            .where('rid', 'in', rids)
            .execute();

        const inputs = await this.trx
            .selectFrom('forge.recipe_input')
            .select(['recipe_rid', 'resource_rid', 'kind', 'gatekeeper_action'])
            .where('recipe_rid', 'in', rids)
            .execute();

        const outputs = await this.trx
            .selectFrom('forge.recipe_output')
            .select(['recipe_rid', 'resource_rid', 'output'])
            .where('recipe_rid', 'in', rids)
            .execute();

        const inputsOf:  Record<Recipe.Rid, Recipe['inputs']> = {};
        const outputsOf: Record<Recipe.Rid, Recipe['outputs']> = {};

        for (const row of rows) {
            inputsOf[row.rid] = {};
            outputsOf[row.rid] = {};
        }

        for (const { recipe_rid, resource_rid, kind, gatekeeper_action } of inputs)
            inputsOf[recipe_rid][resource_rid] = { kind, gatekeeperAction: gatekeeper_action } as Recipe.Input;

        for (const output of outputs)
            outputsOf[output.recipe_rid][output.resource_rid] = output.output;

        for (const row of rows)
            recipes[row.rid] = ForgeDB.Recipe.toDomain(row, inputsOf[row.rid], outputsOf[row.rid]);

        return recipes;
    }



    // The recipe, its inputs and outputs, and a pointer from each output.
    private async insert(
        principal:   Principal,
        producerRid: Resource.Rid,
        branch:      Foundations.Branch,
        recipe:      PublishedRecipe,
    ): Promise<Recipe> {
        const rid = Recipe.createRid();

        const row = await this.trx
            .insertInto('forge.recipe')
            .values({
                rid,
                producer_rid:   producerRid,
                branch,
                runtime_config: json(recipe.runtimeConfig),
                compute:        json(recipe.compute),
                published_by:   Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        const inputs = Recipe.getInputs(recipe);

        if (inputs.length > 0)
            await this.trx
                .insertInto('forge.recipe_input')
                .values(inputs.map((inputRid) => ({
                    recipe_rid:        rid,
                    resource_rid:      inputRid,
                    kind:              recipe.inputs[inputRid].kind,
                    gatekeeper_action: recipe.inputs[inputRid].gatekeeperAction,
                })))
                .execute();

        const outputs = Recipe.getOutputs(recipe);

        await this.trx
            .insertInto('forge.recipe_output')
            .values(outputs.map((outputRid) => ({ recipe_rid: rid, resource_rid: outputRid, output: json(recipe.outputs[outputRid]) })))
            .execute();

        await this.trx
            .insertInto('forge.current_recipe')
            .values(outputs.map((outputRid) => ({ resource_rid: outputRid, branch, recipe_rid: rid })))
            .execute();

        return ForgeDB.Recipe.toDomain(row, recipe.inputs, recipe.outputs);
    }



    // One producer per output per branch. The pointer's primary key enforces it; this names the producer when the
    // caller can see it.
    private async requireUnowned(
        producerRid: Resource.Rid,
        branch:      Foundations.Branch,
        outputs:     Resource.Rid[],
    ): Promise<void> {
        if (outputs.length === 0)
            return;

        const owned = await this.trx
            .selectFrom('forge.current_recipe as pointer')
            .innerJoin('forge.recipe as recipe', 'recipe.rid', 'pointer.recipe_rid')
            .select(['pointer.resource_rid', 'recipe.producer_rid'])
            .where('pointer.branch', '=', branch)
            .where('pointer.resource_rid', 'in', outputs)
            .where('recipe.producer_rid', '!=', producerRid)
            .executeTakeFirst();

        if (owned)
            throw new ConflictException(`${owned.resource_rid} is already produced by ${owned.producer_rid} on ${branch}`);
    }
}



// Whether any of a producer's recipes, published now or before, writes a dataset.
function writesDatasets(recipes: PublishedRecipe[], previous: Recipe[]): boolean {
    const all = [...recipes, ...previous];

    return all.some(recipe => Recipe.getDatasetOutputs(recipe).length > 0);
}
