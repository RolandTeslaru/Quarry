import { z } from 'zod';
import { defineCredential } from '../core/credential';

/**
 * An S3 login: an IAM user's access key pair. Unlike a database login it names no server: one key pair usually opens
 * several buckets, so the bucket is the source's.
 */
export const Credential = defineCredential({
    id:          's3',
    displayName: 'Amazon S3',
    icon:        's3',
    Fields: z.object({
        accessKeyId:     z.string().min(1).meta({ title: 'Access key ID', description: 'Of an IAM user that can list and read the bucket' }),
        secretAccessKey: z.string().min(1).meta({ title: 'Secret access key', secret: true }),
    }),
});
