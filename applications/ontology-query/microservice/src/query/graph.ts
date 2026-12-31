import { BadRequestException } from '@nestjs/common';
import type { QueryExecutorProvider } from 'kysely';
import { gql, type GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import type { Relationship } from '../services/wayfinder/relationships';

import Hop = Ontology.Wayfinder.Hop;



export function getGraphSchema(
    trx:    QueryExecutorProvider,
    tables: OntologyStorageService.Tables,
    links:  GQL.Schema['links'],
): GQL.Schema {

    const nodes: GQL.Schema['nodes'] = {};

    for (const [rid, { objectType, table }] of Object.entries(tables))
        nodes[rid] = {
            table: table.compile(trx).sql,
            key:   objectType.primaryKey,
        };

    return {
        nodes,
        links,
    };
}



export function getRoute(relations: Relationship[], hops: Hop[]) {

    const byHop = new Map(relations.map(relation => [
        Hop.getKey(relation.hop),
        relation,
    ]));

    return hops.map(hop => {
        const relation = byHop.get(Hop.getKey(hop));

        if (!relation)
            throw new BadRequestException('This relationship is unavailable');

        return relation;
    });
}



// The objects along a route are n0, n1, …; the intermediary between n0 and n1 is m0.
export function getRouteQuery(route: Relationship[]): GQL.Query {

    const names = ['n0'];
    const paths: GQL.Path[] = [];

    let path = gql.path().node('n0', route[0].hop.source);

    for (const [index, { hop, incoming, outgoing, opposite }] of route.entries()) {
        const target = `n${index + 1}`;

        // A polymorphic intermediary represents this link only when both endpoint keys resolve.
        if (opposite)
            paths.push(gql.path().node(`n${index}`).out(undefined, opposite.label).node(`other${index}`, opposite.type));

        if (incoming && hop.intermediary) {
            names.push(`m${index}`);
            path = path.in(undefined, incoming).node(`m${index}`, hop.intermediary);
        }
        else if (incoming) {
            path = path.in(undefined, incoming).node(target, hop.target);
        }

        if (outgoing)
            path = path.out(undefined, outgoing).node(target, hop.target);

        names.push(target);
    }

    const ids = names.map(name => gql.as(gql.fn.elementId(name), name));

    return gql.match(path, ...paths).return(ids);
}
