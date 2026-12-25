import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectDatabase } from '../../object.database';
import { ObjectRepository } from '../../object.repository';
import { getPaths, getShortestPaths } from './paths';
import { getLinkMap, getReachableTypes, type Relationship } from './relationships';
import { getSharedNeighbors } from './shared-neighbors';
import { getConnections, uniqueLinks, type Graph } from './traversal';

import API        = Ontology.API.Wayfinder;
import Link       = Ontology.Link;
import Wayfinder  = Ontology.Wayfinder;
import Hop        = Ontology.Wayfinder.Hop;
import OObject    = Ontology.Object;
import ObjectType = Ontology.ObjectType;

@Injectable()
export class WayfinderService {

    public constructor(
        private readonly semantic:   OntologySemanticService,
        private readonly storage:    OntologyStorageService,
        private readonly repository: ObjectRepository,
    ) {}



    public async getRelationships(principal: Principal): Promise<Wayfinder.Relationships> {

        const { linkTypes }   = await this.semantic.linkTypes.list(principal);
        const { objectTypes } = await this.semantic.objectTypes.list(principal);

        const tables     = await this.storage.getLiveTables(objectTypes);
        const everywhere = Object.keys(tables) as ObjectType.Rid[];

        const { types, relations, unavailable } = getLinkMap(tables, linkTypes, everywhere);

        return {
            types,
            hops: relations.map(relation => relation.hop),
            unavailable,
        };
    }



    // One transaction on the index for all of a method's queries, so they see the same objects.
    @Transactional(ObjectDatabase.connectionName)
    public async hydrateGraph(
        principal: Principal,
        request:   API.HydrateGraph.Request,
    ): Promise<Wayfinder.Graph> {

        const { starts, links } = request;

        const graph = await this.getGraph(principal, getObjectTypeRids(starts));
        const items = await this.repository.getMetas(principal, graph.tables, starts);

        const saved     = new Set(links.map(Link.getId));
        const hops      = links.map(Hop.getForLink);
        const requested = new Set(hops.map(Hop.getKey));
        const relations = graph.relations.filter(({ hop }) => requested.has(Hop.getKey(hop)));

        const result = await getLinks(graph, relations, starts, starts);

        return {
            items,
            links:       result.links.filter(link => saved.has(Link.getId(link))),
            hops:        graph.relations.map(relation => relation.hop),
            types:       graph.types,
            unavailable: graph.unavailable,
            partial:     result.partial,
        };
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getNeighbors(
        principal: Principal,
        request:   API.GetNeighbors.Request,
    ): Promise<Wayfinder.Neighbors> {

        const { starts } = request;

        const sources   = getObjectTypeRids(starts);
        const graph     = await this.getGraph(principal, sources);
        const relations = graph.relations.filter(({ hop }) => sources.has(hop.source));

        const { connections, partial } = await getConnections(graph, relations, starts);

        // Only the hops that lead somewhere from these objects.
        const followed = new Set(connections.map(({ hop }) => Hop.getKey(hop)));
        const hops     = relations.map(({ hop }) => hop).filter(hop => followed.has(Hop.getKey(hop)));

        const types: Wayfinder.Neighbors['types'] = {};

        for (const hop of hops)
            types[hop.target] = graph.types[hop.target];

        return {
            links: uniqueLinks(connections.map(({ link }) => link)),
            hops,
            types,
            partial,
        };
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getLinks(
        principal: Principal,
        request:   API.GetLinks.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts, within } = request;

        const graph = await this.getGraph(principal, getObjectTypeRids(starts));

        return getLinks(graph, graph.relations, starts, within);
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getSharedNeighbors(
        principal: Principal,
        request:   API.GetSharedNeighbors.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts } = request;

        const graph = await this.getGraph(principal, getObjectTypeRids(starts));

        return getSharedNeighbors(graph, starts);
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getShortestPaths(
        principal: Principal,
        request:   API.GetShortestPaths.Request,
    ): Promise<Wayfinder.Traversal> {

        const { starts } = request;

        const graph = await this.getGraph(principal, getObjectTypeRids(starts));

        return getShortestPaths(graph, starts);
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getPaths(
        principal: Principal,
        request:   API.GetPaths.Request,
    ): Promise<Wayfinder.Traversal> {

        const graph = await this.getGraph(principal, new Set([request.start.objectTypeRid]));

        return getPaths(graph, request);
    }



    // What can be reached from these types, and a way to query it.
    private async getGraph(principal: Principal, starts: Set<ObjectType.Rid>): Promise<Graph> {

        const { linkTypes }   = await this.semantic.linkTypes.list(principal);
        const { objectTypes } = await this.semantic.objectTypes.list(principal);

        const reachable = getReachableTypes(starts, linkTypes);
        const tables    = await this.storage.getLiveTables(objectTypes.filter(({ rid }) => reachable.has(rid)));

        const { links, ...map } = getLinkMap(tables, linkTypes, starts);

        return {
            ...map,
            tables,
            match: queries => this.repository.match(principal, tables, links, queries),
        };
    }
}



function getObjectTypeRids(objects: OObject.Rid[]) {
    return new Set(objects.map(rid => OObject.getTypeRid(rid)));
}



async function getLinks(
    graph:     Graph,
    relations: Relationship[],
    starts:    OObject.Rid[],
    within?:   OObject.Rid[],
) {

    const { connections, partial } = await getConnections(graph, relations, starts, within);

    return {
        links: uniqueLinks(connections.map(connection => connection.link)),
        partial,
    };
}
