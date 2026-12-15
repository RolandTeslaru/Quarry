import { PassThrough, Readable } from 'node:stream';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Dataset, Forge, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { CodeWorkspaceService } from '@quarry/code-workspace-microservice';
import { HolocronService } from '@quarry/holocron-microservice';
import { KubesService } from '@quarry/kubes-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ForgeJobRunnerService } from '../../src/services/forge-job-runner/forge-job-runner.service';
import { generationJob, HolocronHarness } from '../support/holocron-fixtures';

const MAIN = Foundations.MAIN_BRANCH;

describe('Holocron, for index jobs', () => {

    let harness:    HolocronHarness;
    let holocron:   HolocronService;
    let storage:    OntologyStorageService;
    let runner:     ForgeJobRunnerService;
    let owner:      Kysely<unknown>;
    let user:       Principal.User;
    let projectRid: Library.Project.Rid;
    let entities:   Dataset.Rid;

    beforeAll(async () => {
        harness  = await HolocronHarness.start();
        holocron = harness.get(HolocronService);
        storage  = harness.get(OntologyStorageService);
        runner   = harness.get(ForgeJobRunnerService);

        const pool = new Pool({
            connectionString: process.env.HOLOCRON_TABULAR_INDEX_MIGRATION_URL,
            max:              1,
        });

        owner = new Kysely<unknown>({ dialect: new PostgresDialect({ pool }) });

        user       = await harness.createUser();
        projectRid = await harness.createProject(user);
        entities   = await harness.createDataset(
            user,
            projectRid,
            'entities',
            'node_id,name,valuation\ne1,Acme,1.5\ne2,Globex,2.5\n',
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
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



    function loaderExitsWith(exitCode: number) {
        vi.spyOn(harness.get(KubesService).jobs, 'stream').mockResolvedValueOnce({
            stdin:  new PassThrough(),
            lines:  Readable.from([]),
            stderr: Readable.from([]),
            exited: Promise.resolve(exitCode),
            close:  vi.fn(),
        });
    }



    it('opens a table with the properties and primary key of its object type', async () => {
        const objectType = await createObjectType();
        const connection = await storage.generations.open(objectType, Forge.Job.createRid(), vi.fn());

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



    it('promotes the generation built by the job after the loader succeeds', async () => {
        const objectType = await createObjectType();
        const { claim, principal, kubesJob } = generationJob(user, objectType);

        loaderExitsWith(0);

        const result = await runner.handle(claim, principal, kubesJob);
        const live   = await storage.generations.getLive([objectType.rid], MAIN);

        expect(result.status).toBe('succeeded');
        expect(live[objectType.rid]).toEqual({
            generation: 1,
            jobRid:     claim.job.rid,
        });

        const next = await storage.generations.open(objectType, Forge.Job.createRid(), vi.fn());

        expect(next.table).toMatch(/_g2$/);
    });



    it('rejects a second abort and never reuses the aborted generation number', async () => {
        const objectType = await createObjectType();
        const jobRid     = Forge.Job.createRid();

        const first = await storage.generations.open(objectType, jobRid, vi.fn());

        await storage.generations.abort(objectType.rid, first.lease);

        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: null });
        await expect(storage.generations.abort(objectType.rid, first.lease)).rejects.toBeInstanceOf(ConflictException);

        const again = await storage.generations.open(objectType, jobRid, vi.fn());

        expect(first.table).toMatch(/_g1$/);
        expect(again.table).toMatch(/_g2$/);
    });



    it('aborts the open generation when the loader exits unsuccessfully', async () => {
        const objectType = await createObjectType();
        const { claim, principal, kubesJob } = generationJob(user, objectType);

        loaderExitsWith(1);

        const result = await runner.handle(claim, principal, kubesJob);
        const live   = await storage.generations.getLive([objectType.rid], MAIN);

        expect(result.status).toBe('failed');
        expect(live[objectType.rid]).toBeNull();

        const replace = vi.fn();
        const next    = await storage.generations.open(objectType, claim.job.rid, replace);

        expect(replace).not.toHaveBeenCalled();
        expect(next.table).toMatch(/_g2$/);
    });



    it("refuses a person's own session before opening a generation", async () => {
        const objectType = await createObjectType();
        const { claim, kubesJob } = generationJob(user, objectType);

        await expect(runner.handle(claim, user, kubesJob)).rejects.toBeInstanceOf(ForbiddenException);
    });
});
