import { z } from 'zod';
import { defineCredential } from '../core/credential';

/** A ClickHouse login, over its HTTP interface: where the server is and who to connect as. */
export const Credential = defineCredential({
    id:          'clickhouse',
    displayName: 'ClickHouse',
    icon:        'clickhouse',
    Fields: z.object({
        host:     z.string().min(1).meta({ title: 'Host', description: 'Hostname or IP address of the ClickHouse server' }),
        port:     z.number().int().positive().default(8123).meta({ title: 'Port', description: 'The HTTP interface: 8123, or 8443 with TLS' }),
        database: z.string().min(1).default('default').meta({ title: 'Database', description: 'Where unqualified table names in a query resolve' }),
        user:     z.string().min(1).meta({ title: 'User', description: 'Use a read-only user' }),
        password: z.string().default('').meta({ title: 'Password', secret: true }),
        secure:   z.boolean().default(false).meta({ title: 'Use TLS', description: 'HTTPS, as ClickHouse Cloud requires' }),
    }),
});
