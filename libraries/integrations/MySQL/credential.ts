import { z } from 'zod';
import { defineCredential } from '../core/credential';

/** A MySQL or MariaDB login: where the server is and who to connect as. */
export const Credential = defineCredential({
    id:          'mysql',
    displayName: 'MySQL',
    icon:        'mysql',
    Fields: z.object({
        host:     z.string().min(1).meta({ title: 'Host', description: 'Hostname or IP address of the database server' }),
        port:     z.number().int().positive().default(3306).meta({ title: 'Port' }),
        database: z.string().min(1).meta({ title: 'Database' }),
        user:     z.string().min(1).meta({ title: 'User', description: 'Use a read-only user' }),
        password: z.string().default('').meta({ title: 'Password', secret: true }),
        ssl:      z.boolean().default(false).meta({ title: 'Require SSL' }),
    }),
});
