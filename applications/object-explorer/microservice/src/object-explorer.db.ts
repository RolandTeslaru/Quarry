import { z } from 'zod';
import { ObjectExplorer } from '@quarry/shared/domain';
import type { Table } from '@quarry/platform-kernel/db/table';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

export namespace ObjectExplorerDB {

    export const Row = ObjectExplorer.Exploration.Schema.pick({
        rid:  true,
        type: true,
    });
    export type Row = z.infer<typeof Row>;

    export const toDomain = (resource: LibraryDB.Resource.Row): ObjectExplorer.Exploration =>
        ObjectExplorer.Exploration.Schema.parse(LibraryDB.Resource.toBase(resource));

    export interface Tables extends LibraryDB.ReadTables {
        'object_explorer.exploration': Table<typeof Row, 'type'>;
    }
}
