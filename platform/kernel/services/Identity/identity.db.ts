import { z } from 'zod';
import { Gatekeeper, Identity } from '@quarry/shared/domain';
import type { ReadOnly, Table } from '@quarry/platform-kernel/db/table';

export namespace IdentityDB {

    export namespace User {
        export const Row = z.object({
            rid:            Identity.User.Rid,
            email:          z.string(),
            display_name:   z.string(),
            workspace_role: Identity.User.WorkspaceRole,
            internal:       z.boolean(),
            created_at:     z.date(),
            deactivated_at: z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => Identity.User.Schema.parse({
            rid:           row.rid,
            email:         row.email,
            displayName:   row.display_name,
            workspaceRole: row.workspace_role,
            internal:      row.internal,
            createdAt:     row.created_at,
            deactivatedAt: row.deactivated_at,
        });
    }

    export namespace Group {
        export const Row = z.object({
            rid:         Identity.Group.Rid,
            name:        z.string(),
            description: z.string().nullable(),
            created_at:  z.date(),
        });
        export type Row = z.infer<typeof Row>;

        export const toDomain = (row: Row) => Identity.Group.Schema.parse({
            rid:         row.rid,
            name:        row.name,
            description: row.description,
            createdAt:   row.created_at,
        });
    }

    // Membership index — rows, no domain entity of its own.
    export namespace GroupMember {
        export const Row = z.object({
            group_rid: Identity.Group.Rid,
            user_rid: Identity.User.Rid,
            added_at: z.date(),
        });
        export type Row = z.infer<typeof Row>;
    }



    export namespace AccessToken {

        export const Row = z.object({
            rid:          Identity.AccessToken.Rid,
            user_rid:     Identity.User.Rid,
            name:         z.string(),
            prefix:       z.string(),
            hash:         z.instanceof(Buffer),
            scope:        Gatekeeper.Scope.Schema,
            created_at:   z.date(),
            expires_at:   z.date().nullable(),
            last_used_at: z.date().nullable(),
            revoked_at:   z.date().nullable(),
        });
        export type Row = z.infer<typeof Row>;

        export type Meta = Omit<Row, 'hash'>;

        export const toDomain = (row: Meta) => Identity.AccessToken.Schema.parse({
            rid:        row.rid,
            userRid:    row.user_rid,
            name:       row.name,
            prefix:     row.prefix,
            scope:      row.scope,
            createdAt:  row.created_at,
            expiresAt:  row.expires_at,
            lastUsedAt: row.last_used_at,
            revokedAt:  row.revoked_at,
        });
    }



    interface SharedTables {
        'identity.user':         Table<typeof User.Row, 'created_at' | 'workspace_role' | 'internal' | 'deactivated_at'>;
        'identity.group':        Table<typeof Group.Row, 'created_at'>;
        'identity.group_member': Table<typeof GroupMember.Row, 'added_at'>;
    }

    export type ReadTables = { [K in keyof SharedTables]: ReadOnly<SharedTables[K]> };

    export interface Tables extends SharedTables {
        'identity.access_token': Table<
            typeof AccessToken.Row,
            'created_at' | 'expires_at' | 'last_used_at' | 'revoked_at'
        >;
    }
}
