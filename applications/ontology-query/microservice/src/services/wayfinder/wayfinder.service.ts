import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { OntologySemanticService, type ResourceCollector } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectDatabase } from '../../object.database';
import { ObjectRepository } from '../../object.repository';
import { getRoute } from '../../query/graph';
import { getJoins, type Sources } from '../../query/joins';
import { getPathQuery } from './paths';
import { getConnection, getConnectionQueries, uniqueLinks, type Connection } from './traversal';
import { WayfinderRepository } from './wayfinder.repository';

import API        = Ontology.API.Wayfinder;
import Link       = Ontology.Link;
import Wayfinder  = Ontology.Wayfinder;
import Hop        = Ontology.Wayfinder.Hop;
import OObject    = Ontology.Object;
import ObjectType = Ontology.ObjectType;

/**
 * Follows links between objects. Each search collects the link types and object types it needs, works out how their
 * tables join, and reads the links from the index.
 *
 * Its transaction on the index covers all of a search's queries, so they see the same objects.
 */
@Injectable()
export class WayfinderService {

    public constructor(
        private readonly semantic:   OntologySemanticService,
        private readonly storage:    OntologyStorageService,
        private readonly objects:    ObjectRepository,
        private readonly repository: WayfinderRepository,
    ) {}



    // ── Types ────────────────────────────────────────────────────────────────────────────────────────────────────────

    public async getRelationships(principal: Principal): Promise<Wayfinder.Relationships> {

        const resources = await this.semantic.collector.collectAll(principal);

        const { tables, joins, unavailable } = await this.getSources(resources);

        return {
            types: getTypes(tables),
            hops:  joins.map(join => join.hop),
            unavailable,
        };
    }



    // ── Graph ────────────────────────────────────────────────────────────────────────────────────────────────────────

    // A saved graph's objects and links, as they are now: what's gone is left out.
    @Transactional(ObjectDatabase.connectionName)
    public async hydrateGraph(
        principal: Principal,
        request:   API.HydrateGraph.Request,
    ): Promise<Wayfinder.Graph> {

        const { starts, links } = request;

        const resources = await this.semantic.collector.collectAllFromLinkTypes(
            principal,
            links.map(link => link.linkTypeRid),
            getObjectTypeRids(starts),
        );

        const sources = await this.getSources(resources);
        const items   = await this.objects.getMetas(principal, sources.tables, starts);

        const saved    = new Set(links.map(Link.getId));
        const followed = new Set(links.map(link => Hop.getKey(Hop.getForLink(link))));
        const joins    = sources.joins.filter(({ hop }) => followed.has(Hop.getKey(hop)));

        const queries = getConnectionQueries(joins, starts, starts);
        const rows    = await this.repository.getSavedLinks(principal, sources, queries, links);

        const current = rows.map(({ row, query }) => getConnection(row, queries[query].hop, 0).link);

        return {
            items,
            links:       current.filter(link => saved.has(Link.getId(link))),
            hops:        sources.joins.map(join => join.hop),
            types:       getTypes(sources.tables),
            unavailable: sources.unavailable,
            partial:     false,
        };
    }



