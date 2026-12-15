import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { OntologyStorageDB } from '../../ontology-storage.db';

import Edit       = Ontology.Edit;
import ObjectType = Ontology.ObjectType;


@Injectable()
export class EditQueueRepository extends Repository<OntologyStorageDB.Tables> {

    // Take counters in RID order so overlapping actions lock their types in the same order.
    @Transactional()
    @Repository.Operation()
    public async append(principal: Principal, edits: Edit.Draft[]): Promise<Edit[]> {

        const appended: Edit[] = [];

        for (const objectTypeRid of getObjectTypeRids(edits)) {
            const sequence = await this.takeSequence(objectTypeRid);
            const own      = edits.filter((edit) => edit.objectTypeRid === objectTypeRid);

            const values = own.map((edit) => ({
                rid:             edit.rid,
                sequence,
                action_type_rid: edit.actionTypeRid,
                object_type_rid: edit.objectTypeRid,
                primary_key:     edit.primaryKey,
                kind:            edit.kind,
                properties:      json(edit.properties),
                created_by:      edit.createdBy,
            }));

            const rows = await this.trx
                .insertInto('ontology_storage.edit_queue')
                .values(values)
                .returningAll()
                .execute();

            appended.push(...rows.map(OntologyStorageDB.Edit.toDomain));
        }

        return appended;
    }



    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, objectTypeRid: ObjectType.Rid, after?: Edit.Sequence): Promise<Edit[]> {

        let query = this.trx
            .selectFrom('ontology_storage.edit_queue')
            .selectAll()
            .where('object_type_rid', '=', objectTypeRid);

        if (after)
            query = query.where('sequence', '>', after);

        const rows = await query
            .orderBy('sequence')
            .orderBy('primary_key')
            .execute();

        return rows.map(OntologyStorageDB.Edit.toDomain);
    }



    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listQueuedObjectTypes(principal: Principal.Service): Promise<ObjectType.Rid[]> {

        const rows = await this.trx
            .selectFrom('ontology_storage.edit_queue')
            .select('object_type_rid')
            .distinct()
            .execute();

        return rows.map(row => row.object_type_rid);
    }



    @Transactional()
    @Repository.Operation()
    public async drain(principal: Principal, objectTypeRid: ObjectType.Rid, upTo: Edit.Sequence): Promise<void> {

        await this.trx
            .deleteFrom('ontology_storage.edit_queue')
            .where('object_type_rid', '=', objectTypeRid)
            .where('sequence', '<=', upTo)
            .execute();
    }



    // The counter stays locked until commit and rolls back with the action.
    private async takeSequence(objectTypeRid: ObjectType.Rid): Promise<Edit.Sequence> {

        const taken = await sql<{ last_sequence: number }>`
            insert into ontology_storage.edit_counter as counter (object_type_rid, last_sequence)
            values (${objectTypeRid}, 1)
            on conflict (object_type_rid) do update set last_sequence = counter.last_sequence + 1
            returning last_sequence`.execute(this.trx);

        return Edit.Sequence.parse(taken.rows[0].last_sequence);
    }
}



function getObjectTypeRids(edits: Edit.Draft[]): ObjectType.Rid[] {

    const rids = new Set<ObjectType.Rid>();

    for (const edit of edits)
        rids.add(edit.objectTypeRid);

    return [...rids].sort();
}
