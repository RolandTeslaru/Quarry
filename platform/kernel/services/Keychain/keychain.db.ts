import { z } from 'zod';
import { Identity, Keychain } from '@quarry/shared/domain';
import { defineDatabase } from '@quarry/platform-kernel/db/pool';
import type { Table } from '@quarry/platform-kernel/db/table';
import type { IdentityDB } from '@quarry/platform-kernel/services/Identity/identity.db';
import { LibraryDB } from '@quarry/platform-kernel/services/Library/library.db';

import Template = Keychain.Credential.Template;

/** The `keychain` schema: credentials, encrypted at rest. */
export namespace KeychainDB {

    export namespace Credential {
        export const Row = z.object({
            rid:         Keychain.Credential.Rid,
            type:        z.literal('credential'),
            template_id: Template.Id,
            blob:        Keychain.Credential.Blob,
            updated_by:  Identity.User.Rid.nullable(),
            updated_at:  z.date(),
        });
        export type Row = z.infer<typeof Row>;

        // The blob stays behind: it never reaches the API.
        export const toDomain = (row: Pick<Row, 'template_id'>, resource: LibraryDB.Resource.Row) =>
            Keychain.Credential.Schema.parse({
                ...LibraryDB.Resource.toBase(resource),
                templateId: row.template_id,
            });
    }

    export interface Tables {
        'keychain.credential': Table<typeof Credential.Row, 'type' | 'updated_at'>;
    }

    export const database = defineDatabase<Tables & LibraryDB.ReadTables & IdentityDB.ReadTables>();
}