    // ── Links ────────────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional(ObjectDatabase.connectionName)
    public async getNeighbors(
        principal: Principal,
        request:   API.GetNeighbors.Request,
    ): Promise<Wayfinder.Neighbors> {

        const { starts } = request;

        const sources = await this.getSourcesAround(principal, starts);
        const { connections, partial } = await this.getConnections(principal, sources, starts);

        const followed = new Set(connections.map(({ hop }) => hop));
        const hops     = sources.joins.map(({ hop }) => hop).filter(hop => followed.has(hop));

        const reachable = getTypes(sources.tables);
        const types: Wayfinder.Neighbors['types'] = {};

        for (const hop of hops)
            types[hop.target] = reachable[hop.target];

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

        const sources = await this.getSourcesAround(principal, starts);
        const { connections, partial } = await this.getConnections(principal, sources, starts, within);

        return {
            links: uniqueLinks(connections.map(({ link }) => link)),
            partial,
        };
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getSharedNeighbors(
        principal: Principal,
        request:   API.GetSharedNeighbors.Request,
    ): Promise<Wayfinder.Traversal> {

        const starts  = new Set(request.starts);
        const sources = await this.getSourcesAround(principal, starts);
        const queries = getConnectionQueries(sources.joins, starts);

        const { rows, partial } = await this.repository.getSharedNeighbors(principal, sources, queries, starts.size);

        const links = rows.map(({ row, query }) => getConnection(row, queries[query].hop, 0).link);

        return {
            links: uniqueLinks(links),
            partial,
        };
    }



    // ── Paths ────────────────────────────────────────────────────────────────────────────────────────────────────────

    // Breadth-first, one hop at a time, so an object-backed link counts once. The way there can go through any type.
    @Transactional(ObjectDatabase.connectionName)
    public async getShortestPaths(
        principal: Principal,
        request:   API.GetShortestPaths.Request,
    ): Promise<Wayfinder.Traversal> {

        const [source, target] = request.starts;

        const resources = await this.semantic.collector.collectAll(principal);
        const sources   = await this.getSources(resources);

        const visited = new Set([source]);
        const parents = new Map<OObject.Rid, Connection>();

        let frontier = [source];
        let partial  = false;

        const links: Link[] = [];

        for (let depth = 0; depth < Wayfinder.MAX_DEPTH && frontier.length; depth++) {
            const result = await this.getConnections(principal, sources, frontier);

            partial ||= result.partial;
            frontier = [];

            for (const connection of result.connections) {
                const { end } = connection;

                if (visited.has(end))
                    continue;

                visited.add(end);
                parents.set(end, connection);
                frontier.push(end);
            }

            if (parents.has(target)) {
                let current = parents.get(target);

                while (current) {
                    links.unshift(current.link);
                    current = parents.get(current.start);
                }

                return {
                    links,
                    partial,
                };
            }
        }

        return {
            links,
            partial: partial || frontier.length > 0,
        };
    }



    @Transactional(ObjectDatabase.connectionName)
    public async getPaths(
        principal: Principal,
        request:   API.GetPaths.Request,
    ): Promise<Wayfinder.Traversal> {

        const { start, hops } = request;

        const resources = await this.semantic.collector.collectAllFromLinkTypes(
            principal,
            hops.map(hop => hop.linkTypeRid),
            [start.objectTypeRid],
        );

        const sources = await this.getSources(resources);
        const route   = getRoute(sources.joins, hops);
        const query   = getPathQuery(sources.tables, route, request);

        if (!query)
            return {
                links:   [],
                partial: false,
            };

        const { rows, partial } = await this.repository.match(principal, sources, [query]);

        const links: Link[] = [];

        for (const { row } of rows)
            for (const [index, { hop }] of route.entries())
                links.push(getConnection(row, hop, index).link);

        return {
            links: uniqueLinks(links),
            partial,
        };
    }



    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────

    private async getSourcesAround(principal: Principal, starts: Iterable<OObject.Rid>) {

        const resources = await this.semantic.collector.collectAllFromObjectTypes(principal, getObjectTypeRids(starts));

        return this.getSources(resources);
    }



    private async getSources({ linkTypes, objectTypes }: ResourceCollector.Resources) {

        const tables = await this.storage.getLiveTables(objectTypes);

        return {
            tables,
            ...getJoins(tables, linkTypes),
        };
    }



    private async getConnections(
        principal: Principal,
        sources:   Sources,
        starts:    OObject.Rid[],
        within?:   OObject.Rid[],
    ) {

        const queries = getConnectionQueries(sources.joins, starts, within);
        const { rows, partial } = await this.repository.match(principal, sources, queries.map(({ query }) => query));

        return {
            connections: rows.map(({ row, query }) => getConnection(row, queries[query].hop, 0)),
            partial,
        };
    }
}



function getObjectTypeRids(objects: Iterable<OObject.Rid>) {
    return new Set(Array.from(objects, OObject.getTypeRid));
}



function getTypes(tables: OntologyStorageService.Tables) {

    const types: Record<ObjectType.Rid, ObjectType.Meta> = {};

    for (const { objectType } of Object.values(tables)) {
        const { properties, description, ...meta } = objectType;

        types[objectType.rid] = {
            ...meta,
            propertyCount: Object.keys(properties).length,
        };
    }

    return types;
}
