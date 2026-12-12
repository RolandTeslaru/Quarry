import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Catalog, Foundations } from '@quarry/shared/domain';
import { CatalogService } from '@quarry/platform-kernel/services/Catalog/catalog.service';
import { ProjectService } from '@quarry/platform-kernel/services/Library/services/project/project.service';
import { MainServerHarness } from '../support/main-server-fixtures';



describe('Catalog resource versions', () => {

    let harness: MainServerHarness;

    beforeAll(async () => {
        harness = await MainServerHarness.start();
    });

    afterAll(async () => {
        await harness.stop();
    });



    it('versions files of different formats without a dataset or a tabular view', async () => {

        const user    = await harness.createUser();
        const catalog = harness.get(CatalogService);
        const project = await harness.get(ProjectService).create(user, {
            name:        'Files',
            description: null,
        });

        const head = await catalog.createHead(user, project.rid);

        expect(head.targetRid).toBe(project.rid);
        expect(head.lastSequence).toBe(0);

        const transaction = await catalog.transactions.open(user, project.rid, 'snapshot', { type: 'user-api' });

        await catalog.transactions.registerFile(user, project.rid, transaction.rid, 'index.csv', {
            key:    Catalog.getStorageKey(project.rid, transaction.rid, 'index.csv'),
            format: 'csv',
            bytes:  12,
        });
        await catalog.transactions.registerFile(user, project.rid, transaction.rid, 'source.json', {
            key:    Catalog.getStorageKey(project.rid, transaction.rid, 'source.json'),
            format: 'json',
            bytes:  35,
        });

        const [committed] = await catalog.transactions.commitMany(user, { [project.rid]: transaction.rid });
        const version     = await catalog.transactions.getVersionFiles(user, project.rid, Foundations.MAIN_BRANCH);

        expect(committed.targetRid).toBe(project.rid);
        expect(committed.sequence).toBe(1);
        expect(version.sequence).toBe(1);
        expect(version.files.map(file => file.logicalPath).sort()).toEqual(['index.csv', 'source.json']);
        expect(version).not.toHaveProperty('schema');
        expect(version).not.toHaveProperty('rowCount');
    });
});
