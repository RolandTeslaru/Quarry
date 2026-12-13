import { z } from 'zod';
import { Catalog, Foundations, Mediaset as MediasetD, Storage } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';
import type { CatalogDB } from '@quarry/platform-kernel/services/Catalog/catalog.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

import ItemD = MediasetD.Item;



export namespace MediasetsDB {

    export namespace Mediaset {

        export const Row = z.object({
            rid:            MediasetD.Rid,
            type:           z.literal('mediaset'),
            schema_type:    z.string(),
            primary_format: Storage.File.Format.nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: LibraryDB.Resource.Row & Pick<Row, 'schema_type' | 'primary_format'>) =>
            MediasetD.Schema.parse({
                ...LibraryDB.Resource.toBase(row),
                schemaType:    row.schema_type,
                primaryFormat: row.primary_format,
            });
    }



    export namespace Item {

        export const Row = z.object({
            rid:             ItemD.Rid,
            mediaset_rid:    MediasetD.Rid,
            transaction_rid: Catalog.Transaction.Rid,
            logical_path:    Catalog.Transaction.FileChange.LogicalPath,
            metadata:        ItemD.Metadata,
        });
        export type Row = z.infer<typeof Row>;

        export type Stored = Row & {
            branch:     Foundations.Branch;
            sequence:   Catalog.Transaction.Sequence | null;
            format:     Storage.File.Format | null;
            bytes:      number | null;
            key:        Storage.File.Key | null;
        };

        export const toDomain = (row: Stored) => ItemD.Schema.parse({
            rid:            row.rid,
            mediasetRid:    row.mediaset_rid,
            transactionRid: row.transaction_rid,
            logicalPath:    row.logical_path,
            metadata:       row.metadata,
            branch:         row.branch,
            sequence:       row.sequence,
            format:         row.format,
            bytes:          row.bytes,
        });
    }



    export interface Tables extends LibraryDB.ReadTables, CatalogDB.ReadTables {
        'mediasets.mediaset': Table<typeof Mediaset.Row, 'type'>;
        'mediasets.item':     Table<typeof Item.Row>;
    }
}
