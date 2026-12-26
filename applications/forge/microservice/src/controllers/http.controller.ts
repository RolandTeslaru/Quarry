import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { Forge } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { ForgeService } from '../forge.service';
import { RecipeService } from '../services/recipe/recipe.service';
import { StalenessService } from '../services/staleness/staleness.service';

import API = Forge.API;
const BuildRidParam = new ZodPipe(Forge.Build.Rid);

/** `/api/forge/…`. Mirrors Forge.API in @quarry/shared. */
@Controller('forge')
export class ForgeController {

    constructor(
        private readonly forge:     ForgeService,
        private readonly recipes:   RecipeService,
        private readonly staleness: StalenessService,
    ) {}

    @Post('builds')
    public async createBuild(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Build.Create.Request)) body: API.Build.Create.Request,
    ): Promise<API.Build.Create.Response> {
        return this.forge.startBuild(principal, body);
    }

    @Post('builds/list')
    @HttpCode(200)
    public async listBuilds(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Build.List.Request)) body: API.Build.List.Request,
    ): Promise<API.Build.List.Response> {
        return this.forge.builds.list(principal, body);
    }

    @Get('builds/:rid')
    public async getBuild(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', BuildRidParam) rid: Forge.Build.Rid,
    ): Promise<API.Build.Get.Response> {
        return this.forge.getBuild(principal, rid);
    }

    @Post('builds/:rid/cancel')
    @HttpCode(200)
    public async cancelBuild(
        @CurrentPrincipal() principal: Principal.User,
        @Param('rid', BuildRidParam) rid: Forge.Build.Rid,
    ): Promise<API.Build.Cancel.Response> {
        return this.forge.cancelBuild(principal, rid);
    }

    /** A POST: a canvas's datasets can be more than a query string holds. */
    @Post('staleness')
    @HttpCode(200)
    public async getStaleness(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Recipe.GetStaleness.Request)) body: API.Recipe.GetStaleness.Request,
    ): Promise<API.Recipe.GetStaleness.Response> {
        return { staleness: await this.staleness.get(principal, body.datasetRids, [body.branch]) };
    }

    @Get('recipes/current')
    public async getCurrentRecipe(
        @CurrentPrincipal() principal: Principal.User,
        @Query(new ZodPipe(API.Recipe.GetCurrent.Query)) query: API.Recipe.GetCurrent.Query,
    ): Promise<API.Recipe.GetCurrent.Response> {
        return { recipe: await this.recipes.forResource.get(principal, query.datasetRid, [query.branch]) };
    }
}
