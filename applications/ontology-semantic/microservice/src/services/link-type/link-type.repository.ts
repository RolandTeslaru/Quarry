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

import Lineage    = Library.Lineage;
import LinkType   = Ontology.LinkType;
import ObjectType = Ontology.ObjectType;
import Pagination = Foundations.Pagination;
import Resource   = Library.Resource;

/** What a link type's definition is: what creating sets and replacing changes. */
export type LinkTypeDefinition = Ontology.API.LinkType.Replace.Request;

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



    // With its lineage, in one transaction.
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



    // Replaces its sides and backing, and redeclares its lineage, in one transaction.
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



    // Null if the principal can't read it. A trashed one — or one in something trashed — is @Repository.Operation's 404.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: LinkType.Rid): Promise<LinkType | null> {
        const row = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where('l.rid', '=', rid)
            .executeTakeFirst();

        if (!row)
            return null;

        return OntologyDB.LinkType.fromJoined(row);
    }



    // Every live one the principal can read (RLS), by name.
    @Transactional()
    @Repository.Operation()
    public async getAll(principal: Principal): Promise<LinkType[]> {
        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where(isLive('r.rid'))
            .orderBy(eb => eb.fn('lower', ['r.name']))
            .execute();

        const linkTypes: LinkType[] = [];

        for (const row of rows)
            linkTypes.push(OntologyDB.LinkType.fromJoined(row));

        return linkTypes;
    }



    @Transactional()
    @Repository.Operation()
    public async list(
        principal: Principal,
        request:   Ontology.API.LinkType.List.Request,
    ): Promise<Ontology.API.LinkType.List.Response> {

        const { query, sort, objectTypeRids, fromObjectTypeRids, toObjectTypeRids, offset, limit } = request;

        let matches = this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where(isLive('r.rid'));

        if (query) {
            const pattern = getContainsPattern(query);

            matches = matches.where(eb => eb.or([
                eb('r.name', 'ilike', pattern),
                sql<boolean>`l.sides -> 'from' ->> 'displayName' ilike ${pattern}`,
                sql<boolean>`l.sides -> 'to' ->> 'displayName' ilike ${pattern}`,
            ]));
        }

        if (objectTypeRids.length > 0)
            matches = matches.where(eb => eb.or([
                eb('l.from_object_type_rid', 'in', objectTypeRids),
                eb('l.to_object_type_rid', 'in', objectTypeRids),
                sql<boolean>`l.backing ->> 'objectTypeRid' = any(${objectTypeRids}::text[])`,
            ]));

        if (fromObjectTypeRids.length > 0)
            matches = matches.where('l.from_object_type_rid', 'in', fromObjectTypeRids);

        if (toObjectTypeRids.length > 0)
            matches = matches.where('l.to_object_type_rid', 'in', toObjectTypeRids);

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy(SORTS.name)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            linkTypes: items.map(OntologyDB.LinkType.fromJoined),
            nextOffset,
        };
    }



    // The live link types the principal can read with this object type on either side, by name.
    @Transactional()
    @Repository.Operation()
    public async listForObjectType(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<LinkType[]> {
        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where((eb) => eb.or([
                eb('l.from_object_type_rid', '=', objectTypeRid),
                eb('l.to_object_type_rid', '=', objectTypeRid),
            ]))
            .where(isLive('r.rid'))
            .orderBy(eb => eb.fn('lower', ['r.name']))
            .execute();

        const linkTypes: LinkType[] = [];

        for (const row of rows)
            linkTypes.push(OntologyDB.LinkType.fromJoined(row));

        return linkTypes;
    }



    @Transactional()
    @Repository.Operation()
    public async listUsing(principal: Principal, objectTypeRid: ObjectType.Rid): Promise<LinkType[]> {
        return this.listUsingMany(principal, [objectTypeRid]);
    }



    @Transactional()
    @Repository.Operation()
    public async listUsingMany(principal: Principal, objectTypeRids: ObjectType.Rid[]): Promise<LinkType[]> {

        const rows = await this.trx
            .selectFrom('ontology.link_type as l')
            .innerJoin('library.resource as r', 'r.rid', 'l.rid')
            .selectAll('r')
            .select(['l.ontology_rid', 'l.from_object_type_rid', 'l.to_object_type_rid', 'l.sides', 'l.backing'])
            .where((eb) => eb.or([
                eb('l.from_object_type_rid', 'in', objectTypeRids),
                eb('l.to_object_type_rid', 'in', objectTypeRids),
                sql<boolean>`l.backing ->> 'objectTypeRid' = any(${objectTypeRids}::text[])`,
            ]))
            .where(isLive('r.rid'))
            .execute();

        return rows.map(OntologyDB.LinkType.fromJoined);
    }



    // The side API names other link types already give these object types, by object type — trashed ones too,
    // as a restore would bring them back. Read it as the service (Principal.SELF): a name is taken whoever can see the
    // link.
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



    // Each object type → the link type, and its join dataset or intermediary object type → the link type. Declared by
    // the link type.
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
