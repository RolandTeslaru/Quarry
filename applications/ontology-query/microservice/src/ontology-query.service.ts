import { BadRequestException, Injectable } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectRepository } from './object.repository';
import type { ScopeCompiler } from './scope/compiler';
import { getLinkMap } from './services/wayfinder/relationships';
import { WayfinderService } from './services/wayfinder/wayfinder.service';

import API         = Ontology.API.Object;
import OObject     = Ontology.Object;
import Filter      = Ontology.Query.Filter;
import Quicksearch = Ontology.Query.Quicksearch;
import SQL         = Ontology.Query.SQL;

@Injectable()
export class OntologyQueryService {

    public constructor(
        public readonly wayfinder:   WayfinderService,
        private readonly semantic:   OntologySemanticService,
        private readonly storage:    OntologyStorageService,
        private readonly repository: ObjectRepository,
    ) {}



    // ── Objects ──────────────────────────────────────────────────────────────────────────────────────────────────────

    public async getObject(principal: Principal, request: API.Get.Request): Promise<API.Get.Response> {

        const { rid } = request;

        const tables = await this.getTables(principal, [rid]);
        const object = await this.repository.get(principal, tables, rid);

        return { object };
    }



    public async getObjectMetas(
        principal: Principal,
        request:   API.Meta.GetMany.Request,
    ): Promise<API.Meta.GetMany.Response> {

        const { rids } = request;

        const tables  = await this.getTables(principal, rids);
        const objects = await this.repository.getMetas(principal, tables, rids);

        return { objects };
    }



    public async groupObjects(
        principal: Principal,
        request:   API.Group.Request,
    ): Promise<API.Group.Response> {

        const tables = await this.getTables(principal, request.rids);
        const groups = await this.repository.group(principal, tables, request);

        return { groups };
    }



    // ── Search ───────────────────────────────────────────────────────────────────────────────────────────────────────

    public async quickSearch(principal: Principal, request: Quicksearch.Request): Promise<Quicksearch.Response> {

        const sources = await this.getScopeSources(principal, request.filters);

        return this.repository.search(principal, sources, request);
    }



    public async getFilterCounts(
        principal: Principal,
        request:   Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {

        const sources = await this.getScopeSources(principal, request.filters);

        return this.repository.getFilterCounts(principal, sources, request);
    }



    public async getFilterValues(
        principal: Principal,
        request:   Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        const sources = await this.getScopeSources(principal, request.filters);

        return this.repository.getFilterValues(principal, sources, request);
    }



    // ── SQL ──────────────────────────────────────────────────────────────────────────────────────────────────────────

    public async query(principal: Principal, request: SQL.Request): Promise<SQL.Response> {

        const tables = await this.getTables(principal);

        return this.repository.query(principal, tables, request);
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

    private async getScopeSources(principal: Principal, filters: Filter[]): Promise<ScopeCompiler.Sources> {

        const tables = await this.getTables(principal);

        if (!filters.some(filter => filter.type === 'linkedTo'))
            return {
                tables,
                links:     {},
                relations: [],
            };

        const first = filters[0];

        if (first.type !== 'objectType' || first.rids.length !== 1)
            throw new BadRequestException('Select one object type before filtering by links');

        // Nested scopes can follow any readable link from either endpoint.
        const linkTypes            = await this.semantic.linkTypes.getAll(principal);
        const { links, relations } = getLinkMap(tables, linkTypes, first.rids);

        return {
            tables,
            links,
            relations,
        };
    }



    // The live tables of the types the caller can read: all of them, or only the ones these objects are of.
    private async getTables(principal: Principal, rids?: OObject.Rid[]): Promise<OntologyStorageService.Tables> {

        const objectTypes = await this.semantic.objectTypes.getAll(principal);

        if (!rids)
            return this.storage.getLiveTables(objectTypes);

        const wanted = new Set(rids.map(OObject.getTypeRid));

        return this.storage.getLiveTables(objectTypes.filter(({ rid }) => wanted.has(rid)));
    }
}
