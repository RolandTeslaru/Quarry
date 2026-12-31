import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import { CurrentPrincipal } from '@quarry/platform-kernel/auth/current-principal';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ZodPipe } from '@quarry/platform-kernel/http/zod.pipe';
import { OntologyQueryService } from '../ontology-query.service';

import API         = Ontology.API.Object;
import Quicksearch = Ontology.Query.Quicksearch;
import SQL         = Ontology.Query.SQL;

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
        @Body(new ZodPipe(SQL.Request)) body: SQL.Request,
    ): Promise<SQL.Response> {
        return this.ontologyQuery.query(principal, body);
    }



    @Post('get')
    @HttpCode(200)
    public getObject(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Get.Request)) body: API.Get.Request,
    ): Promise<API.Get.Response> {
        return this.ontologyQuery.getObject(principal, body);
    }



    @Post('get-metas')
    @HttpCode(200)
    public getObjectMetas(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Meta.GetMany.Request)) body: API.Meta.GetMany.Request,
    ): Promise<API.Meta.GetMany.Response> {
        return this.ontologyQuery.getObjectMetas(principal, body);
    }



    @Post('group')
    @HttpCode(200)
    public groupObjects(
        @CurrentPrincipal() principal: Principal.User,
        @Body(new ZodPipe(API.Group.Request)) body: API.Group.Request,
    ): Promise<API.Group.Response> {
        return this.ontologyQuery.groupObjects(principal, body);
    }
}
