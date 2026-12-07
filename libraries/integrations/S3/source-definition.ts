import { z } from 'zod';
import { defineSource, defineSync } from '../core/definition';
import { Credential } from './credential';

/** Which bucket, and where it's served: AWS by default, or any S3-compatible storage at its endpoint. */
export const Config = z.object({
    bucket:    z.string().min(1).meta({ title: 'Bucket', description: 'Its name, without s3://' }),
    region:    z.string().min(1).default('us-east-1').meta({ title: 'Region' }),
    endpoint:  z.url().optional().meta({ title: 'Endpoint', description: 'For S3-compatible storage (MinIO, SeaweedFS, Cloudflare R2): its URL. Leave empty for AWS.' }),
    pathStyle: z.boolean().default(false).meta({ title: 'Path-style access', description: 'The bucket in the URL’s path, not its host name, as most S3-compatible storage needs' }),
});

/** What an S3 sync copies: the files under a folder, as they are — raw files, read with a schema applied later. */
export const SyncConfig = z.discriminatedUnion('kind', [
    z.object({
        kind:    z.literal('files').meta({ title: 'Files', description: 'Copies the files under a folder, as they are' }),
        prefix:  z.string().default('').meta({ title: 'Folder', description: 'Where to copy from, like exports/2026/. Leave empty for the whole bucket.' }),
        pattern: z.string().min(1).optional().meta({ title: 'File pattern', description: 'Only the files matching it, like *.csv. Leave empty for every file.' }),
    }),
]);

export const Definition = defineSource({
    id:           's3',
    displayName:  'Amazon S3',
    description:  'Copies files from an Amazon S3 bucket, or from S3-compatible storage.',
    icon:         's3',
    capabilities: { explore: 'files' },
    credential:   Credential,
    Config,
    sync: defineSync({
        Config:            SyncConfig,
        transactionType:   () => 'snapshot',
        incrementalColumn: () => null,
    }),
});
