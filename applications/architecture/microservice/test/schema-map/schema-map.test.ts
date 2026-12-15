import { ForbiddenException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Architecture } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { ArchitectureHarness } from '../support/architecture-fixtures';

/** The schema map, read from the migrated test database's catalog. */
describe('schema map', () => {

    let harness: ArchitectureHarness;
    let admin: Principal.User;
    let member: Principal.User;
    let schemaMap: Architecture.SchemaMap;

    beforeAll(async () => {
        harness = await ArchitectureHarness.start();
        admin = await harness.createUser('admin');
        member = await harness.createUser('member');
        schemaMap = await harness.schemaMap.get(admin);
    });

    afterAll(async () => {
        await harness.stop();
    });

    const findReference = (kind: Architecture.SchemaMap.Reference.Kind, from: string, to: string) =>
        schemaMap.references.find((reference) =>
            reference.kind === kind &&
            `${reference.from.table}.${reference.from.column}` === from &&
            `${reference.to.table}.${reference.to.column}` === to);

    it('has every table with its columns, and no migration history', () => {
        expect(schemaMap.tables['library.resource']).toMatchObject({
            schema:              'library',
            hasRowLevelSecurity: true,
            isAudited:           true,
        });
        expect(schemaMap.tables['datasets.dataset'].columns).toContainEqual({
            name:         'rid',
            type:         'dataset_rid',
            isPrimaryKey: true,
            isNullable:   false,
        });
        expect(Object.keys(schemaMap.tables).filter((name) => name.includes('kysely'))).toEqual([]);
    });

    it('tells subtypes of library resources from other foreign keys', () => {
        expect(findReference('subtype', 'datasets.dataset.rid', 'library.resource.rid')).toBeDefined();
        expect(findReference('foreign-key', 'data_connection.source.credential_rid', 'library.resource.rid')).toBeDefined();
    });

    it('points a column held to a RID type at that type\'s table', () => {
        expect(findReference('rid', 'data_connection.source.credential_rid', 'keychain.credential.rid')).toBeDefined();
        expect(findReference('rid', 'ontology_storage.generation.job_rid', 'forge.job.rid')).toBeDefined();
    });

    it('draws no RID reference where a foreign key already points', () => {
        expect(findReference('foreign-key', 'catalog.head.target_rid', 'library.resource.rid')).toBeDefined();
        expect(findReference('rid', 'catalog.head.target_rid', 'library.resource.rid')).toBeUndefined();
    });

    it('is for workspace admins only', async () => {
        await expect(harness.schemaMap.get(member)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('is served over HTTP', async () => {
        const response = await Architecture.API.SchemaMap.get(await harness.getApi(admin));

        expect(Object.keys(response.schemaMap.tables)).toContain('forge.recipe_input');
    });
});
