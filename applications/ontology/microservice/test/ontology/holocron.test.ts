import { ForbiddenException } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Dataset, Forge, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { HOLOCRON, HolocronService } from '@quarry/ontology-microservice/services/holocron/holocron.service';
import { TabularIndexRepository } from '@quarry/ontology-microservice/services/holocron/object-database/tabular/tabular-index.repository';
import { OntologyHarness } from '../support/ontology-fixtures';

const MAIN = Foundations.MAIN_BRANCH;

/** Holocron as a generation job's runtime uses it, with the job's token: an object type's next generation opened, committed, aborted. */
describe('Holocron, for index jobs', () => {

    let harness: OntologyHarness;
    let holocron: HolocronService;
    let tabular: TabularIndexRepository;
    let owner: Kysely<unknown>;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let entities: Dataset.Rid;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        holocron = harness.get(HolocronService);
        tabular = harness.get(TabularIndexRepository);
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

    // As a generation job's runtime: the user's token, minted for the job.
    function asJob(jobRid = Forge.Job.createRid()): Principal.User {
        return {
            ...user,
            via:        'forge-job',
            provenance: { type: 'forge-job', buildRid: Forge.Build.createRid(), jobRid },
        };
    }

    function getIndex(objectType: Ontology.ObjectType) {
        return { resourceRid: objectType.rid, branch: MAIN, prefix: 'ot' as const };
    }



    it("opens the next generation as a table of its properties, keyed by its primary key, and hands the job a login to it", async () => {
        const objectType = await createObjectType();
        const job = asJob();

        const connection = await holocron.objectType.openGeneration(job, objectType.rid);
        const open = await tabular.getNextGeneration(HOLOCRON, getIndex(objectType));

        const { rows: columns } = await sql<{ column_name: string; data_type: string }>`
            select column_name, data_type from information_schema.columns
            where table_schema = 'objects' and table_name = ${open.tableName} order by ordinal_position`.execute(owner);
        const { rows: key } = await sql<{ column_name: string }>`
            select column_name from information_schema.key_column_usage
            where table_schema = 'objects' and table_name = ${open.tableName}`.execute(owner);

        expect(connection.table).toBe(open.tableName);
        expect(columns).toEqual([
            { column_name: 'nodeId', data_type: 'text' },
            { column_name: 'name', data_type: 'text' },
            { column_name: 'valuation', data_type: 'double precision' },
        ]);
        expect(key).toEqual([{ column_name: 'nodeId' }]);
        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: null });
    });

    it("commits: the generation is live, built by the token's job — the next open is the generation after it", async () => {
        const objectType = await createObjectType();
        const jobRid = Forge.Job.createRid();
        const job = asJob(jobRid);

        await holocron.objectType.openGeneration(job, objectType.rid);
        await holocron.objectType.commitGeneration(job, objectType.rid, { datasetRid: entities, sequence: 1 as Dataset.Sequence });

        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: { generation: 1, jobRid } });

        const next = await holocron.objectType.openGeneration(job, objectType.rid);

        expect(next.table).toBe((await tabular.getNextGeneration(HOLOCRON, getIndex(objectType))).tableName);
        expect(next.table).toMatch(/_g2$/);
    });

    it('aborts: the open generation is dropped, so the same generation opens again', async () => {
        const objectType = await createObjectType();
        const job = asJob();

        const first = await holocron.objectType.openGeneration(job, objectType.rid);

        await holocron.objectType.abortGeneration(job, objectType.rid);

        expect(await holocron.objectType.getLiveGenerations([objectType.rid], MAIN)).toEqual({ [objectType.rid]: null });

        const again = await holocron.objectType.openGeneration(job, objectType.rid);

        expect(again.table).toBe(first.table);
    });

    it("refuses anyone but a running job: a person's own session can't open a generation", async () => {
        const objectType = await createObjectType();

        await expect(holocron.objectType.openGeneration(user, objectType.rid)).rejects.toBeInstanceOf(ForbiddenException);
    });
});
