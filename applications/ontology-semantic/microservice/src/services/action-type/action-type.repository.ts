import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Foundations, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { requireAffected } from '@quarry/platform-kernel/db/errors';
import { AllowTrashed, Repository, isLive } from '@quarry/platform-kernel/db/transactional';
import { getContainsPattern } from '@quarry/platform-kernel/db/like';
import { json } from '@quarry/platform-kernel/db/table';
import { EnsureResource } from '@quarry/platform-kernel/services/Library/ensure-resource';
import { ResourceRepository } from '@quarry/platform-kernel/services/Library/resource.repository';
import { OntologyDB } from '../../ontology-semantic.db';

import ActionType = Ontology.ActionType;
import Pagination = Foundations.Pagination;
import Rows       = OntologyDB.ActionType;

const SORTS = {
    name:      sql`lower(r.name)`,
    updatedAt: sql`r.updated_at`,
};


// ontology.action_type, its library row, and the object types its effects write (ontology.action_type_object_type).
// Every read is of live action types, joined with their library rows (selectJoined); row-level security decides
// which the principal sees.
@Injectable()
export class ActionTypeRepository extends Repository<OntologyDB.Tables> {

    public constructor(public readonly resources: ResourceRepository) {       // @EnsureResource's
        super();
    }



    @Transactional()
    @Repository.Operation()
    @EnsureResource('action-type')
    public async create(principal: Principal, values: ActionType.Definition & {
        rid:         ActionType.Rid;
        name:        string;
        description: string | null;
        parentRid:   Library.Resource.Rid;
        ontologyRid: Ontology.Rid;
    }): Promise<ActionType> {

        const row = await this.trx
            .insertInto('ontology.action_type')
            .values({
                rid:             values.rid,
                ontology_rid:    values.ontologyRid,
                api_name:        values.apiName,
                ui:              json(values.ui),
                parameters:      json(Rows.toParameterRows(values.parameters)),
                effects:         json(values.effects),
            })
            .returningAll()
            .executeTakeFirstOrThrow();

        await this.insertObjectTypes(values.rid, values);

        return Rows.toDomain(row, this.resource);
    }



    @Transactional()
    @Repository.Operation()
    public async replace(principal: Principal, rid: ActionType.Rid, definition: ActionType.Definition): Promise<void> {

        const result = await this.trx
            .updateTable('ontology.action_type')
            .set({
                api_name:        definition.apiName,
                ui:              json(definition.ui),
                parameters:      json(Rows.toParameterRows(definition.parameters)),
                effects:         json(definition.effects),
            })
            .where('rid', '=', rid)
            .executeTakeFirst();

        requireAffected(result);

        await this.trx
            .deleteFrom('ontology.action_type_object_type')
            .where('action_type_rid', '=', rid)
            .execute();

        await this.insertObjectTypes(rid, definition);
    }



    @Transactional()
    @Repository.Operation()
    public async list(
        principal: Principal,
        request:   Ontology.API.ActionType.List.Request,
    ): Promise<Ontology.API.ActionType.List.Response> {

        const { query, sort, objectTypeRid, offset, limit } = request;

        let matches = this.selectJoined();

        if (query) {
            const pattern = getContainsPattern(query);

            matches = matches.where(eb => eb.or([
                eb('r.name', 'ilike', pattern),
                eb(eb.ref('a.api_name').$castTo<string>(), 'ilike', pattern),
            ]));
        }

        if (objectTypeRid)
            matches = matches.where('a.rid', 'in', eb => eb
                .selectFrom('ontology.action_type_object_type as w')
                .select('w.action_type_rid')
                .where('w.object_type_rid', '=', objectTypeRid),
            );

        const rows = await matches
            .orderBy(SORTS[sort.by], sort.direction)
            .orderBy('r.rid')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        const { items, nextOffset } = Pagination.Offset.toPage(rows, request);

        return {
            actionTypes: items.map(Rows.fromJoined),
            nextOffset,
        };
    }



    @Transactional()
    @Repository.Operation()
    public async listForObjectType(principal: Principal, objectTypeRid: Ontology.ObjectType.Rid): Promise<ActionType[]> {

        const rows = await this.selectJoined()
            .innerJoin('ontology.action_type_object_type as w', 'w.action_type_rid', 'a.rid')
            .where('w.object_type_rid', '=', objectTypeRid)
            .orderBy(eb => eb.fn('lower', ['r.name']))
            .execute();

        return rows.map(Rows.fromJoined);
    }



    // Null if the principal can't read it; a trashed one is @Repository.Operation's 404.
    @Transactional()
    @Repository.Operation()
    public async get(principal: Principal, rid: ActionType.Rid): Promise<ActionType | null> {

        const row = await this.selectJoined()
            .where('a.rid', '=', rid)
            .executeTakeFirst();

        return row ? Rows.fromJoined(row) : null;
    }



    // Its object types' rows cascade. Gone already is fine: a purge may run twice.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async delete(principal: Principal.Service, @AllowTrashed() rid: ActionType.Rid): Promise<void> {

        await this.trx
            .deleteFrom('ontology.action_type')
            .where('rid', '=', rid)
            .execute();
    }



    private async insertObjectTypes(rid: ActionType.Rid, definition: ActionType.Definition): Promise<void> {

        const values = ActionType.getObjectTypeRids(definition).map((objectTypeRid) => ({
            action_type_rid: rid,
            object_type_rid: objectTypeRid,
        }));

        await this.trx
            .insertInto('ontology.action_type_object_type')
            .values(values)
            .execute();
    }



    private selectJoined() {
        return this.trx
            .selectFrom('ontology.action_type as a')
            .innerJoin('library.resource as r', 'r.rid', 'a.rid')
            .selectAll('r')
            .select([
                'a.ontology_rid',
                'a.api_name',
                'a.ui',
                'a.parameters',
                'a.effects',
            ])
            .where(isLive('r.rid'));
    }
}
