import { z } from 'zod';
import { Catalog, Dataset as DatasetD, Foundations, Identity, Storage } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';
import type { IdentityDB } from '@quarry/platform-kernel/services/Identity/identity.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

import TransactionD = Catalog.Transaction;
import ViewD        = Catalog.View;

/** The `catalog` schema: datasets as versioned file sets. */
export namespace CatalogDB {

    export namespace Dataset {
        export const Row = z.object({
            rid:  DatasetD.Rid,
            type: z.literal('dataset'),
        });
        export type Row = z.infer<typeof Row>;

        /** The library fields + the catalog's own. */
        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row, lastSequence: DatasetD.Sequence) =>
            DatasetD.Schema.parse({
                ...LibraryDB.Resource.toBase(resource),
                lastSequence,
            });
    }

    export namespace Branch {
        export const Row = z.object({
            dataset_rid:   DatasetD.Rid,
            name:          Foundations.Branch,
            last_sequence: DatasetD.Sequence,
            created_at:    z.date(),
        });
        export type Row = z.infer<typeof Row>;
    }

    export namespace Transaction {
        export const Row = z.object({
            rid:         TransactionD.Rid,
            dataset_rid: DatasetD.Rid,
            branch:      Foundations.Branch,
            type:        TransactionD.Type,
            status:      TransactionD.Status,
            sequence:    DatasetD.Sequence.nullable(),
            provenance:  TransactionD.Provenance.Schema,
            incremental: z.union([TransactionD.Incremental.Snapshot, TransactionD.Incremental.Append]).nullable(),
            started_by:  Identity.User.Rid.nullable(),
            started_at:  z.date(),
            expires_at:  z.date().nullable(),
            finished_at: z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => TransactionD.Schema.parse({
            rid:         row.rid,
            datasetRid:  row.dataset_rid,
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
    }

    export namespace View {
        export const Row = z.object({
            rid:             ViewD.Rid,
            dataset_rid:     DatasetD.Rid,
            branch:          Foundations.Branch,
            transaction_rid: TransactionD.Rid,
            sequence:        TransactionD.Sequence,
            schema:          Catalog.TabularSchema.Schema.nullable(),
            origin:          ViewD.Origin,
            set_by:          Identity.User.Rid.nullable(),
            set_at:          z.date(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => ViewD.Schema.parse({
            rid:            row.rid,
            datasetRid:     row.dataset_rid,
            branch:         row.branch,
            transactionRid: row.transaction_rid,
            sequence:       row.sequence,
            schema:         row.schema,
            origin:         row.origin,
            setBy:          row.set_by,
            setAt:          row.set_at,
        });
    }

    export namespace TransactionChange {
        export const Row = z.object({
            transaction_rid: TransactionD.Rid,
            logical_path:    z.string(),
            op:              TransactionD.FileChange.Op,
            format:          Storage.File.Format.nullable(),
            key:             Storage.File.Key.nullable(),
            bytes:           z.number().int().nullable(),
            row_count:       z.number().int().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const fromDomain = (transactionRid: TransactionD.Rid, change: TransactionD.FileChange): Row =>
            change.op === 'remove'
                ? { transaction_rid: transactionRid, logical_path: change.logicalPath, op: 'remove', format: null, key: null, bytes: null, row_count: null }
                : { transaction_rid: transactionRid, logical_path: change.logicalPath, op: 'add', format: change.format, key: change.key, bytes: change.bytes, row_count: change.rowCount };

        /** An 'add' row as the stored file it points at. */
        export const toFile = (row: Row): Storage.File => Storage.File.Schema.parse({
            format:   row.format,
            key:      row.key,
            bytes:    row.bytes,
            rowCount: row.row_count,
        });
    }

    export interface Tables {
        'catalog.dataset':          Table<typeof Dataset.Row, 'type'>;
        'catalog.branch':           Table<typeof Branch.Row, 'last_sequence' | 'created_at'>;
        'catalog.transaction':      Table<typeof Transaction.Row, 'status' | 'sequence' | 'started_at' | 'expires_at' | 'finished_at'>;
        'catalog.view':             Table<typeof View.Row, 'set_at'>;
        'catalog.transaction_change': Table<typeof TransactionChange.Row>;
    }

    export const database = defineDatabase<Tables & LibraryDB.ReadTables & IdentityDB.ReadTables>({ user: 'catalog_user', service: 'catalog_service' });
}
