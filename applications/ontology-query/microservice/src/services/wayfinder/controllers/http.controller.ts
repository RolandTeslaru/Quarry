import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { WayfinderService } from '../wayfinder.service';

import API       = Ontology.API.Wayfinder;
import Wayfinder = Ontology.Wayfinder;

@Controller('ontology/objects/wayfinder')
export class WayfinderController {

    public constructor(private readonly wayfinder: WayfinderService) {}



    @Get('relationships')
    public getRelationships(@CurrentPrincipal() principal: Principal.User): Promise<Wayfinder.Relationships> {
        return this.wayfinder.getRelationships(principal);
    }



    @Post('graph')
    @HttpCode(200)
    public hydrateGraph(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.HydrateGraph.Request)) body: API.HydrateGraph.Request,
    ): Promise<Wayfinder.Graph> {
        return this.wayfinder.hydrateGraph(principal, body);
    }



    @Post('objects')
    @HttpCode(200)
    public getObjects(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetObjects.Request)) body: API.GetObjects.Request,
    ): Promise<API.GetObjects.Response> {
        return this.wayfinder.getObjects(principal, body);
    }



    @Post('neighbors')
    @HttpCode(200)
    public getNeighbors(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetNeighbors.Request)) body: API.GetNeighbors.Request,
    ): Promise<Wayfinder.Neighbors> {
        return this.wayfinder.getNeighbors(principal, body);
    }



    @Post('links')
    @HttpCode(200)
    public getLinks(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetLinks.Request)) body: API.GetLinks.Request,
    ): Promise<Wayfinder.Traversal> {
        return this.wayfinder.getLinks(principal, body);
    }



    @Post('shared-neighbors')
    @HttpCode(200)
    public getSharedNeighbors(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetSharedNeighbors.Request)) body: API.GetSharedNeighbors.Request,
    ): Promise<Wayfinder.Traversal> {
        return this.wayfinder.getSharedNeighbors(principal, body);
    }



    @Post('shortest-paths')
    @HttpCode(200)
    public getShortestPaths(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetShortestPaths.Request)) body: API.GetShortestPaths.Request,
    ): Promise<Wayfinder.Traversal> {
        return this.wayfinder.getShortestPaths(principal, body);
    }



    @Post('paths')
    @HttpCode(200)
    public getPaths(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetPaths.Request)) body: API.GetPaths.Request,
    ): Promise<Wayfinder.Traversal> {
        return this.wayfinder.getPaths(principal, body);
    }
}
