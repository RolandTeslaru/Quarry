import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import axios, { type AxiosInstance } from 'axios';
import { SignJWT } from 'jose';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Catalog, Dataset, Identity, Library, Mediaset } from '@quarry/shared/domain';
import { MediasetService } from '@quarry/mediasets-microservice';
import { db, destroyPool } from '@quarry/platform-kernel/db/pool';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { configureMainServer } from '@/http/main-server';
import { MainServerModule } from '@/main-server.module';

import API = Mediaset.API;

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');



describe('Mediasets over HTTP', () => {

    let server: NestExpressApplication;
    let api: AxiosInstance;
    let parentRid: Library.Project.Rid;

    const created = new Set<Mediaset.Rid>();

    beforeAll(async () => {
        server = await NestFactory.create<NestExpressApplication>(MainServerModule, { logger: false });
        configureMainServer(server);
        await server.listen(0, '127.0.0.1');

        api = await client('admin');

        const { project } = await Library.API.Project.create(api, {
            name:        'Media',
            description: null,
        });

        parentRid = project.rid;
    });

    afterAll(async () => {
        for (const rid of created)
            await server.get(Lake).deletePrefix(Catalog.getStorageRoot(rid));

        await server.close();
        await destroyPool();
    });



    async function client(role: Identity.User.WorkspaceRole): Promise<AxiosInstance> {

        const { port } = server.getHttpServer().address() as AddressInfo;
        const id       = randomUUID();
        const rid      = Identity.User.fromAuthId(id);

        await sql`
            insert into identity."user" (rid, email, display_name, workspace_role)
            values (${rid}, ${id + '@test.quarry'}, 'Test user', ${role})`.execute(db());

        const token = await new SignJWT({})
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(id)
            .setAudience('authenticated')
            .setExpirationTime('1h')
            .sign(new TextEncoder().encode(requireEnv('GOTRUE_JWT_SECRET')));

        return axios.create({
            baseURL: `http://127.0.0.1:${port}`,
            headers: { authorization: `Bearer ${token}` },
        });
    }



    async function create(name: string, configuration: Mediaset.Configuration): Promise<Mediaset.Rid> {

        const { mediaset } = await API.create(api, {
            parentRid,
            name,
            description: null,
            ...configuration,
        });

        created.add(mediaset.rid);

        return mediaset.rid;
    }



    it('pins references to the original upload across replacements and snapshots', async () => {

        const rid = await create('Attachments', {
            schemaType:    'multimodal',
            primaryFormat: null,
        });

        const opened = await API.open(api, rid, { application: 'library' });

        expect(opened.version.sequence).toBe(0);
        expect(opened.version.items).toEqual([]);

        const first  = await API.upload(api, rid, new Blob(['first']), 'notes');
        const image  = await API.upload(api, rid, new Blob([PNG]), 'photo.png');
        const second = await API.upload(api, rid, new Blob(['second']), 'notes');

        expect(first.item.rid).not.toBe(second.item.rid);
        expect(image.item.metadata.mimeType).toBe('image/png');

        const original = await API.getVersion(api, rid, first.item.sequence);
        const latest   = await API.getVersion(api, rid);
        const history  = await API.Item.getHistory(api, rid, { logicalPath: 'notes' });

        expect(original.version.items).toEqual([first.item]);
        expect(latest.version.items).toEqual([second.item, image.item]);
        expect(history.items).toEqual([second.item, first.item]);

        const replaced = await API.upload(api, rid, new Blob(['new']), 'new.bin', 'snapshot');

        expect((await API.getVersion(api, rid)).version.items).toEqual([replaced.item]);
        expect((await API.Item.get(api, first.item.rid)).item).toEqual(first.item);

        const download = await API.Item.download(api, first.item.rid);

        expect(await download.text()).toBe('first');
        expect(download.type).toBe('application/octet-stream');

        const future = Catalog.Transaction.Sequence.parse(replaced.item.sequence + 1);

        await expect(API.getVersion(api, rid, future)).rejects.toMatchObject({ response: { status: 404 } });
    });



    it('checks typed content before publishing and preserves the head on a duplicate append', async () => {

        const rid = await create('Portraits', {
            schemaType:    'image',
            primaryFormat: 'png',
        });

        await expect(API.upload(api, rid, new Blob(['wrong'], { type: 'image/png' }), 'fake.png'))
            .rejects.toMatchObject({ response: { status: 400 } });

        const { item } = await API.upload(api, rid, new Blob([PNG]), 'portrait.png', 'append');

        expect(item.sequence).toBe(1);
        expect(item.bytes).toBe(PNG.length);

        await expect(API.upload(api, rid, new Blob([PNG]), 'portrait.png', 'append'))
            .rejects.toMatchObject({ response: { status: 409 } });

        expect((await API.getVersion(api, rid)).version.items).toEqual([item]);
    });



    it('rolls back the Catalog commit when publishing the item fails', async () => {

        const rid = await create('Atomic', {
            schemaType:    'multimodal',
            primaryFormat: null,
        });

        const items = server.get(MediasetService).items;
        const fail  = vi.spyOn(items, 'create').mockRejectedValueOnce(new Error('Item insert failed'));

        try {
            await expect(API.upload(api, rid, new Blob(['unpublished']), 'data'))
                .rejects.toMatchObject({ response: { status: 500 } });
        }
        finally {
            fail.mockRestore();
        }

        expect((await API.getVersion(api, rid)).version.sequence).toBe(0);

        const retry = await API.upload(api, rid, new Blob(['published']), 'data');

        expect(retry.item.sequence).toBe(1);
    });



    it('applies access, trash and purge to direct item references', async () => {

        const rid = await create('Restricted', {
            schemaType:    'multimodal',
            primaryFormat: null,
        });

        const { item } = await API.upload(api, rid, new Blob(['private']), 'private.txt');
        const member   = await client('member');

        expect((await API.list(member)).mediasets).toEqual([]);
        await expect(API.Item.get(member, item.rid)).rejects.toMatchObject({ response: { status: 404 } });

        await Library.API.Resource.trash(api, rid);

        await expect(API.Item.get(api, item.rid)).rejects.toMatchObject({ response: { status: 404 } });
        await server.get(TrashService).runPurgeHandler(rid);

        expect(await server.get(Lake).list(Catalog.getStorageRoot(rid))).toEqual([]);

        const { rows } = await sql`select rid from mediasets.item where rid = ${item.rid}`.execute(db());

        expect(rows).toEqual([]);
    });



    it('keeps the tabular format restriction on dataset uploads', async () => {

        const { dataset } = await Dataset.API.create(api, {
            parentRid,
            name:        'Table',
            description: null,
        });

        await expect(Dataset.API.getVersion(api, dataset.rid, Dataset.Sequence.parse(1)))
            .rejects.toMatchObject({ response: { status: 404 } });

        await expect(Dataset.API.upload(api, dataset.rid, {}, new Blob([PNG]), 'photo.png'))
            .rejects.toMatchObject({ response: { status: 400 } });
    });
});
