import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, Library, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { json } from '@quarry/platform-kernel/db/table';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { OntologyDB } from '../../ontology-semantic.db';

import API        = Ontology.API.LinkType;
import Lineage    = Library.Lineage;
import LinkType   = Ontology.LinkType;
import ObjectType = Ontology.ObjectType;
import Pagination = Foundations.Pagination;
import Resource   = Library.Resource;

/** What a link type's definition is: what creating sets and replacing changes. */
export type LinkTypeDefinition = API.Replace.Request;

const SORTS = {
    name:        sql`lower(r.name)`,
    displayName: sql`lower(l.sides -> 'from' ->> 'displayName')`,
    updatedAt:   sql`r.updated_at`,
};

@Injectable()
export class LinkTypeRepository extends Repository<OntologyDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly library:  LibraryService,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('link-type')
    public async create(principal: Principal, values: LinkTypeDefinition & {
        rid:         LinkType.Rid;
        name:        string;
        description: string | null;
        parentRid:   Resource.Rid;
        ontologyRid: Ontology.Rid;
    }): Promise<LinkType> {
        const row = await this.trx
            .insertInto('ontology.link_type')
            .values({
                rid:               values.rid,
                ontology_rid:      values.ontologyRid,
                from_object_type_rid: values.sides.from.objectTypeRid,
                to_object_type_rid: values.sides.to.objectTypeRid,
                sides:             json(OntologyDB.LinkType.toSideRows(values.sides)),
                backing:           json(values.backing),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        await this.declareLineage(principal, values.rid, values);

        return OntologyDB.LinkType.toDomain(row, this.resource);
    }



    @Transactional()
    @Repository.Operation()
    public async replace(principal: Principal, rid: LinkType.Rid, definition: LinkTypeDefinition): Promise<void> {
        requireAffected(await this.trx
            .updateTable('ontology.link_type')
            .set({
                from_object_type_rid: definition.sides.from.objectTypeRid,
                to_object_type_rid: definition.sides.to.objectTypeRid,
                sides:             json(OntologyDB.LinkType.toSideRows(definition.sides)),
                backing:           json(definition.backing),
            })
            .where('rid', '=', rid)
            .executeTakeFirst());

        await this.declareLineage(principal, rid, definition);
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: LinkType.Rid): Promise<LinkType | null> {

        const [linkType] = await this.getMany(principal, [rid]);

        return linkType ?? null;
    }



    @Transactional()
    @Repository.Operation()
    public async getMany(principal: Principal, rids: LinkType.Rid[]): Promise<LinkType[]> {

        if (!rids.length)
            return [];

        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where('l.rid', 'in', rids)
            .where(isLive('r.rid'))
            .execute();

        return rows.map(OntologyDB.LinkType.fromJoined);
    }



    @Transactional()
    @Repository.Operation()
    public async getAll(principal: Principal): Promise<LinkType[]> {

        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where(isLive('r.rid'))
            .orderBy(SORTS.name)
            .execute();

        return rows.map(OntologyDB.LinkType.fromJoined);
    }



    @Transactional()
    @Repository.Operation()
    public async getAllByObjectTypes(principal: Principal, objectTypeRids: ObjectType.Rid[]): Promise<LinkType[]> {

        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where(usesAny(objectTypeRids))
            .where(isLive('r.rid'))
            .orderBy(SORTS.name)
            .execute();

        return rows.map(OntologyDB.LinkType.fromJoined);
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, request: API.List.Request): Promise<API.List.Response> {

        const { offset, limit, searchText, sort, match, fromObjectTypeRids, toObjectTypeRids } = request;

        let links = this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where(isLive('r.rid'));

        if (match)
            links = links.where(getMatchCondition(match));

        if (fromObjectTypeRids.length)
            links = links.where('l.from_object_type_rid', 'in', fromObjectTypeRids);

        if (toObjectTypeRids.length)
            links = links.where('l.to_object_type_rid', 'in', toObjectTypeRids);

        if (searchText) {
            const pattern = getContainsPattern(searchText);

            links = links.where(sql<boolean>`(
                r.name ilike ${pattern}
                or l.sides -> 'from' ->> 'displayName' ilike ${pattern}
                or l.sides -> 'to' ->> 'displayName' ilike ${pattern}
            )`);
        }

        const rows = await links
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy(SORTS.name)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const linkTypes = rows.map(OntologyDB.LinkType.fromJoined);

        return Pagination.Offset.toPage(linkTypes, request);
    }



    @Transactional()
    @Repository.Operation()
    public async getForeignKeys(principal: Principal, holders: ObjectType.Rid[]): Promise<LinkType.ForeignKey[]> {

        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .select(['l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where(isLive('l.rid'))
            .where(usesAny(holders))
            .execute();

        const selected = new Set(holders);

        const keys = rows.flatMap(row => LinkType.getForeignKeys({
            backing: row.backing,
            sides: {
                from: {
                    ...row.sides.from,
                    objectTypeRid: row.from_object_type_rid,
                },
                to: {
                    ...row.sides.to,
                    objectTypeRid: row.to_object_type_rid,
                },
            },
        }));

        return keys.filter(key => selected.has(key.holderRid));
    }



    // Trashed and unreadable links still reserve their names.
    @Transactional()
    @Repository.Operation()
    public async getTakenApiNames(
        principal:      Principal,
        objectTypeRids: ObjectType.Rid[],
        exceptRid:      LinkType.Rid | null,
    ): Promise<Record<ObjectType.Rid, Set<string>>> {
        const taken: Record<ObjectType.Rid, Set<string>> = {};

        for (const objectTypeRid of objectTypeRids)
            taken[objectTypeRid] = new Set();

        let query = this.trx
            .selectFrom('ontology.link_type')
            .select(['rid', 'from_object_type_rid', 'to_object_type_rid', 'sides'])
            .where((eb) => eb.or([
                eb('from_object_type_rid', 'in', objectTypeRids),
                eb('to_object_type_rid', 'in', objectTypeRids),
            ]));

        if (exceptRid)
            query = query.where('rid', '!=', exceptRid);

        for (const row of await query.execute()) {
            taken[row.from_object_type_rid]?.add(row.sides.from.apiName);
            taken[row.to_object_type_rid]?.add(row.sides.to.apiName);
        }

        return taken;
    }



    // The object types it named, to re-sync their lookup indexes. None if it's gone already: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: LinkType.Rid): Promise<ObjectType.Rid[]> {
        const row = await this.trx
            .deleteFrom('ontology.link_type')
            .where('rid', '=', rid)
            .returning(['from_object_type_rid', 'to_object_type_rid', 'backing'])
            .executeTakeFirst();

        if (!row)
            return [];

        const objectTypeRids = new Set<ObjectType.Rid>([row.from_object_type_rid, row.to_object_type_rid]);

        if (row.backing.kind === 'object')
            objectTypeRids.add(row.backing.objectTypeRid);

        return [...objectTypeRids];
    }



    private async declareLineage(
        principal:  Principal,
        rid:        LinkType.Rid,
        definition: LinkTypeDefinition,
    ): Promise<void> {

        const upstreams = new Set<Resource.Rid>([definition.sides.from.objectTypeRid, definition.sides.to.objectTypeRid]);

        if (definition.backing.kind === 'dataset')
            upstreams.add(definition.backing.datasetRid);

        if (definition.backing.kind === 'object')
            upstreams.add(definition.backing.objectTypeRid);

        const edges: Pick<Lineage.Edge, 'upstreamRid' | 'downstreamRid'>[] = [];

        for (const upstreamRid of upstreams)
            edges.push({ upstreamRid, downstreamRid: rid });

        await this.library.lineage.replace(principal, rid, Foundations.MAIN_BRANCH, edges);   // joins this transaction
    }

}



// On either end, or storing the link.
function usesAny(objectTypeRids: ObjectType.Rid[]) {
    return sql<boolean>`(
        l.from_object_type_rid = any(${objectTypeRids}::text[])
        or l.to_object_type_rid = any(${objectTypeRids}::text[])
        or l.backing ->> 'objectTypeRid' = any(${objectTypeRids}::text[])
    )`;
}



function getMatchCondition(match: API.List.Match) {

    if (match.type === 'backing')
        return sql<boolean>`l.backing ->> 'objectTypeRid' = any(${match.backingObjectTypeRids}::text[])`;

    if (match.type === 'endpoint')
        return sql<boolean>`(
            l.from_object_type_rid = any(${match.objectTypeRids}::text[])
            or l.to_object_type_rid = any(${match.objectTypeRids}::text[])
        )`;

    const { direction, fromObjectTypeRids, toObjectTypeRids } = match;

    const forward = getEndpointCondition(fromObjectTypeRids, toObjectTypeRids);
    const reverse = getEndpointCondition(toObjectTypeRids, fromObjectTypeRids);

    switch (direction) {
        case 'forward': return forward;
        case 'reverse': return reverse;
        case 'both':    return sql<boolean>`(${forward} or ${reverse})`;
    }
}



function getEndpointCondition(from?: ObjectType.Rid[], to?: ObjectType.Rid[]) {

    const conditions = [];

    if (from)
        conditions.push(sql`l.from_object_type_rid = any(${from}::text[])`);

    if (to)
        conditions.push(sql`l.to_object_type_rid = any(${to}::text[])`);

    return sql<boolean>`(${sql.join(conditions, sql` and `)})`;
}
