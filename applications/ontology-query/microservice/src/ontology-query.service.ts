import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { QueryExecutorProvider } from 'kysely';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getTypes, rethrowQueryError } from './read';
import { WayfinderService } from './services/wayfinder/wayfinder.service';
import { query } from './query/query';
import { getFilterCounts, getFilterValues } from './search/filters';
import { quickSearch } from './search/quick-search';

import ObjectType  = Ontology.ObjectType;
import Quicksearch = Ontology.Quicksearch;
import Tables      = OntologyStorageService.Tables;

@Injectable()
export class OntologyQueryService {

    public constructor(
        public readonly wayfinder: WayfinderService,
        private readonly semantic: OntologySemanticService,
        private readonly storage:  OntologyStorageService,
    ) {}



    @Transactional()
    public async quickSearch(
        principal: Principal,
        request:   Quicksearch.Request,
    ): Promise<Quicksearch.Response> {
        return this.withSearch(principal, request, (trx, tables) => quickSearch(trx, tables, request));
    }



    @Transactional()
    public async getFilterCounts(
        principal: Principal,
        request:   Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {
        return this.withSearch(principal, request, (trx, tables) => getFilterCounts(trx, tables, request));
    }



    @Transactional()
    public async getFilterValues(
        principal: Principal,
        request:   Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        return this.withSearch(principal, request, (trx, tables, selected) => {
            if (!selected || !Object.hasOwn(selected.properties, request.property))
                throw new BadRequestException('Select one object type and a valid filter property');

            return getFilterValues(trx, tables, tables[selected.rid], request);
        });
    }



    @Transactional()
    public async query(principal: Principal, request: Ontology.Query.Request): Promise<Ontology.Query.Response> {

        const types = await getTypes(principal, this.semantic, this.storage);

        return this.storage.withReadTransaction(principal, types.live, (trx, tables) =>
            query(trx, tables, request).catch(rethrowQueryError),
        );
    }



    private async withSearch<T>(
        principal: Principal,
        request:   Omit<Quicksearch.Request, 'page'>,
        read:      (trx: QueryExecutorProvider, tables: Tables, selected?: ObjectType) => Promise<T>,
    ): Promise<T> {

        const types = await getTypes(principal, this.semantic, this.storage);

        return this.storage.withReadTransaction(principal, types.live, (trx, tables) => {
            const selected = assertSearch(types.readable, tables, request);

            return read(trx, tables, selected).catch(rethrowQueryError);
        });
    }
}



function assertSearch(
    readable: Set<ObjectType.Rid>,
    tables:   Tables,
    request:  Omit<Quicksearch.Request, 'page'>,
): ObjectType | undefined {

    const { filters, sort, facet } = request;

    let selected: ObjectType | undefined;

    for (const [index, filter] of filters.entries()) {
        if (filter.type === 'objectType') {
            if (index !== 0)
                throw new BadRequestException('The object type filter must come first');

            for (const rid of filter.rids)
                if (!readable.has(rid))
                    throw new NotFoundException('Object type not found');

            if (filter.rids.length === 1)
                selected = tables[filter.rids[0]]?.objectType;

            continue;
        }

        if (!selected)
            throw new BadRequestException('Select one object type before filtering its properties');

        if (filter.type === 'property') {
            assertPropertyFilter(selected, filter);
            continue;
        }

        const source = tables[filter.objectTypeRid]?.objectType;

        if (!source)
            throw new NotFoundException('Object type not found');

        if (!Object.hasOwn(source.properties, filter.property))
            throw new BadRequestException('Unknown or unavailable filter property');

        for (const condition of filter.filters)
            assertPropertyFilter(source, condition);
    }

    if (sort?.by === 'property' && (!selected || !Object.hasOwn(selected.properties, sort.property)))
        throw new BadRequestException('Select one object type and a valid sort property');

    if (facet) {
        if (!selected || !Object.hasOwn(selected.properties, facet.property))
            throw new BadRequestException('Select one object type and a valid facet property');

        if (facet.position < 1 || facet.position > filters.length)
            throw new BadRequestException('Invalid facet position');

        const { type } = selected.properties[facet.property];

        if (typeof facet.interval === 'string' && type !== 'date' && type !== 'timestamp')
            throw new BadRequestException('A calendar interval requires a date or timestamp');

        if (typeof facet.interval === 'number' && !['integer', 'long', 'decimal', 'double'].includes(type))
            throw new BadRequestException('A numeric interval requires a numeric property');
    }

    return selected;
}



function assertPropertyFilter(objectType: ObjectType, filter: Quicksearch.PropertyFilter): void {

    if (objectType.rid !== filter.objectTypeRid)
        throw new BadRequestException('Select one object type before filtering its properties');

    if (!Object.hasOwn(objectType.properties, filter.property))
        throw new BadRequestException('Unknown or unavailable filter property');

    const { type } = objectType.properties[filter.property];

    if (filter.operator === 'contains' && type !== 'string')
        throw new BadRequestException('Contains requires a text property');

    if (filter.operator === 'range') {
        if (type === 'boolean' || type === 'string')
            throw new BadRequestException('Ranges require a numeric or date property');

        if (filter.from !== undefined)
            assertValue(type, filter.from);

        if (filter.to !== undefined)
            assertValue(type, filter.to);
    }

    if (filter.operator === 'in')
        for (const value of filter.values)
            assertValue(type, value);
}



function assertValue(type: Ontology.Property.Type, value: Ontology.Property.Value): void {

    switch (type) {
        case 'date':
        case 'timestamp':
        case 'string':
            if (typeof value === 'string')
                return;
            break;
        case 'boolean':
            if (typeof value === 'boolean')
                return;
            break;
        case 'long':
        case 'decimal':
            if (typeof value === 'number' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)))
                return;
            break;
        case 'integer':
        case 'double':
            if (typeof value === 'number')
                return;
    }

    throw new BadRequestException(`Expected a ${type} filter value`);
}
