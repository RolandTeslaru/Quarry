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

    // Only stable environs are built: a row is one, with no kind column yet.
    export namespace Environ {
        export const Row = z.object({
            rid:            OSEnvironment.Environ.Rid,
            owner:          OSEnvironment.Environ.Owner,
            key:            OSEnvironment.Environ.Stable.Key,
            image:          OSEnvironment.Image.Schema,
            spec_hash:      z.string(),
            compute:        OSEnvironment.Environ.Compute,
            idle_minutes:   z.number().int(),
            node_rid:       OSEnvironment.Node.Rid,
            state:          OSEnvironment.Environ.Stable.State,
            failure:        z.object({ message: z.string() }).nullable(),
            created_at:     z.coerce.date(),
            last_active_at: z.coerce.date(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => OSEnvironment.Environ.Stable.Schema.parse({
            kind:         'stable',
            rid:          row.rid,
            owner:        row.owner,
            key:          row.key,
            image:        row.image,
            specHash:     row.spec_hash,
            compute:      row.compute,
            idleMinutes:  row.idle_minutes,
            nodeRid:      row.node_rid,
            state:        row.state,
            failure:      row.failure,
            createdAt:    row.created_at,
            lastActiveAt: row.last_active_at,
        });
    }

    export interface Tables {
        'os_environment.node':    Table<typeof Node.Row, 'registered_at' | 'last_seen_at'>;
        'os_environment.environ': Table<typeof Environ.Row, 'state' | 'failure' | 'created_at' | 'last_active_at'>;
    }

    export const database = defineDatabase<Tables>({ user: 'os_environment_user', service: 'os_environment_service' });
}
