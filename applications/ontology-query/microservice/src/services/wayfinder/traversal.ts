import { gql } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import { getKeys } from '../../items';
import { getMatches, identifiers, type Graph, type Match, type Pattern, type Segment } from './pggraph';
import type { Connection, Relationship } from './relationships';

import Wayfinder = Ontology.Wayfinder;
import Reference = Ontology.Object.Reference;



export function getSegments(graph: Graph, relation: Relationship, index: number): Segment[] {

    const { direction, incoming, outgoing, opposite } = relation;
    const target = `n${index + 1}`;

    let source = `n${index}`;
    let label  = graph.labels[direction.source];

    const segments: Segment[] = [];

    // A polymorphic intermediary represents this link only when both endpoint keys resolve.
    if (opposite) {
        const name = `other${index}`;

        segments.push({
            source,
            target: name,
            path: gql.path()
                .node(source, label)
                .out(undefined, opposite.label)
                .node(name, graph.labels[opposite.type]),
        });
    }

    if (incoming) {
        const next = direction.via ? `m${index}` : target;
        const end  = graph.labels[direction.via ?? direction.target];

        segments.push({
            source,
            target: next,
            path: gql.path().node(source, label).in(undefined, incoming).node(next, end),
        });

        source = next;
        label  = end;
    }

    if (outgoing)
        segments.push({
            source,
            target,
            path: gql.path()
                .node(source, label)
                .out(undefined, outgoing)
                .node(target, graph.labels[direction.target]),
        });

    return segments;
}



export function getConnection(row: Match, direction: Wayfinder.Direction, index: number): Connection {

    const start = {
        objectTypeRid: direction.source,
        primaryKey:    row[`n${index}`]._id.id,
    };
    const end = {
        objectTypeRid: direction.target,
        primaryKey:    row[`n${index + 1}`]._id.id,
    };

    const link: Wayfinder.Link = {
        linkTypeRid: direction.linkTypeRid,
        a:           direction.side === 'a' ? start : end,
        b:           direction.side === 'a' ? end : start,
    };

    if (direction.origin) {
        link.fromVia = direction.side;
        link.via     = start;
    } else if (direction.via) {
        link.via = {
            objectTypeRid: direction.via,
            primaryKey:    row[`m${index}`]._id.id,
        };
    }

    return {
        start,
        end,
        link,
    };
}



export async function getConnections(
    graph:     Graph,
    relations: Relationship[],
    starts:    Iterable<Reference>,
    within?:   Reference[],
) {

    const sources = getKeys(starts);
    const targets = within && getKeys(within);

    type DirectedPattern = Pattern & { direction: Wayfinder.Direction };

    const patterns: DirectedPattern[] = [];

    for (const relation of relations) {
        const { direction } = relation;
        const keys = sources[direction.source];

        if (!keys || (targets && !targets[direction.target]))
            continue;

        const pattern: DirectedPattern = {
            direction,
            keys,
            segments: getSegments(graph, relation, 0),
        };

        if (targets)
            pattern.filters = {
                n1: [identifiers('n1', targets[direction.target])],
            };

        patterns.push(pattern);
    }

    const { rows, partial } = await getMatches(graph, patterns);

    return {
        connections: rows.map(({ row, pattern }) => getConnection(row, patterns[pattern].direction, 0)),
        partial,
    };
}
