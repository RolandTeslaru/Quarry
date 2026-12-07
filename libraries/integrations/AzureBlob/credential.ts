import { z } from 'zod';
import { defineCredential } from '../core/credential';

/**
 * An Azure storage account's access key (Shared Key): it opens everything in that one account (its containers, Data
 * Lake, file shares, queues, tables), and nothing else in Azure. The account and container are the source's.
 */
export const Credential = defineCredential({
    id:          'azure-blob',
    displayName: 'Azure Storage account',
    icon:        'azure',
    Fields: z.object({
        accountKey: z.string().min(1).meta({ title: 'Account key', description: 'One of the storage account’s access keys', secret: true }),
    }),
});
