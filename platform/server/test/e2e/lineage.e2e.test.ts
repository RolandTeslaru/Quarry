import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import axios, { type AxiosInstance } from 'axios';
import { SignJWT } from 'jose';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodeWorkspace, type Dataset, Forge, Foundations, Identity, Library } from '@quarry/shared/domain';
import { CatalogService } from '@quarry/catalog-microservice';
import { ForgeService } from '@quarry/forge-microservice';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';
import { configureMainServer } from '@/http/main-server';
import { MainServerModule } from '@/main-server.module';

const MAIN = Foundations.MAIN_BRANCH;

/** For recipes whose jobs never run: a made-up workspace and commit. */
const CODE = {
    workspaceRid: CodeWorkspace.Rid.parse('ri.code-workspace.main.workspace.01a1729a-975b-70de-8141-89cca28b34d2'),
    commit:       CodeWorkspace.Git.Commit.parse('a'.repeat(40)),
};

/**
 * The whole server on one port: lineage Forge declares as it publishes recipes, read over HTTP through the
 * Library's routes — the platform's and an application's, side by side.
 */
describe('lineage over HTTP, from publishing recipes', () => {

    let server: NestExpressApplication;
    let api: AxiosInstance;
    let user: Principal.User;

    beforeAll(async () => {
        server = await NestFactory.create<NestExpressApplication>(MainServerModule, { logger: false });
        configureMainServer(server);
        await server.listen(0, '127.0.0.1');

        const { port } = server.getHttpServer().address() as AddressInfo;
        const userRid = Identity.User.fromAuthId(randomUUID());

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${userRid}, ${`${userRid}@test.quarry`}, 'Test user', 'admin')`.execute(db());

        user = { type: 'user', userRid, workspaceRole: 'admin' };

        const token = await new SignJWT({})
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(Foundations.Rid.parse(userRid).locator)
            .setAudience('authenticated')
            .setExpirationTime('1h')
            .sign(new TextEncoder().encode(process.env.GOTRUE_JWT_SECRET ?? ''));

        api = axios.create({ baseURL: `http://127.0.0.1:${port}`, headers: { authorization: `Bearer ${token}` } });
    });

    afterAll(async () => {
        await server?.close();
        await destroyPool();
    });

    it('reads the upstream, a canvas and the branches', async () => {
        const projectRid = Library.Project.createRid();

        await sql`
            insert into library.resource (rid, type, name, created_by)
            values (${projectRid}, 'project', ${`Test ${randomUUID()}`}, ${user.userRid})`.execute(db());

        const datasets: Record<string, Dataset.Rid> = {};

        for (const name of ['raw', 'a', 'b'])
            datasets[name] = (await server.get(CatalogService).datasets.create(user, { parentRid: projectRid, name, description: null })).rid;

        const recipe = (name: string, input: string, output: string) => ({
            runtimeConfig:    Forge.Runtime.Config.Schema.parse({
                type:          'code-workspace',
                ...CODE,
                transform:     `pkg.${name}.${name}`,
                inputMapping:  { [input]: datasets[input] },
                outputMapping: { [output]: datasets[output] },
            }),
            inputs:           { [datasets[input]]: { kind: 'dataset' as const, gatekeeperAction: 'read' as const } },
            outputs:          { [datasets[output]]: { kind: 'dataset' as const, transaction: { type: 'snapshot' as const } } },
            compute:          { cpuCores: 1, memoryGb: 4 },
        });

        await server.get(ForgeService).recipes.publish(user, projectRid, MAIN, [recipe('A', 'raw', 'a'), recipe('B', 'a', 'b')]);

        const { data } = await api.get(`/api/resources/${datasets.b}/lineage/upstream`, { params: { depth: 2, includeTrashed: false } });

        expect(data.edges).toHaveLength(2);
        expect(data.resources[datasets.raw].name).toBe('raw');

        const canvas = await api.post('/api/resources/lineage/graph', { rids: [datasets.a, datasets.b] });

        expect(canvas.data.edges).toHaveLength(1);

        const branches = await api.get('/api/resources/lineage/branches');

        expect(branches.data.branches[0]).toBe(MAIN);
    });
});
