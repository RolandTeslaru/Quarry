import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SignJWT } from 'jose';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Dataset, Identity, Library, MCP } from '@quarry/shared/domain';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { configureMainServer } from '@/http/main-server';
import { MainServerModule } from '@/main-server.module';



describe('MCP over Streamable HTTP', () => {

    let server: NestExpressApplication;
    let owner:  Client;
    let member: Client;
    let url:    URL;

    const datasets = new Set<Dataset.Rid>();

    beforeAll(async () => {
        server = await NestFactory.create<NestExpressApplication>(MainServerModule, { logger: false });
        configureMainServer(server);

        await server.listen(0, '127.0.0.1');

        const { port } = server.getHttpServer().address() as AddressInfo;

        url    = new URL(`http://127.0.0.1:${port}/api/mcp`);
        owner  = await connect(url, 'admin');
        member = await connect(url, 'member');
    });

    afterAll(async () => {
        await owner.close();
        await member.close();

        for (const rid of datasets)
            await server.get(Lake).deletePrefix(Catalog.getStorageRoot(rid));

        await server.close();
        await destroyPool();
    });



    it('requires a bearer token before discovery', async () => {
        const response = await fetch(url, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    '{}',
        });

        expect(response.status).toBe(401);
    });



    it('serves the same workflow through MCP resources and tools', async () => {

        const index = 'quarry://skills/index';

        expect(member.getInstructions()).toContain(index);

        const { resources } = await member.listResources();
        expect(resources.map(resource => resource.uri)).toContain(index);

        const listed  = await member.callTool({ name: 'quarry_skills_list' });
        const catalog = MCP.Skill.List.Response.parse(listed.structuredContent);
        const result  = await member.readResource({ uri: index });

        expect(result.contents[0]).toMatchObject({
            mimeType: 'application/json',
            text:     JSON.stringify(catalog),
        });

        const names = new Set(catalog.skills.map(skill => skill.name));

        expect(names.has('quarry-code-workspaces')).toBe(true);
        expect(names.has('quarry-python-transforms')).toBe(true);

        for (const { name, uri } of catalog.skills) {
            const response = await member.callTool({
                name:      'quarry_skills_read',
                arguments: { name },
            });

            const guide    = MCP.Skill.Read.Response.parse(response.structuredContent);
            const resource = await member.readResource({ uri });

            expect(guide.name).toBe(name);
            expect(resource.contents[0]).toMatchObject({
                mimeType: 'text/markdown',
                text:     guide.markdown,
            });
        }
    });



    it('restores a trashed subtree and exposes no purge operation', async () => {

        const { tools } = await owner.listTools();
        expect(tools.some(tool => tool.name.includes('purge'))).toBe(false);

        const created = await owner.callTool({
            name:      'quarry_library_create_project',
            arguments: { name: 'Restore ' + randomUUID() },
        });
        const project = Library.MCP.Get.Response.parse(created.structuredContent);

        const folder = await owner.callTool({
            name:      'quarry_library_create_folder',
            arguments: {
                parentRid: project.rid,
                name:      'Reports',
            },
        });
        const child = Library.MCP.Get.Response.parse(folder.structuredContent);

        const reference = project.rid;
        const impact    = await owner.callTool({
            name:      'quarry_library_trash_impact',
            arguments: { reference },
        });

        expect(impact.structuredContent).toMatchObject({
            resourceCount: 2,
            affectedCount: 0,
        });

        const refused = await member.callTool({
            name:      'quarry_library_trash',
            arguments: { reference },
        });

        expect(refused.isError).toBe(true);

        const trashed = await owner.callTool({
            name:      'quarry_library_trash',
            arguments: { reference },
        });
        const { rid } = Library.MCP.Trash.Response.parse(trashed.structuredContent);

        const listed = await owner.callTool({ name: 'quarry_library_list_trash' });
        const trash  = Library.MCP.ListTrash.Response.parse(listed.structuredContent);

        expect(trash.items.map(item => item.rid)).toContain(rid);

        const hidden = await owner.callTool({
            name:      'quarry_library_list_children',
            arguments: { rid: child.rid },
        });

        expect(hidden.isError).toBe(true);

        const restored = await owner.callTool({
            name:      'quarry_library_restore',
            arguments: { rid },
        });

        expect(restored.structuredContent).toEqual({ rid });

        const tree = await owner.callTool({
            name:      'quarry_library_tree',
            arguments: { rid: project.rid },
        });

        expect(tree.structuredContent).toMatchObject({
            items: [{ rid: child.rid }],
        });
    });



    it('reads datasets by RID, checks access and keeps historical versions read-only', async () => {

        const projects = await owner.callTool({ name: 'quarry_library_list_projects' });
        Library.MCP.ListProjects.Response.parse(projects.structuredContent);

        const created = await owner.callTool({
            name:      'quarry_library_create_project',
            arguments: { name: 'MCP ' + randomUUID() },
        });
        const project = Library.MCP.Get.Response.parse(created.structuredContent);

        const result = await owner.callTool({
            name:      'quarry_dataset_create',
            arguments: {
                parentRid: project.rid,
                name:      'Orders',
            },
        });
        const createdDataset = Dataset.MCP.Create.Response.parse(result.structuredContent);
        const rid            = Dataset.Rid.parse(createdDataset.rid);

        datasets.add(rid);

        const first = await upload(owner, rid, 'status\npending\n');

        await upload(owner, rid, 'country,status\nPAN,shipped\nHKG,held\n');

        const preview = await owner.callTool({
            name:      'quarry_dataset_preview',
            arguments: {
                rid,
                limit:   1,
                columns: ['status'],
            },
        });

        expect(preview.structuredContent).toMatchObject({
            sequence:   2,
            schema:     { columns: [{ name: 'status' }] },
            rows:       [['shipped']],
            hasMore:    true,
            nextOffset: 1,
        });

        const emptySelection = await owner.callTool({
            name:      'quarry_dataset_preview',
            arguments: {
                rid,
                columns: [],
            },
        });

        expect(emptySelection.isError).toBe(true);

        const selected = await owner.callTool({
            name:      'quarry_dataset_get',
            arguments: {
                reference: `/${project.name}/Orders`,
                sequence:  first.sequence,
            },
        });

        expect(selected.structuredContent).toMatchObject({
            rid,
            sequence: first.sequence,
        });

        const historical = await owner.callTool({
            name:      'quarry_dataset_preview',
            arguments: {
                rid,
                sequence: first.sequence,
            },
        });

        expect(historical.structuredContent).toMatchObject({
            sequence:   1,
            rows:       [['pending']],
            hasMore:    false,
            nextOffset: null,
        });

        const files = await owner.callTool({
            name:      'quarry_dataset_list_files',
            arguments: {
                rid,
                sequence: first.sequence,
            },
        });

        expect(files.structuredContent).toMatchObject({
            sequence: first.sequence,
            files:    [{ path: 'orders.csv' }],
        });

        const write = await owner.callTool({
            name:      'quarry_dataset_upload',
            arguments: {
                rid,
                sequence: first.sequence,
                mode:     'snapshot',
                filename: 'orders.csv',
                text:     'status\nwrong\n',
            },
        });

        const foreignRead = await member.callTool({
            name:      'quarry_dataset_preview',
            arguments: { rid },
        });

        expect(write.isError).toBe(true);
        expect(foreignRead.isError).toBe(true);
    });
});



async function connect(url: URL, role: Identity.User.WorkspaceRole): Promise<Client> {

    const id  = randomUUID();
    const rid = Identity.User.fromAuthId(id);

    await sql`
        insert into identity."user" (rid, email, display_name, workspace_role)
        values (${rid}, ${id + '@test.quarry'}, 'MCP user', ${role})
    `.execute(db());

    const token = await new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(id)
        .setAudience('authenticated')
        .setExpirationTime('5m')
        .sign(new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET')));

    const client = new Client({
        name:    'quarry-test',
        version: '1.0',
    });

    await client.connect(new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    await client.listTools();

    return client;
}



async function upload(client: Client, rid: Dataset.Rid, text: string) {

    const result = await client.callTool({
        name:      'quarry_dataset_upload',
        arguments: {
            rid,
            mode:     'snapshot',
            filename: 'orders.csv',
            text,
        },
    });

    return Dataset.MCP.Upload.Response.parse(result.structuredContent);
}
