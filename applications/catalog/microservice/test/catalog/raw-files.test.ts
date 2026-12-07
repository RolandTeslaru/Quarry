import { Readable } from 'node:stream';
import { BadRequestException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogHarness } from '../support/catalog-fixtures';

/** Raw files — JSON, one document or one per line — stored as uploaded with no schema, for a transform to read; as in Foundry. */
describe('raw files', () => {

    let harness: CatalogHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await CatalogHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    function file(filename: string, text: string) {
        return { filename, stream: Readable.from([text]) };
    }

    async function getVersion(datasetRid: Dataset.Rid) {
        return harness.catalog.datasets.getVersion(user, datasetRid);
    }

    it('a JSON lines upload is kept as a raw file: no schema, nothing to preview or sample', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        const schema = await harness.catalog.upload(user, datasets.a, 'snapshot', file('entities.ftm.json', '{"id":"a"}\n{"id":"b"}\n'));
        const version = await getVersion(datasets.a);

        expect(schema).toBeNull();
        expect(version).toMatchObject({ sequence: 1, schema: null, rowCount: null, files: [{ logicalPath: 'entities.ftm.json', format: 'json', rowCount: null }] });
        expect(await harness.catalog.datasets.preview(user, datasets.a, 10)).toEqual({ schema: null, rows: [] });
        await expect(harness.catalog.datasets.sample(user, datasets.a, 10)).rejects.toThrow(/raw files/);
    });

    it('appends more raw files of the same format — and refuses a CSV among them', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.catalog.upload(user, datasets.a, 'snapshot', file('part-0.jsonl', '{"id":"a"}\n'));
        await harness.catalog.upload(user, datasets.a, 'append', file('part-1.jsonl', '{"id":"b"}\n'));

        await expect(harness.catalog.upload(user, datasets.a, 'append', file('part-2.csv', 'id\nc\n')))
            .rejects.toBeInstanceOf(BadRequestException);

        const version = await getVersion(datasets.a);

        expect(version.schema).toBeNull();
        expect(version.files.map((found) => found.logicalPath).sort()).toEqual(['part-0.jsonl', 'part-1.jsonl']);
    });

    it('a snapshot may change anything: JSON after a CSV reads with its own fields, a CSV after it with its own columns', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.catalog.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id\n1\n'));
        await harness.catalog.upload(user, datasets.a, 'snapshot', file('part-0.json', '[{"id":1}]'));

        expect((await getVersion(datasets.a)).schema?.reader.format).toBe('json');

        await harness.catalog.upload(user, datasets.a, 'snapshot', file('part-1.csv', 'name\nx\n'));

        expect((await getVersion(datasets.a)).schema?.columns.map((column) => column.name)).toEqual(['name']);
    });

    it('a schema whose reader isn\'t the files\' format can\'t be set', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.catalog.upload(user, datasets.a, 'snapshot', file('part-0.json', '{"id":1}'));

        await expect(harness.catalog.views.set(user, datasets.a, {
            columns: [{ name: 'id', type: 'long', nullable: true }],
            reader:  { format: 'csv', delimiter: ',', quote: '"', escape: '"', header: true },
        })).rejects.toBeInstanceOf(BadRequestException);
    });
});
