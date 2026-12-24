import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import axios, { type AxiosInstance } from 'axios';
import { SignJWT } from 'jose';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { Dataset, Foundations, Identity, Library } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { destroyPool } from '@quarry/platform-kernel/db/pool';
import { LibraryService } from '@quarry/platform-kernel/services/Library/library.service';

export abstract class ResourceHarness {

    public readonly library: LibraryService;



    protected readonly owner = new Kysely<unknown>({
        dialect: new PostgresDialect({
            pool: new Pool({
                connectionString: requireEnv('DATABASE_URL'),
                max:              2,
            }),
        }),
    });



    protected constructor(private readonly app: NestExpressApplication) {
        this.library = app.get(LibraryService);
    }



    public get<T>(type: new (...args: never[]) => T): T {
        return this.app.get(type);
    }



    public async stop(): Promise<void> {
        await this.app.close();
        await destroyPool();
        await this.owner.destroy();
    }



    public async getApi(principal: Principal.User, baseURL = requireEnv('QUARRY_SERVER_URL')): Promise<AxiosInstance> {
        const token = await signToken(principal);

        return axios.create({
            baseURL,
            headers: { authorization: `Bearer ${token}` },
        });
    }



    public async createUser(workspaceRole: Identity.User.WorkspaceRole = 'admin'): Promise<Principal.User> {
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', ${workspaceRole})`.execute(this.owner);

        return {
            type: 'user',
            userRid,
            workspaceRole,
        };
    }



    public async createProject(principal: Principal.User): Promise<Library.Project.Rid> {
        const projectRid = Library.Project.createRid();

        await sql`
            insert into library.resource (rid, type, name, created_by)
            values (${projectRid}, 'project', ${`Test ${randomUUID()}`}, ${principal.userRid})`.execute(this.owner);

        return projectRid;
    }



    public async createDataset(
        principal: Principal.User,
        parentRid: Library.Resource.Rid,
        name:      string,
        csv:       string | null,
    ): Promise<Dataset.Rid> {

        const api = await this.getApi(principal);

        const { dataset } = await Dataset.API.create(api, {
            parentRid,
            name,
            description: null,
        });

        if (csv !== null)
            await this.upload(principal, dataset.rid, csv);

        return dataset.rid;
    }



    public async upload(principal: Principal.User, datasetRid: Dataset.Rid, csv: string): Promise<void> {
        const api = await this.getApi(principal);

        await Dataset.API.upload(api, datasetRid, { mode: 'snapshot' }, new Blob([csv]), `${randomUUID()}.csv`);
    }
}



function signToken(principal: Principal.User): Promise<string> {
    return new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(Foundations.Rid.unpack(principal.userRid).locator)
        .setAudience('authenticated')
        .setExpirationTime('1h')
        .sign(new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET')));
}



function requireEnv(name: string): string {
    const value = process.env[name];

    if (!value)
        throw new Error(`${name} is not set — tests need test/support/env.ts`);

    return value;
}
