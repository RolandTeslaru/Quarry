import { BadRequestException } from '@nestjs/common';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getRouteQuery } from '../../query/graph';
import type { Join } from '../../query/joins';

import Filter    = Ontology.Query.Filter;
import Wayfinder = Ontology.Wayfinder;
import Tables    = OntologyStorageService.Tables;



// One query for the whole route, with each step's filters. None if its hops don't follow on from each other.
export function getPathQuery(tables: Tables, route: Join[], path: Wayfinder.Path): GQL.Query | null {

    const { start, hops } = path;

    let type  = start.objectTypeRid;
    let query = getRouteQuery(route);

    for (const filter of start.filters) {
        assertProperty(tables, type, filter);
        query = query.where(getCondition('n0', filter));
    }

    for (const [index, { hop }] of route.entries()) {
        const { filters } = hops[index];

        if (type !== hop.source)
            return null;

        type = hop.target;

        const target       = `n${index + 1}`;
        const intermediary = hop.origin ? `n${index}` : `m${index}`;

        for (const filter of filters) {
            const rid      = filter.on === 'link' ? hop.intermediary : type;
            const variable = filter.on === 'link' ? intermediary : target;

            assertProperty(tables, rid, filter);
            query = query.where(getCondition(variable, filter));
        }
    }

    return query;
}



function assertProperty(tables: Tables, rid: Ontology.ObjectType.Rid | undefined, filter: Filter.Property) {

    const properties = rid && tables[rid]?.objectType.properties;

    if (!properties || rid !== filter.objectTypeRid || !Object.hasOwn(properties, filter.property))
        throw new BadRequestException('Unknown property for this relationship');
}



function getCondition(variable: string, filter: Filter.Property): GQL.Expression.Predicate {

    const field = gql.ref(variable, filter.property);

    switch (filter.operator) {
        case 'present':
            return gql.isNotNull(field);
        case 'missing':
            return gql.isNull(field);
        case 'in':
            return gql.inList(field, filter.values);
        case 'contains':
            return gql.contains(gql.fn.lower(field), gql.fn.lower(gql.value(filter.value)));
        case 'range': {
            const bounds: GQL.Expression.Predicate[] = [];

            if (filter.from !== undefined)
                bounds.push(gql.compare(field, '>=', filter.from));

            if (filter.to !== undefined)
                bounds.push(gql.compare(field, '<', filter.to));

            return gql.and(...bounds);
        }
    }
}
