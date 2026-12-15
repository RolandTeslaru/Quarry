import { z } from 'zod';
import { Catalog, Foundations, Identity, Library, Storage } from '@quarry/shared/domain';
import type { ReadOnly, Table } from '../../db/table';

import TransactionD = Catalog.Transaction;



export namespace CatalogDB {

    export namespace Head {
        export const Row = z.object({
            target_rid:    Library.Resource.Rid,
            branch:        Foundations.Branch,
            last_sequence: TransactionD.Sequence,
            created_at:    z.date(),
        });
        export type Row = z.infer<typeof Row>;
    }

    export namespace Transaction {
        export const Row = z.object({
            rid:         TransactionD.Rid,
            target_rid:  Library.Resource.Rid,
            branch:      Foundations.Branch,
            type:        TransactionD.Type,
            status:      TransactionD.Status,
            sequence:    TransactionD.Sequence.nullable(),
            provenance:  TransactionD.Provenance.Schema,
            incremental: TransactionD.Incremental.nullable(),
            started_by:  Identity.User.Rid.nullable(),
            started_at:  z.date(),
            expires_at:  z.date().nullable(),
            finished_at: z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        const fields = (row: Row) => ({
            rid:         row.rid,
            targetRid:   row.target_rid,
            branch:      row.branch,
            type:        row.type,
            status:      row.status,
            sequence:    row.sequence,
            provenance:  row.provenance,
            incremental: row.incremental,
            startedBy:   row.started_by,
            startedAt:   row.started_at,
            expiresAt:   row.expires_at,
            finishedAt:  row.finished_at,
        });

        export const toDomain    = (row: Row) => TransactionD.Schema.parse(fields(row));
        export const toCommitted = (row: Row) => TransactionD.Committed.parse(fields(row));
    }

    export namespace TransactionChange {
        export const Row = z.object({
            transaction_rid: TransactionD.Rid,
            logical_path:    z.string(),
            op:              TransactionD.FileChange.Op,
            format:          Storage.File.Format.nullable(),
            key:             Storage.File.Key.nullable(),
            bytes:           z.number().int().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toFile = (row: Row): Storage.File => Storage.File.Schema.parse({
            format: row.format,
            key:    row.key,
            bytes:  row.bytes,
        });
    }

    export interface Tables {
        'catalog.head':               Table<typeof Head.Row, 'last_sequence' | 'created_at'>;
        'catalog.transaction':        Table<typeof Transaction.Row, 'status' | 'sequence' | 'started_at' | 'expires_at' | 'finished_at'>;
        'catalog.transaction_change': Table<typeof TransactionChange.Row>;
    }

    export type ReadTables = {
        [K in keyof Tables]: ReadOnly<Tables[K]>
    };
}
