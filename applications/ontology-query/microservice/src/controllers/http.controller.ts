import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { OntologyQueryService } from '../ontology-query.service';

import API         = Ontology.API.Query;
import Quicksearch = Ontology.Quicksearch;
import Query       = Ontology.Query;

@Controller('ontology/objects')
export class OntologyQueryController {

    public constructor(private readonly ontologyQuery: OntologyQueryService) {}



    @Post('quick-search')
    @HttpCode(200)
    public quickSearch(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(Quicksearch.Request)) body: Quicksearch.Request,
    ): Promise<Quicksearch.Response> {
        return this.ontologyQuery.quickSearch(principal, body);
    }



    @Post('quick-search/filter-counts')
    @HttpCode(200)
    public getFilterCounts(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(Quicksearch.FilterCounts.Request)) body: Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {
        return this.ontologyQuery.getFilterCounts(principal, body);
    }



    @Post('quick-search/filter-values')
    @HttpCode(200)
    public getFilterValues(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(Quicksearch.FilterValues.Request)) body: Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {
        return this.ontologyQuery.getFilterValues(principal, body);
    }



    @Post('query')
    @HttpCode(200)
    public query(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(Query.Request)) body: Query.Request,
    ): Promise<Query.Response> {
        return this.ontologyQuery.query(principal, body);
    }



    @Post('get')
    @HttpCode(200)
    public getObject(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetObject.Request)) body: API.GetObject.Request,
    ): Promise<API.GetObject.Response> {
        return this.ontologyQuery.getObject(principal, body);
    }



    @Post('get-metas')
    @HttpCode(200)
    public getObjectMetas(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GetObjectMetas.Request)) body: API.GetObjectMetas.Request,
    ): Promise<API.GetObjectMetas.Response> {
        return this.ontologyQuery.getObjectMetas(principal, body);
    }



    @Post('group')
    @HttpCode(200)
    public groupObjects(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.GroupObjects.Request)) body: API.GroupObjects.Request,
    ): Promise<API.GroupObjects.Response> {
        return this.ontologyQuery.groupObjects(principal, body);
    }
}
