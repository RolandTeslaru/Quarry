import { isDeepStrictEqual } from 'node:util';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Dataset, Durable, Forge, Foundations, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { json } from '@quarry/platform-kernel/db/table';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ForgeDB } from '../forge/forge.db';

/** A recipe as a producer publishes it — Forge fills in the RID, branch, producer and who. */
export interface PublishedRecipe {
    readonly runtimeConfig:     Forge.Runtime.Config;
    readonly inputs:            Forge.Recipe['inputs'];          // the publisher says at which action
    readonly outputs:           Forge.Recipe['outputs'];
    readonly compute:           Forge.Recipe.Compute;
}

/** forge.recipe, its input datasets and outputs, and forge.current_recipe — one aggregate. */
@Injectable()
export class RecipeRepository extends Repository(ForgeDB.database) {

    constructor(
        private readonly library: LibraryService,
        @InjectDurableEvent(Forge.DurableEvent.RecipeChanged)
        private readonly durableRecipeChangedEvent: DurableEventHandle<typeof Forge.DurableEvent.RecipeChanged>,
    ) {
        super();
    }

    /**
     * Replaces everything the producer publishes on the branch: inserts the new
     * recipes, drops the producer's old pointers, points each output at its new
     * recipe, and replaces the producer's lineage: each input → each output dataset,
     * or the producer → each for a recipe with no inputs. An output another
     * producer owns is a conflict. `forge:recipe:changed` for each output dataset now computed
     * differently, or no longer computed.
     */
    @Transactional()
    public async publish(
        principal:   Principal,
        producerRid: Library.Resource.Rid,
        branch:      Foundations.Branch,
        recipes:     PublishedRecipe[],
    ): Promise<Forge.Recipe[]> {
        const outputs: Library.Resource.Rid[] = [];

        for (const recipe of recipes)
            outputs.push(...Forge.Recipe.getOutputs(recipe));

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

        const previousRids: Forge.Recipe.Rid[] = [];
        const previous: Record<Library.Resource.Rid, Forge.Recipe> = {};

        for (const pointer of pointers)
            previousRids.push(pointer.recipe_rid);

        const previousRecipes = await this.getMany(principal, previousRids);

        for (const pointer of pointers)
            previous[pointer.resource_rid] = previousRecipes[pointer.recipe_rid];

        await this.trx
            .deleteFrom('forge.current_recipe')
            .where('branch', '=', branch)
            .where('recipe_rid', 'in', (eb) => eb
                .selectFrom('forge.recipe')
                .select('rid')
                .where('producer_rid', '=', producerRid)
                .where('branch', '=', branch))
            .execute();

        const published: Forge.Recipe[] = [];

        const edges: Pick<Library.Lineage.Edge, 'upstreamRid' | 'downstreamRid'>[] = [];

        for (const recipe of recipes) {
            published.push(await this.insert(principal, producerRid, branch, recipe));

            const inputDatasetRids = Forge.Recipe.getDatasetInputs(recipe);
            const upstreamRids     = inputDatasetRids.length > 0 ? inputDatasetRids : [producerRid];
            const datasetRids  = Object.keys(Forge.Recipe.getDatasetOutputs(recipe)) as Dataset.Rid[];

            for (const upstreamRid of upstreamRids)
                for (const downstreamRid of datasetRids)
                    edges.push({ upstreamRid, downstreamRid });
        }

        // Lineage into datasets only: an object type declares its own, from its backing dataset. A producer that
        // writes no dataset, before or now, replaces nothing: it would wipe what its object type declared.
        if (writesDatasets(recipes, Object.values(previous)))
            await this.library.lineage.replace(principal, producerRid, branch, edges);       // joins this transaction

        const changes: Durable.Event.InputOf<typeof Forge.DurableEvent.RecipeChanged>[] = [];

        for (const recipe of published)
            for (const datasetRid of Object.keys(Forge.Recipe.getDatasetOutputs(recipe)) as Dataset.Rid[]) {
                const before = previous[datasetRid];

                if (!before || !isDeepStrictEqual(Forge.Recipe.getComputation(before, datasetRid), Forge.Recipe.getComputation(recipe, datasetRid)))
                    changes.push({ datasetRid, branch, producerRid, recipeRid: recipe.rid });
            }

        for (const outputRid of Object.keys(previous) as Library.Resource.Rid[]) {
            const before = previous[outputRid].outputs[outputRid];

            if (before.kind === 'dataset' && !outputRids.has(outputRid))
                changes.push({ datasetRid: outputRid as Dataset.Rid, branch, producerRid, recipeRid: null });
        }

        await this.durableRecipeChangedEvent.publish(changes.map((payload) => ({ payload, eventId: Foundations.uuidv7() })));

        return published;
    }

