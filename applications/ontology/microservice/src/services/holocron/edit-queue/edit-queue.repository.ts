import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { json } from '@quarry/platform-kernel/db/table';
import { HolocronDB } from '../holocron.db';

import Edit = Ontology.Edit;


// holocron.edit_queue: every edit, in the order their actions ran. Appended to, never changed. Row-level security
// decides which edits a user reads: those of the object types they may read.
@Injectable()
export class EditQueueRepository extends Repository(HolocronDB.database) {

    // One action's edits, all or none. They take the queue's next place together.
    @Transactional()
    public async append(principal: Principal, edits: Omit<Edit, 'sequence' | 'createdAt'>[]): Promise<Edit[]> {

        const sequence = await this.getNextSequence();

        const values = edits.map((edit) => ({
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

        return rows.map(HolocronDB.Edit.toDomain);
    }



    // An object type's edits, oldest first: all of them, or only those after a place in the queue.
    @Transactional()
    public async list(principal: Principal, objectTypeRid: Ontology.ObjectType.Rid, after?: Edit.Sequence): Promise<Edit[]> {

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



    private async getNextSequence(): Promise<Edit.Sequence> {

        const next = await sql<{ sequence: number }>`select nextval('holocron.edit_sequence') as sequence`.execute(this.trx);

        return Edit.Sequence.parse(next.rows[0].sequence);
    }
}
