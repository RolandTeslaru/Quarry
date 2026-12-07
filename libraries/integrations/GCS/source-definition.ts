import { z } from 'zod';
import { defineSource, defineSync } from '../core/definition';
import { Credential } from './credential';

/** Which bucket. */
export const Config = z.object({
    bucket: z.string().min(1).meta({ title: 'Bucket', description: 'Its name, without gs://' }),
});

/** What a GCS sync copies: the objects under a folder, as they are — raw files, read with a schema applied later. */
export const SyncConfig = z.discriminatedUnion('kind', [
    z.object({
        kind:    z.literal('files').meta({ title: 'Files', description: 'Copies the files under a folder, as they are' }),
        prefix:  z.string().default('').meta({ title: 'Folder', description: 'Where to copy from, like exports/2026/. Leave empty for the whole bucket.' }),
        pattern: z.string().min(1).optional().meta({ title: 'File pattern', description: 'Only the files matching it, like *.csv. Leave empty for every file.' }),
    }),
]);

export const Definition = defineSource({
    id:           'gcs',
    displayName:  'Google Cloud Storage',
    description:  'Copies files from a Google Cloud Storage bucket.',
    icon:         'google-cloud',
    capabilities: { explore: 'files' },
    credential:   Credential,
    Config,
    sync: defineSync({
        Config:            SyncConfig,
        transactionType:   () => 'snapshot',
        incrementalColumn: () => null,
    }),
});
