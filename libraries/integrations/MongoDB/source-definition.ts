import { z } from 'zod';
import { defineSource, defineSync } from '../core/definition';
import { Credential } from './credential';

/** Which database: its collections are what Explore lists and syncs copy. */
export const Config = z.object({
    database: z.string().min(1).meta({ title: 'Database' }),
});

/**
 * What a MongoDB sync copies: one collection's documents, as they are — JSON Lines files, read with a schema applied
 * later. `table` as the database connectors' kind is, so a collection picked in Explore prefills it.
 */
export const SyncConfig = z.discriminatedUnion('kind', [
    z.object({
        kind:   z.literal('table').meta({ title: 'Collection', description: 'Copies one collection’s documents' }),
        table:  z.string().min(1).meta({ title: 'Collection' }),
        filter: z.string().min(1).optional().meta({ title: 'Filter', description: 'A MongoDB query, like { "status": "shipped" }. Leave empty for every document.' }),
    }),
]);

export const Definition = defineSource({
    id:           'mongodb',
    displayName:  'MongoDB',
    description:  'Copies collections from a MongoDB database, as JSON documents.',
    icon:         'mongodb',
    capabilities: { explore: 'tables' },
    credential:   Credential,
    Config,
    sync: defineSync({
        Config:            SyncConfig,
        transactionType:   () => 'snapshot',
        incrementalColumn: () => null,
    }),
});
