import { z } from 'zod';
import { Constellation } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

export namespace ConstellationDB {

    export const Row = Constellation.Schema.pick({
        rid:  true,
        type: true,
    });
    export type Row = z.infer<typeof Row>;

    export const toDomain = (resource: LibraryDB.Resource.Row): Constellation =>
        Constellation.Schema.parse(LibraryDB.Resource.toBase(resource));

    export interface Tables {
        'constellation.constellation': Table<typeof Row, 'type'>;
    }

    export const database = defineDatabase<Tables & LibraryDB.ReadTables>({
        user:    'constellation_user',
        service: 'constellation_service',
    });
}
