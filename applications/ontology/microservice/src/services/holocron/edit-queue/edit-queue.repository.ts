import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { HolocronDB } from '../holocron.db';

import Edit = Ontology.Edit;
import ObjectType = Ontology.ObjectType;


// holocron.edit_queue: every edit, each object type's in the order their actions ran. Appended to, never changed.
// Row-level security decides which edits a user reads: those of the object types they may read.
@Injectable()
export class EditQueueRepository extends Repository<HolocronDB.Tables> {

    // One action's edits, all or none. Each object type's take the type's next place in its queue, the types in
    // RID order, so two actions on the same types can't wait on each other.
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
                .insertInto('holocron.edit_queue')
                .values(values)
                .returningAll()
                .execute();

            appended.push(...rows.map(HolocronDB.Edit.toDomain));
        }

        return appended;
    }



    // An object type's edits, oldest first: all of them, or only those after a place in its queue.
    @Transactional()
    @Repository.Operation()
    public async list(principal: Principal, objectTypeRid: ObjectType.Rid, after?: Edit.Sequence): Promise<Edit[]> {

        let query = this.trx
            .selectFrom('holocron.edit_queue')
            .selectAll()
            .where('object_type_rid', '=', objectTypeRid);

        if (after)
            query = query.where('sequence', '>', after);

        const rows = await query
            .orderBy('sequence')
            .orderBy('primary_key')
            .execute();

        return rows.map(HolocronDB.Edit.toDomain);
    }



    // The object types with edits still queued: those an indexation would drain.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async listQueuedObjectTypes(principal: Principal.Service): Promise<ObjectType.Rid[]> {

        const rows = await this.trx
            .selectFrom('holocron.edit_queue')
            .select('object_type_rid')
            .distinct()
            .execute();

        return rows.map(row => row.object_type_rid);
    }



    // Deletes an object type's edits up to a place in its queue: a pipeline run took them into its edits dataset.
    @Transactional()
    @Repository.Operation()
    public async drain(principal: Principal, objectTypeRid: ObjectType.Rid, upTo: Edit.Sequence): Promise<void> {

        await this.trx
            .deleteFrom('holocron.edit_queue')
            .where('object_type_rid', '=', objectTypeRid)
            .where('sequence', '<=', upTo)
            .execute();
    }



    // The object type's next place in its queue. Its counter's row stays locked until this transaction ends: the
    // type's next append waits for this one to commit, so its edits commit in order, and a rollback gives the
    // number back.
    private async takeSequence(objectTypeRid: ObjectType.Rid): Promise<Edit.Sequence> {

        const taken = await sql<{ last_sequence: number }>`
            insert into holocron.edit_counter as counter (object_type_rid, last_sequence)
            values (${objectTypeRid}, 1)
            on conflict (object_type_rid) do update set last_sequence = counter.last_sequence + 1
            returning last_sequence`.execute(this.trx);

        return Edit.Sequence.parse(taken.rows[0].last_sequence);
    }
}



// The object types the edits are of, each once, in RID order.
function getObjectTypeRids(edits: Edit.Draft[]): ObjectType.Rid[] {

    const rids = new Set<ObjectType.Rid>();

    for (const edit of edits)
        rids.add(edit.objectTypeRid);

    return [...rids].sort();
}
