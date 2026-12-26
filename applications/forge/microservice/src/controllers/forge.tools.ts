import { Injectable } from '@nestjs/common';
import { Tool } from '@nestjs/mcp';
import { Forge, Foundations, MCP } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ForgeService } from '../forge.service';
import { StalenessService } from '../services/staleness/staleness.service';

import Tools = Forge.MCP;



@Injectable()
export class ForgeTools {

    public constructor(
        private readonly forge:     ForgeService,
        private readonly staleness: StalenessService,
    ) {}



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_get_recipe'),
        description:  'Find the current recipe for an output dataset, its producer, inputs, outputs and published '
                    + 'transform commit. A null recipe means no visible recipe builds it on this branch.',
        inputSchema:  Tools.GetRecipe.Request,
        outputSchema: Tools.GetRecipe.Response,
        annotations:  { readOnlyHint: true },
    })
    public async getRecipe(
        request: Tools.GetRecipe.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.GetRecipe.Response> {

        const { datasetRid, branch } = request;

        const recipe = await this.forge.recipes.forResource.get(principal, datasetRid, [branch]);

        if (!recipe)
            return { recipe: null };

        const { rid, producerRid, runtimeConfig, inputs, outputs, compute, publishedAt } = recipe;
        const workspace = runtimeConfig.type === 'code-workspace' ? runtimeConfig : null;

        return {
            recipe: {
                rid,
                producerRid,
                transform: workspace?.transform ?? null,
                commit:    workspace?.commit ?? null,
                inputs,
                outputs,
                compute,
                publishedAt: publishedAt.toISOString(),
            },
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_get_staleness'),
        description:  'Check dataset freshness before a build. Distance is zero for stale datasets, positive '
                    + 'for a stale ancestor and null when no rebuild is needed.',
        inputSchema:  Tools.GetStaleness.Request,
        outputSchema: Tools.GetStaleness.Response,
        annotations:  { readOnlyHint: true },
    })
    public async getStaleness(
        request: Tools.GetStaleness.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.GetStaleness.Response> {

        const { datasetRids, branch } = request;

        return { staleness: await this.staleness.get(principal, datasetRids, [branch]) };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_list_builds'),
        description:  'Find builds, newest first. Filter by status, output resource RIDs or schedule RID. '
                    + 'Pass nextOffset as offset for older builds.',
        inputSchema:  Tools.ListBuilds.Request,
        outputSchema: Tools.ListBuilds.Response,
        annotations:  { readOnlyHint: true },
    })
    public async listBuilds(
        request: Tools.ListBuilds.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.ListBuilds.Response> {

        const { builds, nextOffset } = await this.forge.builds.list(principal, request);

        return {
            builds: builds.map(getBuildSummary),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_get_build'),
        description:  'Inspect a build and its jobs, including output RIDs, attempts and failures. '
                    + 'Pass nextOffset as offset for more jobs.',
        inputSchema:  Tools.GetBuild.Request,
        outputSchema: Tools.GetBuild.Response,
        annotations:  { readOnlyHint: true },
    })
    public async getBuild(
        request: Tools.GetBuild.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.GetBuild.Response> {

        const { buildRid } = request;

        const { build, jobs, recipes } = await this.forge.getBuild(principal, buildRid);
        const ordered = Object.values(jobs).sort((a, b) => a.rid.localeCompare(b.rid));
        const { items, nextOffset } = MCP.Page.select(ordered, request);

        return {
            build:   getBuildSummary(build),
            outcome: build.plan.roots.length === 0 ? Tools.GetBuild.NO_JOBS : undefined,
            jobs:    items.map(({ rid, recipeRid, status, attempt }) => ({
                rid,
                recipeRid,
                status,
                attempt,
                outputRids: recipes[recipeRid] ? Forge.Recipe.getOutputs(recipes[recipeRid]) : [],
            })),
            nextOffset,
        };
    }



    @Tool({
        name:         MCP.Tool.Name.parse('quarry_forge_start_build'),
        description:  'Start a build on main. To build only one output use '
                    + '{"target":{"type":"manual","resourceRids":["<output RID>"]}}. '
                    + 'Fresh outputs are skipped unless forceBuild is true. '
                    + 'Poll quarry_forge_get_build with build.rid.',
        inputSchema:  Tools.StartBuild.Request,
        outputSchema: Tools.StartBuild.Response,
    })
    public async startBuild(
        request: Tools.StartBuild.Request,
        @CurrentPrincipal() principal: Principal.User,
    ): Promise<Tools.StartBuild.Response> {

        const { build, jobs } = await this.forge.startBuild(principal, {
            ...request,
            branch: Foundations.MAIN_BRANCH,
        });

        return {
            build:    getBuildSummary(build),
            jobCount: Object.keys(jobs).length,
        };
    }
}



function getBuildSummary(build: Forge.Build) {
    const { rid, status, target, scheduleRid, createdAt, finishedAt } = build;

    return {
        rid,
        status,
        target,
        scheduleRid,
        createdAt:  createdAt.toISOString(),
        finishedAt: finishedAt?.toISOString() ?? null,
    };
}