    /** The recipe computing the resource on the first of `branches` that has one; null if none does. */
    @Transactional()
    public async forResourceGet(
        principal:   Principal,
        resourceRid: Library.Resource.Rid,
        branches:    Foundations.Branch[],
    ): Promise<Forge.Recipe | null> {
        const recipes = await this.forResourceGetMany(principal, [resourceRid], branches);

        return recipes[resourceRid] ?? null;
    }

    /** Each resource's recipe on the first of `branches` that has one, by resource; one none has is left out. */
    @Transactional()
    public async forResourceGetMany(
        principal:    Principal,
        resourceRids: Library.Resource.Rid[],
        branches:     Foundations.Branch[],
    ): Promise<Record<Library.Resource.Rid, Forge.Recipe>> {
        const byResource: Record<Library.Resource.Rid, Forge.Recipe> = {};

        if (resourceRids.length === 0)
            return byResource;

        const pointers = await this.trx
            .selectFrom('forge.current_recipe')
            .selectAll()
            .where('resource_rid', 'in', resourceRids)
            .where('branch', 'in', branches)
            .execute();

        // Each resource's pointer on the earliest of `branches` that has one.
        const chosen: Record<Library.Resource.Rid, Forge.Recipe.Rid> = {};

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
    public async get(principal: Principal, rid: Forge.Recipe.Rid): Promise<Forge.Recipe | null> {
        const recipes = await this.getMany(principal, [rid]);

        return recipes[rid] ?? null;
    }

    /** These recipes, with their inputs and outputs, by RID; one that isn't there is left out. */
    @Transactional()
    public async getMany(principal: Principal, rids: Forge.Recipe.Rid[]): Promise<Record<Forge.Recipe.Rid, Forge.Recipe>> {
        const recipes: Record<Forge.Recipe.Rid, Forge.Recipe> = {};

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

        const inputsOf: Record<Forge.Recipe.Rid, Forge.Recipe['inputs']> = {};
        const outputsOf: Record<Forge.Recipe.Rid, Forge.Recipe['outputs']> = {};

        for (const row of rows) {
            inputsOf[row.rid] = {};
            outputsOf[row.rid] = {};
        }

        for (const { recipe_rid, resource_rid, kind, gatekeeper_action } of inputs)
            inputsOf[recipe_rid][resource_rid] = { kind, gatekeeperAction: gatekeeper_action } as Forge.Recipe.Input;

        for (const output of outputs)
            outputsOf[output.recipe_rid][output.resource_rid] = output.output;

        for (const row of rows)
            recipes[row.rid] = ForgeDB.Recipe.toDomain(row, inputsOf[row.rid], outputsOf[row.rid]);

        return recipes;
    }

    // ── helpers ─────────────────────────────────────────────────────────

    /** The recipe, its inputs and outputs, and a pointer from each output. */
    private async insert(
        principal:   Principal,
        producerRid: Library.Resource.Rid,
        branch:      Foundations.Branch,
        recipe:        PublishedRecipe,
    ): Promise<Forge.Recipe> {
        const rid = Forge.Recipe.createRid();

        const row = await this.trx
            .insertInto('forge.recipe')
            .values({
                rid,
                producer_rid: producerRid,
                branch,
                runtime_config: json(recipe.runtimeConfig),
                compute:      json(recipe.compute),
                published_by: Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        const inputs = Forge.Recipe.getInputs(recipe);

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

        const outputs = Forge.Recipe.getOutputs(recipe);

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

    /**
     * One producer per output per branch. The pointer's primary key enforces it;
     * this names the producer when the caller can see it.
     */
    private async requireUnowned(producerRid: Library.Resource.Rid, branch: Foundations.Branch, outputs: Library.Resource.Rid[]): Promise<void> {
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
function writesDatasets(recipes: PublishedRecipe[], previous: Forge.Recipe[]): boolean {
    const all = [...recipes, ...previous];

    return all.some(recipe => Object.keys(Forge.Recipe.getDatasetOutputs(recipe)).length > 0);
}
