import { z } from 'zod';
import { defineCredential } from '../core/credential';

/** A MongoDB login: the connection string, as Atlas and most hosts hand it out, with its user and password in it. */
export const Credential = defineCredential({
    id:          'mongodb',
    displayName: 'MongoDB',
    icon:        'mongodb',
    Fields: z.object({
        connectionString: z.string().min(1).meta({
            title:       'Connection string',
            description: 'Like mongodb+srv://user:password@cluster.example.net/ — use a user that can only read',
            secret:      true,
        }),
    }),
});
