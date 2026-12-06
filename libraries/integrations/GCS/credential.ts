import { z } from 'zod';
import { defineCredential } from '../core/credential';

/** A Google Cloud service account's JSON key. The bucket is the source's: one service account can read several. */
export const Credential = defineCredential({
    id:          'gcs',
    displayName: 'Google Cloud Storage',
    icon:        'google-cloud',
    Fields: z.object({
        serviceAccountKey: z.string().min(1).meta({
            title:       'Service account key',
            description: 'The JSON key file’s contents, of a service account that can list and read the bucket',
            secret:      true,
        }),
    }),
});
