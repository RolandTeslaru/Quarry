import { z } from 'zod';
import { defineCredential } from '../core/credential';

/** An Azure storage account's access key (Shared Key). The account and container are the source's. */
export const Credential = defineCredential({
    id:          'azure-blob',
    displayName: 'Azure Blob Storage',
    icon:        'azure',
    Fields: z.object({
        accountKey: z.string().min(1).meta({ title: 'Account key', description: 'One of the storage account’s access keys', secret: true }),
    }),
});
