import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { type Dataset, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { json } from '@quarry/platform-kernel/db/table';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { OntologyDB } from '../../ontology-semantic.db';

import API        = Ontology.API.ObjectType;
import Pagination = Foundations.Pagination;

/** What an object type's definition is: what creating sets and replacing changes. */
export type ObjectTypeDefinition = Ontology.API.ObjectType.Replace.Request;

const OBJECT_TYPE_COLUMNS = [
    'o.ontology_rid',
    'o.api_name',
    'o.plural_display_name',
    'o.ui',
    'o.backing_dataset_rid',
    'o.primary_key',
    'o.title_property',
    'o.initialization',
    'o.initialization_error',
] as const;

// Its pipeline only has a say once it's initialized.
const STATUS = sql<Ontology.ObjectType.Status>`
    CASE
        WHEN o.initialization = 'pending' THEN 'initializing'
        WHEN o.initialization = 'failed'  THEN 'setup-failed'
        WHEN p.status = 'indexing'        THEN 'indexing'
        WHEN p.status = 'indexed'         THEN 'indexed'
        WHEN p.status = 'failed'          THEN 'indexing-failed'
        ELSE 'not-indexed'
    END
`;

const SORTS = {
    name:      sql`lower(r.name)`,
    apiName:   sql`lower(o.api_name)`,
    updatedAt: sql`r.updated_at`,
    status:    sql`array_position(${Ontology.ObjectType.Status.options}::text[], ${STATUS})`,
};


@Injectable()
export class ObjectTypeRepository extends Repository<OntologyDB.Tables> {

    public constructor(
        public readonly resources: ResourceRepository,  // @EnsureResource's
        private readonly library:  LibraryService,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('object-type')
    public async create(principal: Principal, values: ObjectTypeDefinition & {
        rid:         Ontology.ObjectType.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
        ontologyRid: Ontology.Rid;
    }): Promise<Ontology.ObjectType> {

        const row = await this.trx
            .insertInto('ontology.object_type')
            .values({
                rid:                 values.rid,
                ontology_rid:        values.ontologyRid,
                api_name:            values.apiName,
                plural_display_name: values.pluralDisplayName,
                ui:                  json(values.ui),
                backing_dataset_rid: values.backingDatasetRid,
                primary_key:         values.primaryKey,
                title_property:      values.titleProperty,
                properties:          json(OntologyDB.ObjectType.toPropertyRows(values.properties)),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        await this.library.lineage.replace(principal, values.rid, Foundations.MAIN_BRANCH, [{
            upstreamRid:   values.backingDatasetRid,
            downstreamRid: values.rid,
        }]);

        return OntologyDB.ObjectType.toDomain(row, this.resource);
    }



    @Transactional()
    @Repository.Operation()
    public async replace(
        principal:  Principal,
        rid:        Ontology.ObjectType.Rid,
        definition: ObjectTypeDefinition,
    ): Promise<Ontology.ObjectType> {

        requireAffected(await this.trx
            .updateTable('ontology.object_type')
            .set({
                api_name:            definition.apiName,
                plural_display_name: definition.pluralDisplayName,
                ui:                  json(definition.ui),
                backing_dataset_rid: definition.backingDatasetRid,
                primary_key:         definition.primaryKey,
                title_property:      definition.titleProperty,
                properties:          json(OntologyDB.ObjectType.toPropertyRows(definition.properties)),
            })
            .where('rid', '=', rid)
            .executeTakeFirst());

        await this.library.lineage.replace(principal, rid, Foundations.MAIN_BRANCH, [{
            upstreamRid:   definition.backingDatasetRid,
            downstreamRid: rid,
        }]);

        const objectTypes = await this.getMany(principal, [rid]);

        return objectTypes[rid];
    }



    @Transactional()
    @Repository.Operation({ accepts: ['user'] })
    public async retryInitialization(principal: Principal.User, rid: Ontology.ObjectType.Rid): Promise<boolean> {

        const row = await this.trx
            .updateTable('ontology.object_type')
            .set({
                initialization:       'pending',
                initialization_error: null,
            })
            .where('rid', '=', rid)
            .where('initialization', '=', 'failed')
            .returning('rid')
            .executeTakeFirst();

        return row !== undefined;
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async finishInitialization(
        principal: Principal.Service,
        rid:       Ontology.ObjectType.Rid,
        error:     string | null,
    ): Promise<void> {

        const initialization = error === null ? 'initialized' : 'failed';

        await this.trx
            .updateTable('ontology.object_type')
            .set({
                initialization,
                initialization_error: error,
            })
            .where('rid', '=', rid)
            .where('initialization', '=', 'pending')
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async getAllInitializedByDataset(
        principal:  Principal,
        datasetRid: Dataset.Rid,
    ): Promise<Ontology.ObjectType[]> {

        const rows = await this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([...OBJECT_TYPE_COLUMNS, 'o.properties'])
            .where('o.backing_dataset_rid', '=', datasetRid)
            .where('o.initialization', '=', 'initialized')
            .where(isLive('r.rid'))
            .execute();

        return rows.map(OntologyDB.ObjectType.fromJoined);
    }



    @Transactional()
    @Repository.Operation()
    public async getAll(principal: Principal): Promise<Ontology.ObjectType[]> {
        const rows = await this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([...OBJECT_TYPE_COLUMNS, 'o.properties'])
            .where(isLive('r.rid'))
            .orderBy(eb => eb.fn('lower', ['r.name']))
            .execute();

        return rows.map(OntologyDB.ObjectType.fromJoined);
    }



    @Transactional()
    @Repository.Operation()
    public async list(
        principal: Principal,
        request:   API.List.Request,
    ): Promise<API.List.Response> {

        const { offset, limit, searchText, sort, rids, backingDatasetRid, includeStatus, statuses } = request;

        let matches = this.selectMetas(searchText);

        if (rids)
            matches = matches.where(sql<boolean>`o.rid = any(${rids}::text[])`);

        if (backingDatasetRid)
            matches = matches.where('o.backing_dataset_rid', '=', backingDatasetRid);

        const filtered   = statuses.length > 0;
        const withStatus = includeStatus || filtered || sort.by === 'status';

        const rows = await matches
            .$if(withStatus, query => query
                .leftJoin('holocron.pipeline as p', 'p.object_type_rid', 'o.rid')
                .select(STATUS.as('status')))
            .$if(filtered, query => query.where(STATUS, 'in', statuses))
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy(SORTS.name)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        const page: API.List.Response = {
            items: items.map(OntologyDB.ObjectType.fromMetaJoined),
            nextOffset,
        };

        if (!includeStatus)
            return page;

        const statusByRid: Record<Ontology.ObjectType.Rid, Ontology.ObjectType.Status> = {};

        for (const { rid, status } of items)
            statusByRid[rid as Ontology.ObjectType.Rid] = status!;

        return {
            ...page,
            statuses: statusByRid,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async getNeighbors(
        principal: Principal,
        request:   API.GetNeighbors.Request,
    ): Promise<API.GetNeighbors.Response> {

        const { fromObjectTypeRids, direction, searchText } = request;

        const links = this.trx
            .selectFrom('ontology.link_type as l')
            .where(isLive('l.rid'));

        const outgoing = links
            .select('l.to_object_type_rid as rid')
            .where('l.from_object_type_rid', 'in', fromObjectTypeRids);

        const incoming = links
            .select('l.from_object_type_rid as rid')
            .where('l.to_object_type_rid', 'in', fromObjectTypeRids);

        let neighbors = outgoing;

        if (direction === 'reverse')
            neighbors = incoming;
        else if (direction === 'both')
            neighbors = outgoing.unionAll(incoming);

        // A type can be reached through several links, including both sides of a self-link.
        const rows = await this.selectMetas(searchText)
            .where('o.rid', 'in', neighbors)
            .orderBy(SORTS.name)
            .orderBy('r.rid')
            .execute();

        return {
            objectTypes: rows.map(OntologyDB.ObjectType.fromMetaJoined),
        };
    }



    @Transactional()
    @Repository.Operation()
    public async getMetas(
        principal:      Principal,
        objectTypeRids: Iterable<Ontology.ObjectType.Rid>,
    ): Promise<Ontology.ObjectType.Meta[]> {

        const rids = Array.from(objectTypeRids);

        if (rids.length === 0)
            return [];

        const rows = await this.selectMetas()
            .where('o.rid', 'in', rids)
            .execute();

        return rows.map(OntologyDB.ObjectType.fromMetaJoined);
    }



    private selectMetas(searchText = '') {

        let matches = this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select(OBJECT_TYPE_COLUMNS)
            .select(eb => eb.fn<number>('jsonb_array_length', ['o.properties']).as('property_count'))
            .where(isLive('r.rid'));

        if (searchText) {
            const pattern = getContainsPattern(searchText);

            matches = matches.where(eb => eb.or([
                eb('r.name', 'ilike', pattern),
                // A pattern isn't an API name: the column read as plain text, the SQL unchanged.
                eb(eb.ref('o.api_name').$castTo<string>(), 'ilike', pattern),
            ]));
        }

        return matches;
    }



    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: Ontology.ObjectType.Rid): Promise<Ontology.ObjectType | null> {
        const objectTypes = await this.getMany(principal, [rid]);

        return objectTypes[rid] ?? null;
    }



    @Transactional()
    @Repository.Operation()
    public async getMany(
        principal: Principal,
        rids:      Ontology.ObjectType.Rid[],
    ): Promise<Record<Ontology.ObjectType.Rid, Ontology.ObjectType>> {

        const objectTypes: Record<Ontology.ObjectType.Rid, Ontology.ObjectType> = {};

        if (rids.length === 0)
            return objectTypes;

        const rows = await this.trx
            .selectFrom('ontology.object_type as o')
            .innerJoin('library.resource as r', 'r.rid', 'o.rid')
            .selectAll('r')
            .select([...OBJECT_TYPE_COLUMNS, 'o.properties'])
            .where('o.rid', 'in', rids)
            .where(isLive('r.rid'))
            .execute();

        for (const row of rows) {
            const objectType = OntologyDB.ObjectType.fromJoined(row);

            objectTypes[objectType.rid] = objectType;
        }

        return objectTypes;
    }
}
