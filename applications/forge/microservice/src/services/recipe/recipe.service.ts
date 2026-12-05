import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Forge, type Foundations, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { RecipeRepository, type PublishedRecipe } from './recipe.repository';

import Recipe   = Forge.Recipe;
import Resource = Library.Resource;

export type { PublishedRecipe };

/** Forge's own: producers in other applications publish through ForgeService.publishRecipes; builds read through it. */
@Injectable()
export class RecipeService {

    constructor(
        private readonly library:    LibraryService,
        private readonly repository: RecipeRepository,
        @InjectDurableEvent(Forge.DurableEvent.RecipeChanged)
        private readonly durableRecipeChangedEvent: DurableEventHandle<typeof Forge.DurableEvent.RecipeChanged>,
    ) {}



    // Write on the producer, read on every input, write on every output: RLS's call on the inserts.
    public async publish(
        principal:   Principal,
        producerRid: Resource.Rid,
        branch:      Foundations.Branch,
        recipes:     PublishedRecipe[],
    ): Promise<Recipe[]> {
        const published = await this.repository.publish(principal, producerRid, branch, recipes);

        await this.durableRecipeChangedEvent.relay();

        return published;
    }



    // A producer gone (purged): what it computed is computed by nothing, and its lineage is removed; its recipes stay,
    // as history. Lineage is Library's, apart from Forge's transaction: a crash in between is finished by running it
    // again.
    public async removePublisher(principal: Principal, producerRid: Resource.Rid): Promise<void> {
        await this.repository.removePublisher(principal, producerRid);
        await this.library.lineage.removeAll(principal, producerRid);
        await this.durableRecipeChangedEvent.relay();
    }



    // The recipe computing a resource now (a dataset, so far): the first of `branches` with one for it wins.
    public readonly forResource = {
        get: (
            principal:   Principal,
            resourceRid: Resource.Rid,
            branches:    Foundations.Branch[],
        ): Promise<Recipe | null> =>
            this.repository.forResourceGet(principal, resourceRid, branches),

        // Each resource's, by resource, in one read; one nothing builds is left out.
        getMany: (
            principal:    Principal,
            resourceRids: Resource.Rid[],
            branches:     Foundations.Branch[],
        ): Promise<Record<Resource.Rid, Recipe>> =>
            this.repository.forResourceGetMany(principal, resourceRids, branches),
    };



    // The recipes computing several resources now, by RID: a recipe writing several of them is one.
    public readonly forResources = {
        // A resource nothing builds is a conflict.
        get: async (
            principal:    Principal,
            resourceRids: Resource.Rid[],
            branches:     Foundations.Branch[],
        ): Promise<Record<Recipe.Rid, Recipe>> => {
            const byResource = await this.repository.forResourceGetMany(principal, resourceRids, branches);
            const recipes: Record<Recipe.Rid, Recipe> = {};

            for (const resourceRid of resourceRids) {
                const recipe = byResource[resourceRid];

                if (!recipe)
                    throw new ConflictException(`Nothing builds ${resourceRid} on ${branches.join(' or ')}`);

                recipes[recipe.rid] = recipe;
            }

            return recipes;
        },

        // And every recipe upstream of them, walking each recipe's input datasets one hop at a time, one read per
        // hop. A resource nothing builds, given or reached, ends the walk: it's read as it is.
        getUpstream: async (
            principal:    Principal,
            resourceRids: Resource.Rid[],
            branches:     Foundations.Branch[],
        ): Promise<Record<Recipe.Rid, Recipe>> => {
            const recipes: Record<Recipe.Rid, Recipe> = {};
            const seen = new Set<Resource.Rid>(resourceRids);
            let frontier = [...seen];

            while (frontier.length > 0) {
                const byResource = await this.repository.forResourceGetMany(principal, frontier, branches);

                frontier = [];

                for (const recipe of Object.values(byResource)) {
                    if (recipes[recipe.rid])
                        continue;

                    recipes[recipe.rid] = recipe;

                    for (const inputRid of Recipe.getDatasetInputs(recipe))
                        if (!seen.has(inputRid)) {
                            seen.add(inputRid);
                            frontier.push(inputRid);
                        }
                }
            }

            return recipes;
        },
    };



    // One that isn't there is left out.
    public async getMany(principal: Principal, rids: Recipe.Rid[]): Promise<Record<Recipe.Rid, Recipe>> {
        return this.repository.getMany(principal, rids);
    }



    public async get(principal: Principal, rid: Recipe.Rid): Promise<Recipe> {
        const recipe = await this.repository.get(principal, rid);

        if (!recipe)
            throw new NotFoundException('Not found');

        return recipe;
    }
}
