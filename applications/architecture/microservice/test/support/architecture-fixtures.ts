import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import axios, { type AxiosInstance } from 'axios';
import { SignJWT } from 'jose';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { Foundations, Identity } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { destroyPool } from '@quarry/platform-kernel/db/pool';
import { KernelModule } from '@quarry/platform-kernel/kernel.module';
import { startTestServer } from '@quarry/platform-kernel/testing/test-server';
import { SchemaMapModule } from '@quarry/architecture-microservice/services/schema-map/schema-map.module';
import { SchemaMapService } from '@quarry/architecture-microservice/services/schema-map/schema-map.service';

/** Architecture on the platform, as the server runs it. */
@Module({ imports: [KernelModule, SchemaMapModule] })
class ArchitectureTestModule {}

/** Architecture's module in this process, serving HTTP (startTestServer), against the test database. */
export class ArchitectureHarness {

    public readonly schemaMap: SchemaMapService;

    private constructor(
        private readonly app:   NestExpressApplication,
        private readonly owner: Kysely<unknown>,
    ) {
        this.schemaMap = app.get(SchemaMapService);
    }

    public static async start(): Promise<ArchitectureHarness> {
        const owner = new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: requireEnv('DATABASE_URL'), max: 2 }) }) });

        return new ArchitectureHarness(await startTestServer(ArchitectureTestModule), owner);
    }

    public async stop(): Promise<void> {
        await this.app.close();
        await destroyPool();
        await this.owner.destroy();
    }

    /** The test server's HTTP API, as the user — with a token signed as GoTrue's are. */
    public async getApi(principal: Principal.User): Promise<AxiosInstance> {
        const token = await new SignJWT({})
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(Foundations.Rid.unpack(principal.userRid).locator)
            .setAudience('authenticated')
            .setExpirationTime('1h')
            .sign(new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET')));

        return axios.create({ baseURL: requireEnv('QUARRY_SERVER_URL'), headers: { authorization: `Bearer ${token}` } });
    }

    /** A workspace member, inserted directly. */
    public async createUser(workspaceRole: Identity.User.WorkspaceRole): Promise<Principal.User> {
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', ${workspaceRole})`.execute(this.owner);

        return { type: 'user', userRid, workspaceRole };
    }
}

function requireEnv(name: string): string {
    const value = process.env[name];

    if (!value)
        throw new Error(`${name} is not set`);

    return value;
}
