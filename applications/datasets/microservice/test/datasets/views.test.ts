import { Readable } from 'node:stream';
import { BadRequestException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { DatasetHarness } from '../support/dataset-fixtures';

/**
 * Views: how a dataset reads from one of its versions on. A view holds until a later one replaces it, and a schema
 * change never makes a transaction. The view a commit brings is decided by its files' columns, by name:
 *
 *   a snapshot      may change anything: different columns bring a new view, each kept column keeping its type
 *   an append       may only add: new columns bring a view adding them; anything else is refused
 *   no view yet     Parquet and a person's CSV get a first view, detected; other files stay raw
 */
describe('views', () => {

    let harness: DatasetHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await DatasetHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    function file(filename: string, text: string) {
        return { filename, stream: Readable.from([text]) };
    }

    async function getVersion(datasetRid: Dataset.Rid, sequence?: Dataset.Sequence) {
        return harness.datasets.getVersion(user, datasetRid, sequence);
    }

    function getNames(schema: Dataset.TabularSchema | null): string[] {
        return (schema?.columns ?? []).map((column) => column.name);
    }

    function getTypes(schema: Dataset.TabularSchema | null): Record<string, string> {
        return Object.fromEntries((schema?.columns ?? []).map((column) => [column.name, column.type]));
    }

    it('applying a schema makes no transaction: the latest version reads with it, still the same version', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('events.jsonl', '{"id":1,"type":"signup"}\n'));

        expect((await getVersion(datasets.a)).schema).toBeNull();

        const sequence = await harness.datasets.views.set(user, datasets.a, {
            columns: [{ name: 'id', type: 'long', nullable: true }, { name: 'type', type: 'string', nullable: true }],
            reader:  { format: 'json' },
        });

        const version = await getVersion(datasets.a);
        const latest  = await harness.datasets.getLatestTransaction(user, datasets.a);

        expect(sequence).toBe(1);
        expect(version.sequence).toBe(1);
        expect(getNames(version.schema)).toEqual(['id', 'type']);
        expect(latest?.provenance.type).toBe('user-upload');
    });

    it('a person\'s CSV gets a first view, detected; raw JSON stays raw, appends included', async () => {
        const { datasets } = await harness.createDatasets(user, ['csv', 'json']);

        await harness.datasets.upload(user, datasets.csv, 'snapshot', file('orders.csv', 'id,status\n1,open\n'));
        await harness.datasets.upload(user, datasets.json, 'snapshot', file('a.jsonl', '{"id":1}\n'));
        await harness.datasets.upload(user, datasets.json, 'append', file('b.jsonl', '{"id":2,"extra":true}\n'));

        expect(getNames((await getVersion(datasets.csv)).schema)).toEqual(['id', 'status']);
        expect((await getVersion(datasets.json)).schema).toBeNull();
    });

    it('removing the schema: raw from that version on, the versions before it keep theirs', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n1,open\n'));
        await harness.datasets.upload(user, datasets.a, 'append', file('part-1.csv', 'id,status\n2,open\n'));

        expect(await harness.datasets.views.remove(user, datasets.a)).toBe(2);

        expect((await getVersion(datasets.a)).schema).toBeNull();
        expect(getNames((await getVersion(datasets.a, 1 as Dataset.Sequence)).schema)).toEqual(['id', 'status']);
    });

    it('a snapshot with the same columns keeps the view, and the types a person chose', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n1,open\n'));

        const detected = (await getVersion(datasets.a)).schema!;

        await harness.datasets.views.set(user, datasets.a, {
            ...detected,
            columns: detected.columns.map((column) => ({ ...column, type: 'string' as const })),
        });

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n7,shipped\n'));

        const version = await getVersion(datasets.a);

        expect(version.sequence).toBe(2);
        expect(getTypes(version.schema)).toEqual({ id: 'string', status: 'string' });
    });

    it('a snapshot with other columns brings a new view: kept columns keep their types, earlier versions keep theirs', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n1,open\n'));

        const detected = (await getVersion(datasets.a)).schema!;

        await harness.datasets.views.set(user, datasets.a, {
            ...detected,
            columns: detected.columns.map((column) => ({ ...column, type: 'string' as const })),
        });

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,region,total\n1,EU,10\n'));

        const now    = await getVersion(datasets.a);
        const before = await getVersion(datasets.a, 1 as Dataset.Sequence);

        expect(getNames(now.schema)).toEqual(['id', 'region', 'total']);
        expect(getTypes(now.schema).id).toBe('string');
        expect(getNames(before.schema)).toEqual(['id', 'status']);
    });

    it('an append adding a column brings a view adding it: older files read it as null', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n1,open\n2,shipped\n'));
        await harness.datasets.upload(user, datasets.a, 'append', file('part-1.csv', 'id,status,region\n3,open,EU\n'));

        const version = await getVersion(datasets.a);
        const preview = await harness.datasets.preview(user, datasets.a, {
            limit:  10,
            offset: 0,
        });

        expect(getNames(version.schema)).toEqual(['id', 'status', 'region']);
        expect(getNames((await getVersion(datasets.a, 1 as Dataset.Sequence)).schema)).toEqual(['id', 'status']);
        expect(preview.rows.map((row) => row[2]).sort()).toEqual(['EU', null, null]);
    });

    it('an append losing a column is refused: 400 naming it, and nothing commits', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n1,open\n'));

        await expect(harness.datasets.upload(user, datasets.a, 'append', file('part-1.csv', 'id\n2\n')))
            .rejects.toThrow(/status gone/);

        expect((await getVersion(datasets.a)).sequence).toBe(1);
    });

    it('an append reordering CSV columns is refused: they\'re read by position', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.datasets.upload(user, datasets.a, 'snapshot', file('part-0.csv', 'id,status\n1,open\n'));

        await expect(harness.datasets.upload(user, datasets.a, 'append', file('part-1.csv', 'status,id\nopen,2\n')))
            .rejects.toBeInstanceOf(BadRequestException);

        expect((await getVersion(datasets.a)).sequence).toBe(1);
    });
});
