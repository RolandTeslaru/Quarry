import { z } from 'zod';
import { defineSource, defineSync } from '../core/definition';
import { Credential } from './credential';

/** Which storage account and container, and where they're served: Azure by default, or an emulator at its endpoint. */
export const Config = z.object({
    account:   z.string().min(1).meta({ title: 'Storage account', description: 'Its name, as in <account>.blob.core.windows.net' }),
    container: z.string().min(1).meta({ title: 'Container' }),
    endpoint:  z.url().optional().meta({ title: 'Endpoint', description: 'For an emulator (Azurite): its blob URL, with the account. Leave empty for Azure.' }),
});

/** What an Azure Blob sync copies: the blobs under a folder, as they are — raw files, read with a schema applied later. */
export const SyncConfig = z.discriminatedUnion('kind', [
    z.object({
        kind:    z.literal('files').meta({ title: 'Files', description: 'Copies the files under a folder, as they are' }),
        prefix:  z.string().default('').meta({ title: 'Folder', description: 'Where to copy from, like exports/2026/. Leave empty for the whole container.' }),
        pattern: z.string().min(1).optional().meta({ title: 'File pattern', description: 'Only the files matching it, like *.csv. Leave empty for every file.' }),
    }),
]);

export const Definition = defineSource({
    id:           'azure-blob',
    displayName:  'Azure Blob Storage',
    description:  'Copies files from an Azure Blob Storage container.',
    icon:         'azure',
    capabilities: { explore: 'files' },
    credential:   Credential,
    Config,
    sync: defineSync({
        Config:            SyncConfig,
        transactionType:   () => 'snapshot',
        incrementalColumn: () => null,
    }),
});
