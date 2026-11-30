import { z } from 'zod';
import { defineCredential } from '../core/credential';

/** A SQL Server login (SQL Server authentication): where the server is and who to connect as. */
export const Credential = defineCredential({
    id:          'sqlserver',
    displayName: 'Microsoft SQL Server',
    icon:        'sqlserver',
    Fields: z.object({
        host:                   z.string().min(1).meta({ title: 'Host', description: 'Hostname or IP address of the server' }),
        port:                   z.number().int().positive().default(1433).meta({ title: 'Port' }),
        database:               z.string().min(1).meta({ title: 'Database' }),
        user:                   z.string().min(1).meta({ title: 'User', description: 'Use a read-only login' }),
        password:               z.string().default('').meta({ title: 'Password', secret: true }),
        encrypt:                z.boolean().default(true).meta({ title: 'Encrypt (TLS)' }),
        trustServerCertificate: z.boolean().default(false)
            .meta({ title: 'Trust server certificate', description: "Accept the server's certificate unchecked (self-signed)" }),
    }),
});
