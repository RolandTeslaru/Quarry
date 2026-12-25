import { Injectable } from '@nestjs/common';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectRepository } from './object.repository';
import { WayfinderService } from './services/wayfinder/wayfinder.service';

import API         = Ontology.API.Query;
import OObject     = Ontology.Object;
import Quicksearch = Ontology.Quicksearch;

@Injectable()
export class OntologyQueryService {

    public constructor(
        public readonly wayfinder:   WayfinderService,
        private readonly semantic:   OntologySemanticService,
        private readonly storage:    OntologyStorageService,
        private readonly repository: ObjectRepository,
    ) {}



    // ── Objects ──────────────────────────────────────────────────────────────────────────────────────────────────────

    public async getObject(principal: Principal, request: API.GetObject.Request): Promise<API.GetObject.Response> {

        const { rid } = request;

        const tables = await this.getTables(principal, [rid]);
        const object = await this.repository.get(principal, tables, rid);

        return { object };
    }



    public async getObjectMetas(
        principal: Principal,
        request:   API.GetObjectMetas.Request,
    ): Promise<API.GetObjectMetas.Response> {

        const { rids } = request;

        const tables  = await this.getTables(principal, rids);
        const objects = await this.repository.getMetas(principal, tables, rids);

        return { objects };
    }



    public async groupObjects(
        principal: Principal,
        request:   API.GroupObjects.Request,
    ): Promise<API.GroupObjects.Response> {

        const tables = await this.getTables(principal, request.rids);
        const groups = await this.repository.group(principal, tables, request);

        return { groups };
    }



    // ── Search ───────────────────────────────────────────────────────────────────────────────────────────────────────

    public async quickSearch(principal: Principal, request: Quicksearch.Request): Promise<Quicksearch.Response> {

        const tables = await this.getTables(principal);

        return this.repository.search(principal, tables, request);
    }



    public async getFilterCounts(
        principal: Principal,
        request:   Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {

        const tables = await this.getTables(principal);

        return this.repository.getFilterCounts(principal, tables, request);
    }



    public async getFilterValues(
        principal: Principal,
        request:   Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        const tables = await this.getTables(principal);

        return this.repository.getFilterValues(principal, tables, request);
    }



    // ── SQL ──────────────────────────────────────────────────────────────────────────────────────────────────────────

    public async query(principal: Principal, request: Ontology.Query.Request): Promise<Ontology.Query.Response> {

        const tables = await this.getTables(principal);

        return this.repository.query(principal, tables, request);
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // The live tables of the types the caller can read: all of them, or only the ones these objects are of.
    private async getTables(principal: Principal, rids?: OObject.Rid[]): Promise<OntologyStorageService.Tables> {

        const { objectTypes } = await this.semantic.objectTypes.list(principal);

        if (!rids)
            return this.storage.getLiveTables(objectTypes);

        const wanted = new Set(rids.map(OObject.getTypeRid));

        return this.storage.getLiveTables(objectTypes.filter(({ rid }) => wanted.has(rid)));
    }
}
