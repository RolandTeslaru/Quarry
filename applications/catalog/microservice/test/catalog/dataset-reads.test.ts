import { Readable } from 'node:stream';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Dataset } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogHarness } from '../support/catalog-fixtures';

/** What a dataset's page reads about it beyond its rows: the latest version's transaction, and each column's nulls and distinct values. */
describe('a dataset\'s page reads', () => {

    let harness: CatalogHarness;
    let user: Principal.User;

    beforeAll(async () => {
        harness = await CatalogHarness.start();
        user = await harness.createUser();
    });

    afterAll(async () => {
        await harness.stop();
    });

    /** A CSV upload; an appended file needs a name of its own. */
    function csv(filename: string, text: string) {
        return { filename, stream: Readable.from([text]) };
    }

    it('the latest transaction: none before the first commit, then the newest — its type, who and how', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        expect(await harness.catalog.datasets.getLatestTransaction(user, datasets.a)).toBeNull();

        await harness.catalog.upload(user, datasets.a, 'snapshot', csv('part-0.csv', 'n\n1\n'));
        await harness.catalog.upload(user, datasets.a, 'append', csv('part-1.csv', 'n\n2\n'));

        expect(await harness.catalog.datasets.getLatestTransaction(user, datasets.a)).toMatchObject({
            type:      'append',
            status:    'committed',
            sequence:  2,
            startedBy: user.userRid,
        });
    });

    it('rejects a future sequence before the first commit and after a snapshot', async () => {

        const { datasets } = await harness.createDatasets(user, ['orders']);
        const first        = Dataset.Sequence.parse(1);
        const second       = Dataset.Sequence.parse(2);

        await expect(harness.catalog.datasets.open(user, datasets.orders, 'mcp', first))
            .rejects.toBeInstanceOf(NotFoundException);

        await harness.catalog.upload(user, datasets.orders, 'snapshot', csv('orders.csv', 'id\n1\n'));

        await expect(harness.catalog.datasets.getVersion(user, datasets.orders, second))
            .rejects.toBeInstanceOf(NotFoundException);
        await expect(harness.catalog.datasets.preview(user, datasets.orders, 10, second))
            .rejects.toBeInstanceOf(NotFoundException);
    });

    it('reads an earlier snapshot after a newer commit replaces the same file', async () => {

        const { datasets } = await harness.createDatasets(user, ['orders']);
        const first        = Dataset.Sequence.parse(1);

        await harness.catalog.upload(user, datasets.orders, 'snapshot', csv('orders.csv', 'id,country\n1,PAN\n'));
        await harness.catalog.upload(user, datasets.orders, 'snapshot', csv('orders.csv', 'id,country\n2,HKG\n3,GBR\n'));

        const selected = await harness.catalog.datasets.open(user, datasets.orders, 'mcp', first);
        const latest   = await harness.catalog.datasets.open(user, datasets.orders, 'mcp');

        expect(selected.version.sequence).toBe(1);
        expect(latest.version.sequence).toBe(2);

        const preview = await harness.catalog.datasets.preview(user, datasets.orders, 10, first);
        const file    = await harness.catalog.datasets.previewFile(user, datasets.orders, 'orders.csv', 10, first);
        const stats   = await harness.catalog.datasets.getColumnStats(user, datasets.orders, first);

        expect(preview.rows.map(row => row[1])).toEqual(['PAN']);
        expect(file).toMatchObject({ rows: [[expect.anything(), 'PAN']] });
        expect(stats.rowCount).toBe(1);
    });

    it('column stats over every file: rows, nulls and distinct values per column', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        await harness.catalog.upload(user, datasets.a, 'snapshot', csv('part-0.csv', 'id,country\n1,PAN\n2,\n3,PAN\n'));
        await harness.catalog.upload(user, datasets.a, 'append', csv('part-1.csv', 'id,country\n4,HKG\n'));

        expect(await harness.catalog.datasets.getColumnStats(user, datasets.a)).toEqual({
            sequence: 2,
            rowCount: 4,
            columns:  {
                id:      { nullCount: 0, distinctCount: 4 },
                country: { nullCount: 1, distinctCount: 2 },
            },
        });
    });

    it('column stats before any data: no rows, no columns', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);

        expect(await harness.catalog.datasets.getColumnStats(user, datasets.a)).toEqual({ sequence: 0, rowCount: 0, columns: {} });
    });

    it('a preview with a draft schema reads the files that way, commits nothing — and names why when they don\'t read', async () => {
        const { datasets } = await harness.createDatasets(user, ['a']);
        const schema = await harness.catalog.upload(user, datasets.a, 'snapshot', csv('part-0.csv', 'id,role\n1,"owner, director"\n'));

        if (!schema)
            throw new Error('A CSV upload has a schema');

        const asText = { ...schema, columns: [{ name: 'id', type: 'string' as const, nullable: true }, schema.columns[1]] };

        expect(await harness.catalog.views.preview(user, datasets.a, asText, 10)).toEqual({ schema: asText, rows: [['1', 'owner, director']] });

        const unquoted = { ...schema, reader: { ...schema.reader, quote: '', escape: '' } };

        await expect(harness.catalog.views.preview(user, datasets.a, unquoted, 10)).rejects.toBeInstanceOf(BadRequestException);
        expect((await harness.catalog.datasets.getLatestTransaction(user, datasets.a))?.sequence).toBe(1);
    });
});
