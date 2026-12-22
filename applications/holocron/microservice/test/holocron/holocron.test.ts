import { once } from 'node:events';
import { PassThrough, Readable } from 'node:stream';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, afterEach, assert, beforeAll, describe, expect, it, vi } from 'vitest';
import { type Dataset, Forge, Foundations, Holocron, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { executeAsGenerationJob } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { CodeWorkspaceService } from '@quarry/code-workspace-microservice';
import { ForgeService } from '@quarry/forge-microservice';
import { HolocronService } from '@quarry/holocron-microservice';
import { KubesService } from '@quarry/kubes-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ForgeJobRunnerService } from '../../src/services/forge-job-runner/forge-job-runner.service';
import { generationJob, HolocronHarness } from '../support/holocron-fixtures';

const MAIN                      = Foundations.MAIN_BRANCH;
const INITIALIZATION_TIMEOUT_MS = 12_000;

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

        try {
            const type = await createObjectType();

            expect(type.initialization).toBe('pending');

            await vi.waitFor(async () => {
                const { objectType } = await harness.objectTypes.get(user, type.rid);

                expect(objectType.initialization).toBe('failed');
                expect(objectType.initializationError).toBeTruthy();
            }, { timeout: INITIALIZATION_TIMEOUT_MS });

            const first = await holocron.objectType.getPipeline(user, type.rid);

            expect(first?.latestVersion).toBe(1);

            await harness.objectTypes.retryInitialization(user, type.rid);

            await vi.waitFor(async () => {
                const { objectType } = await harness.objectTypes.get(user, type.rid);

                expect(objectType.initialization).toBe('initialized');
                expect(objectType.initializationError).toBeNull();
            }, { timeout: INITIALIZATION_TIMEOUT_MS });

            const retried = await holocron.objectType.getPipeline(user, type.rid);

            expect(retried?.latestVersion).toBe(1);
            expect(retried?.mergedDatasetRid).toBe(first?.mergedDatasetRid);
        }
        finally {
            commit.mockRestore();
        }
    });



    function loaderExitsWith(exitCode: number) {

        const messages: string[] = [];

        vi.spyOn(harness.get(KubesService).jobs, 'stream').mockImplementationOnce(async () => {
            const stdin = new PassThrough();

            const exited = once(stdin, 'data').then(async ([data]) => {
                const message = data.toString();

                messages.push(message);

                if (!exitCode) {
                    const handoff = Holocron.GenerationJob.Handoff.parse(JSON.parse(message));

                    await executeAsGenerationJob(handoff.connection, 'select objects.populate_generation_search()');
                }

                return exitCode;
            });

            return {
                stdin,
                lines:  Readable.from([]),
                stderr: Readable.from([]),
                exited,
                close:  vi.fn(),
            };
        });

        return messages;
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



    async function getPublishedRecipe(rid: Ontology.ObjectType.Rid) {

        const forge = harness.get(ForgeService);

        await vi.waitFor(async () => {
            const result = await harness.objectTypes.get(user, rid);

            expect(result.objectType.initialization).toBe('initialized');
        }, { timeout: INITIALIZATION_TIMEOUT_MS });

        const recipe = await forge.recipes.forResource.get(user, rid, [MAIN]);

        assert.isNotNull(recipe);

        return recipe;
    }



    it('keeps a queued generation on its published definition when a replacement is published', async () => {

        const forge      = harness.get(ForgeService);
        const objectType = await createObjectType();
        const recipe     = await getPublishedRecipe(objectType.rid);

        expect(recipe.runtimeConfig).toMatchObject({
            type:            'holocron',
            pipelineVersion: 1,
            objectType: {
                rid:        objectType.rid,
                primaryKey: 'nodeId',
                properties: objectType.properties,
            },
        });

        const { claim, principal, kubesJob } = generationJob(user, objectType);

        const replacement = {
            ...objectType,
            primaryKey: objectType.titleProperty,
        };

        await harness.objectTypes.replace(user, objectType.rid, replacement);

        await vi.waitFor(async () => {
            const latest = await forge.recipes.forResource.get(user, objectType.rid, [MAIN]);

            expect(latest?.runtimeConfig).toMatchObject({
                pipelineVersion: 2,
                objectType:      { primaryKey: 'name' },
            });
        }, { timeout: INITIALIZATION_TIMEOUT_MS });

        const messages = loaderExitsWith(0);

        // Use the published snapshot with the fixture's populated input dataset.
        const queued: Forge.Job.Claim = {
            ...claim,
            recipe: {
                ...claim.recipe,
                runtimeConfig: recipe.runtimeConfig,
            },
        };

        await runner.handle(queued, principal, kubesJob);

        const handoff  = Holocron.GenerationJob.Handoff.parse(JSON.parse(messages[0]));
        const pipeline = await holocron.objectType.getPipeline(user, objectType.rid);

        expect(handoff.properties[objectType.primaryKey].column).toBe('nodeId');
        expect(pipeline).toMatchObject({
            liveVersion:   1,
            latestVersion: 2,
        });

        const { rows } = await sql<{ column_name: string }>`
            select column_name from information_schema.key_column_usage
            where table_schema = 'objects' and table_name = ${handoff.connection.table}
        `.execute(owner);

        expect(rows).toEqual([{ column_name: 'nodeId' }]);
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
