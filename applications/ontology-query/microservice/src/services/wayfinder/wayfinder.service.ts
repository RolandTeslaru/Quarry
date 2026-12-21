import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getTypes, rethrowQueryError } from '../../read';
import { getPaths, getShortestPaths } from './paths';
import { getObjectMetas, getObjects, type Graph } from './pggraph';
import { getGraph, getReachableTypes, type Relationship } from './relationships';
import { getConnections } from './traversal';
import { getSharedNeighbors } from './shared-neighbors';

import API       = Ontology.API.Wayfinder;
import Wayfinder = Ontology.Wayfinder;
import Reference = Ontology.Object.Reference;

// pgGraph budgets node visibility against the size of the selected projection.
const GRAPH_QUERY_MEMORY_MB = 512;

type Definition = ReturnType<typeof getGraph>;
type Read<T>    = (graph: Graph, definition: Definition) => Promise<T>;

@Injectable()
export class WayfinderService {

    public constructor(
        private readonly semantic: OntologySemanticService,
        private readonly storage:  OntologyStorageService,
    ) {}



    @Transactional()
    public async hydrateGraph(
        principal: Principal,
        request:   API.HydrateGraph.Request,
    ): Promise<Wayfinder.Graph> {

        const { starts, links } = request;

        return this.read(principal, starts, async (graph, definition) => {
            const { types, relations, unavailable } = definition;
            const items = await getObjectMetas(graph, starts);

            const saved      = new Set(links.map(Wayfinder.linkKey));
            const directions = links.map(Wayfinder.getDirection);
            const requested  = new Set(directions.map(Wayfinder.relationKey));

            const requestedRelations = relations.filter(({ direction }) =>
                requested.has(Wayfinder.relationKey(direction)),
            );

            const result = await getLinks(graph, requestedRelations, starts, starts);

            return {
                items,
                links: result.links.filter(link => saved.has(Wayfinder.linkKey(link))),
                directions: relations.map(relation => relation.direction),
                types,
                unavailable,
                partial: result.partial,
            };
        });
    }



    @Transactional()
    public async getObjects(
        principal: Principal,
        request:   API.GetObjects.Request,
    ): Promise<API.GetObjects.Response> {

        const { starts } = request;

        return this.read(principal, starts, async graph => ({
            items: await getObjects(graph, starts),
        }));
    }



    @Transactional()
    public async getNeighbors(
        principal: Principal,
        request:   API.GetNeighbors.Request,
    ): Promise<Wayfinder.Neighbors> {

        const { starts } = request;

        return this.read(principal, starts, async (graph, definition) => {
            const sources   = new Set(starts.map(object => object.objectTypeRid));
            const relations = definition.relations.filter(({ direction }) => sources.has(direction.source));
            const types: Wayfinder.Neighbors['types'] = {};

            for (const { direction } of relations)
                types[direction.target] = definition.types[direction.target];

            const result = await getLinks(graph, relations, starts);

            return {
                ...result,
                directions: relations.map(relation => relation.direction),
                types,
            };
        });
    }



    @Transactional()
    public async getLinks(
        principal: Principal,
        request:   API.GetLinks.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts, within } = request;

        return this.read(principal, starts, (graph, { relations }) => getLinks(graph, relations, starts, within));
    }



    @Transactional()
    public async getSharedNeighbors(
        principal: Principal,
        request:   API.GetSharedNeighbors.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts } = request;

        return this.traverse(principal, starts, (graph, relations) => getSharedNeighbors(graph, relations, starts));
    }



    @Transactional()
    public async getShortestPaths(
        principal: Principal,
        request:   API.GetShortestPaths.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts } = request;

        return this.traverse(principal, starts, (graph, relations) => getShortestPaths(graph, relations, starts));
    }



    @Transactional()
    public async getPaths(
        principal: Principal,
        request:   API.GetPaths.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts, hops } = request;

        return this.traverse(principal, starts, (graph, relations) => getPaths(graph, relations, starts, hops));
    }



    private async traverse(
        principal: Principal,
        starts:    Reference[],
        work:      (graph: Graph, relations: Relationship[]) => Promise<Wayfinder.Traversal>,
    ): Promise<Wayfinder.Traversal> {

        return this.read(principal, starts, async (graph, definition) => {
            const result = await work(graph, definition.relations);

            return {
                links:   uniqueLinks(result.links),
                partial: result.partial,
            };
        });
    }



    private async read<T>(principal: Principal, starts: Reference[], work: Read<T>): Promise<T> {

        const { linkTypes } = await this.semantic.linkTypes.list(principal);
        const reachable     = getReachableTypes(starts, linkTypes);
        const scope         = await getTypes(principal, this.semantic, this.storage, reachable);
        const definition    = getGraph(scope.live, linkTypes, starts);

        const { nodes, edges } = definition;
        const projection = nodes.length ? await this.storage.prepareGraph(principal, nodes, edges) : undefined;

        return this.storage.withReadTransaction(principal, nodes, async (trx, tables) => {
            if (projection) {
                await sql`set local graph.query_memory_mb = ${sql.lit(GRAPH_QUERY_MEMORY_MB)}`.execute(trx);
                await sql`select graph.set_current_graph(${projection.name})`.execute(trx);
            }

            return work({
                trx,
                labels: projection?.labels ?? {},
                tables,
            }, definition);
        }).catch(rethrowQueryError);
    }
}



function uniqueLinks(links: Wayfinder.Link[]) {

    const unique = new Map<string, Wayfinder.Link>();

    for (const link of links)
        unique.set(Wayfinder.linkKey(link), link);

    return [...unique.values()];
}



async function getLinks(
    graph:     Graph,
    relations: Relationship[],
    starts:    Reference[],
    within?:   Reference[],
) {

    const { connections, partial } = await getConnections(graph, relations, starts, within);

    return {
        links: uniqueLinks(connections.map(connection => connection.link)),
        partial,
    };
}
