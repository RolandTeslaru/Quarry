import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Dataset, Forge, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CodeWorkspaceService } from '@quarry/code-workspace-microservice';
import { HolocronService } from '@quarry/holocron-microservice';
import { asJob, HolocronHarness } from '../support/holocron-fixtures';

const MAIN = Foundations.MAIN_BRANCH;

/** Holocron as a generation job's runtime uses it, with the job's token: an object type's next generation opened, committed, aborted. */
describe('Holocron, for index jobs', () => {

    let harness: HolocronHarness;
    let holocron: HolocronService;
    let owner: Kysely<unknown>;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let entities: Dataset.Rid;

    beforeAll(async () => {
        harness = await HolocronHarness.start();
        holocron = harness.get(HolocronService);
        owner = new Kysely<unknown>({ dialect: new PostgresDialect({ pool: new Pool({ connectionString: process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL, max: 1 }) }) });
        user = await harness.createUser();
        projectRid = await harness.createProject(user);
        entities = await harness.createDataset(user, projectRid, 'entities', 'node_id,name,valuation\ne1,Acme,1.5\ne2,Globex,2.5\n');
    });

    afterAll(async () => {
        await owner.destroy();
        await harness.stop();
    });

    async function createObjectType(): Promise<Ontology.ObjectType> {
        const apiName = `OffshoreEntity${Math.floor(Math.random() * 1e9)}`;
        const { objectType } = await harness.objectTypes.create(user, Ontology.API.ObjectType.Create.Request.parse({
            parentRid:         projectRid,
            name:              apiName,
            description:       null,
            apiName,
            pluralDisplayName: 'Offshore Entities',
            ui:                { icon: 'office', color: 'blue' },
            backingDatasetRid: entities,
            primaryKey:        'nodeId',
            titleProperty:     'name',
            properties: {
                nodeId:    { displayName: 'Node ID', description: null, type: 'string', column: 'node_id' },
                name:      { displayName: 'Name', description: null, type: 'string', column: 'name' },
                valuation: { displayName: 'Valuation', description: null, type: 'double', column: 'valuation' },
            },
        }));

        return objectType;
    }

    it('keeps a failed definition and resumes the same first pipeline on retry', async () => {
        const workspaces = harness.get(CodeWorkspaceService);
        const commit     = vi.spyOn(workspaces, 'commitFiles').mockRejectedValueOnce(new Error('Workspace unavailable'));
        const timeout    = 12_000;

        try {
            const type = await createObjectType();

            expect(type.initialization).toBe('pending');

            await vi.waitFor(async () => {
                const { objectType } = await harness.objectTypes.get(user, type.rid);

                expect(objectType.initialization).toBe('failed');
                expect(objectType.initializationError).toBeTruthy();
            }, { timeout });

            const first = await holocron.objectType.getPipeline(user, type.rid);

            expect(first?.latestVersion).toBe(1);

            await harness.objectTypes.retryInitialization(user, type.rid);

            await vi.waitFor(async () => {
                const { objectType } = await harness.objectTypes.get(user, type.rid);

                expect(objectType.initialization).toBe('initialized');
                expect(objectType.initializationError).toBeNull();
            }, { timeout });

            const retried = await holocron.objectType.getPipeline(user, type.rid);

            expect(retried?.latestVersion).toBe(1);
            expect(retried?.mergedDatasetRid).toBe(first?.mergedDatasetRid);
        }
        finally {
            commit.mockRestore();
        }
    });



    it("opens the next generation as a table of its properties, keyed by its primary key, and hands the job a login to it and a lease", async () => {
        const objectType = await createObjectType();
        const job = asJob(user);

        const connection = await holocron.objectType.openGeneration(job, objectType.rid);

        const { rows: columns } = await sql<{ column_name: string; data_type: string }>`
            select column_name, data_type from information_schema.columns
            where table_schema = 'objects' and table_name = ${connection.table} order by ordinal_position`.execute(owner);
        const { rows: key } = await sql<{ column_name: string }>`
            select column_name from information_schema.key_column_usage
            where table_schema = 'objects' and table_name = ${connection.table}`.execute(owner);

        expect(connection.table).toMatch(/^ot_[0-9a-f]{32}_g1$/);
        expect(connection.lease).toMatch(/^[0-9a-f-]{36}$/);
        expect(columns).toEqual([
            { column_name: 'nodeId', data_type: 'text' },
            { column_name: 'name', data_type: 'text' },
            { column_name: 'valuation', data_type: 'double precision' },
        ]);
        expect(key).toEqual([{ column_name: 'nodeId' }]);
        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: null });
    });

    it("commits with its lease: the generation is live, built by the token's job — the next open is the generation after it", async () => {
        const objectType = await createObjectType();
        const jobRid = Forge.Job.createRid();
        const job = asJob(user, jobRid);

        const { lease } = await holocron.objectType.openGeneration(job, objectType.rid);
        await holocron.objectType.commitGeneration(job, objectType.rid, { lease, source: { datasetRid: entities, sequence: 1 as Dataset.Sequence } });

        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: { generation: 1, jobRid } });

        const next = await holocron.objectType.openGeneration(job, objectType.rid);

        expect(next.table).toMatch(/_g2$/);
    });

    it('aborts with its lease: the open generation is dropped, its number never used again, and a second abort is refused', async () => {
        const objectType = await createObjectType();
        const job = asJob(user);

        const first = await holocron.objectType.openGeneration(job, objectType.rid);

        await holocron.objectType.abortGeneration(job, objectType.rid, first.lease);

        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: null });
        await expect(holocron.objectType.abortGeneration(job, objectType.rid, first.lease)).rejects.toBeInstanceOf(ConflictException);

        const again = await holocron.objectType.openGeneration(job, objectType.rid);

        expect(first.table).toMatch(/_g1$/);
        expect(again.table).toMatch(/_g2$/);
    });

    it("refuses anyone but a running job: a person's own session can't open a generation", async () => {
        const objectType = await createObjectType();

        await expect(holocron.objectType.openGeneration(user, objectType.rid)).rejects.toBeInstanceOf(ForbiddenException);
    });
});
