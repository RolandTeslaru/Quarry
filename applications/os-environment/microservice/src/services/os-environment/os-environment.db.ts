import { z } from 'zod';
import { OSEnvironment } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';

/** The `os_environment` schema: the nodes, and the environs they run. */
export namespace OSEnvironmentDB {

    export namespace Node {
        export const Row = z.object({
            rid:           OSEnvironment.Node.Rid,
            name:          OSEnvironment.Node.Schema.shape.name,
            url:           OSEnvironment.Node.Schema.shape.url,
            registered_at: z.coerce.date(),
            last_seen_at:  z.coerce.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => OSEnvironment.Node.Schema.parse({
            rid:          row.rid,
            name:         row.name,
            url:          row.url,
            registeredAt: row.registered_at,
            lastSeenAt:   row.last_seen_at,
        });
    }

    export interface Tables {
        'os_environment.node': Table<typeof Node.Row, 'registered_at' | 'last_seen_at'>;
    }

    export const database = defineDatabase<Tables>({ user: 'os_environment_user', service: 'os_environment_service' });
}
