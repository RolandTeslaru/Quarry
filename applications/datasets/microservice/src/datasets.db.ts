import { z } from 'zod';
import { Catalog, Dataset as DatasetD, Foundations, Identity } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';
import type { CatalogDB } from '@quarry/platform-kernel/services/Catalog/catalog.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

import TransactionD = Catalog.Transaction;
import ViewD        = DatasetD.View;



export namespace DatasetsDB {

    export namespace Dataset {
        export const Row = z.object({
            rid:  DatasetD.Rid,
            type: z.literal('dataset'),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row, resource: LibraryDB.Resource.Row, lastSequence: DatasetD.Sequence) =>
            DatasetD.Schema.parse({
                ...LibraryDB.Resource.toBase(resource),
                lastSequence,
            });
    }

    export namespace View {
        export const Row = z.object({
            rid:             ViewD.Rid,
            dataset_rid:     DatasetD.Rid,
            branch:          Foundations.Branch,
            transaction_rid: TransactionD.Rid,
            sequence:        TransactionD.Sequence,
            schema:          DatasetD.TabularSchema.Schema.nullable(),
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

    export interface Tables extends LibraryDB.ReadTables, CatalogDB.ReadTables {
        'datasets.dataset': Table<typeof Dataset.Row, 'type'>;
        'datasets.view':    Table<typeof View.Row, 'set_at'>;
    }
}
