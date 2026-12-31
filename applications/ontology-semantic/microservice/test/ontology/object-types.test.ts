import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { Dataset, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { OutboxRepository } from '@quarry/platform-kernel/infra/durable/outbox/outbox.repository';
import { OntologyHarness } from '../support/ontology-fixtures';

type Changes = Partial<z.input<typeof Ontology.API.ObjectType.Create.Request>>;

/** Object types (docs/design/ontology.md §4, §6): created from a dataset, checked against its schema when saved, read with mapping states. */
describe('object types', () => {

    let harness: OntologyHarness;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let entities: Dataset.Rid;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        user = await harness.createUser();
        projectRid = await harness.createProject(user);
        entities = await harness.createDataset(user, projectRid, 'entities', 'node_id,name,valuation\ne1,Acme,1.5\ne2,Globex,2.5\n');
    });

    afterAll(async () => {
        await harness.stop();
    });

    /**
     * An Offshore Entity on `entities`, with whatever the test changes — its name and API name its own: both are unique.
     * Parsed, as the controller would.
     */
    function request(changes: Changes = {}): Ontology.API.ObjectType.Create.Request {
        const apiName = `OffshoreEntity${Math.floor(Math.random() * 1e9)}`;

        return Ontology.API.ObjectType.Create.Request.parse({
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
                valuation: { displayName: 'Valuation', description: 'In millions', type: 'double', column: 'valuation' },
            },
            ...changes,
        });
    }

    it('is created from a dataset in the default ontology: a library resource, its properties in order, every mapping ok', async () => {
        const created = request();
        const { objectType, mappingHealth } = await harness.objectTypes.create(user, created);

        expect(objectType).toMatchObject({ type: 'object-type', name: created.name, parentRid: projectRid, ontologyRid: Ontology.DEFAULT_RID, backingDatasetRid: entities });
        expect(Object.keys(objectType.properties)).toEqual(['nodeId', 'name', 'valuation']);
        expect(mappingHealth).toEqual({ nodeId: 'ok', name: 'ok', valuation: 'ok' });
        expect(await harness.objectTypes.get(user, objectType.rid)).toEqual({ objectType, mappingHealth });
    });



    it('filters by dataset before paging and reads specific object type metadata by RID', async () => {
        const api = await harness.getApi(user);
        const a   = await harness.objectTypes.create(user, request());
        const b   = await harness.objectTypes.create(user, request());

        const filter = {
            backingDatasetRid: entities,
            limit:             1,
        };

        const first  = await Ontology.API.ObjectType.list(api, filter);
        const second = await Ontology.API.ObjectType.list(api, {
            ...filter,
            offset: 1,
        });
        const other = await Ontology.API.ObjectType.list(api, {
            ...filter,
            backingDatasetRid: Dataset.createRid(),
        });

        expect(first.nextOffset).toBe(1);
        expect(second.nextOffset).toBeNull();
        expect(other.objectTypes).toEqual([]);

        const rids = [a.objectType.rid, b.objectType.rid];

        const { objectTypes } = await Ontology.API.ObjectType.Meta.getMany(api, { rids });

        expect(Object.keys(objectTypes).sort()).toEqual(rids.sort());
    });



    it('rolls back the definition when recording the creation event fails', async () => {
        const definition = request();
        const outbox     = harness.get(OutboxRepository);
        const failure    = new Error('Failed to publish');

        const publish = vi.spyOn(outbox, 'publish').mockRejectedValueOnce(failure);

        try {
            await expect(harness.objectTypes.create(user, definition)).rejects.toThrow(failure);
        }
        finally {
            publish.mockRestore();
        }

        expect(await harness.countRows('ontology.object_type', 'api_name', definition.apiName)).toBe(0);
        expect(await harness.countRows('library.resource', 'name', definition.name)).toBe(0);
    });



    it('only writers can retry failed setup, and replacing a definition keeps its initialization state', async () => {
        const definition     = request();
        const { objectType } = await harness.objectTypes.create(user, definition);
        const { rid }        = objectType;

        expect(objectType.initialization).toBe('pending');
        expect(await harness.countRows('durable.outbox', 'job_id', rid)).toBe(1);
        await expect(harness.objectTypes.retryInitialization(user, rid)).rejects.toBeInstanceOf(ConflictException);

        const service = Principal.SELF('holocron');
        const viewer  = await harness.createUser('member');

        await harness.grant(user, projectRid, viewer, 'viewer');
        await harness.objectTypes.finishInitialization(service, rid, 'Setup failed');
        await expect(harness.objectTypes.retryInitialization(viewer, rid)).rejects.toBeInstanceOf(ForbiddenException);

        const failed = await harness.objectTypes.replace(user, rid, definition);

        expect(failed.objectType.initialization).toBe('failed');
        expect(failed.objectType.initializationError).toBe('Setup failed');

        const api     = await harness.getApi(user);
        const retried = await Ontology.API.ObjectType.retryInitialization(api, rid);

        expect(retried.objectType.initialization).toBe('pending');
        expect(retried.objectType.initializationError).toBeNull();

        await harness.objectTypes.finishInitialization(service, rid, null);

        const saved = await harness.objectTypes.replace(user, rid, definition);

        expect(saved.objectType.initialization).toBe('initialized');
        await expect(harness.objectTypes.retryInitialization(user, rid)).rejects.toBeInstanceOf(ConflictException);
    });



    it('declares its lineage: its backing dataset → it', async () => {
        const { objectType } = await harness.objectTypes.create(user, request());
        const { edges } = await harness.library.lineage.getUpstream(user, objectType.rid, Foundations.MAIN_BRANCH);

        expect(edges).toMatchObject([{ upstreamRid: entities, downstreamRid: objectType.rid, declaredByRid: objectType.rid }]);
    });

    it("refuses a definition that doesn't fit the dataset, naming each problem", async () => {
        const properties = {
            nodeId:    { displayName: 'Node ID', description: null, type: 'string' as const, column: 'node_id' },
            name:      { displayName: 'Name', description: null, type: 'long' as const, column: 'name' },
            address:   { displayName: 'Address', description: null, type: 'string' as const, column: 'address' },
            valuation: { displayName: 'Valuation', description: null, type: 'double' as const, column: 'valuation' },
        };

        const refused = harness.objectTypes.create(user, request({ properties, primaryKey: 'valuation', titleProperty: 'headline' }));

        await expect(refused).rejects.toBeInstanceOf(BadRequestException);
        await expect(refused).rejects.toThrow(/name: column name isn't a long.*address: the backing dataset has no column address.*primary key valuation is a double.*title headline isn't one of its properties/);
    });

    it('refuses a dataset with no columns yet', async () => {
        const empty = await harness.createDataset(user, projectRid, 'empty', null);

        await expect(harness.objectTypes.create(user, request({ backingDatasetRid: empty }))).rejects.toThrow(/has no columns/);
    });

    it('takes an API name once per ontology', async () => {
        const first = request();

        await harness.objectTypes.create(user, first);

        await expect(harness.objectTypes.create(user, request({ apiName: first.apiName, name: `${first.name} again` }))).rejects.toBeInstanceOf(ConflictException);
    });

    it("reads its mappingHealth against the dataset's schema now: a dropped column is missing, a retyped one incompatible", async () => {
        const dataset = await harness.createDataset(user, projectRid, 'changing', 'node_id,name,valuation\ne1,Acme,1.5\n');
        const { objectType } = await harness.objectTypes.create(user, request({ backingDatasetRid: dataset }));

        await harness.upload(user, dataset, 'node_id,valuation\ne1,high\n');

        // Snapshots keep the types of surviving columns until a new view is applied.
        const api        = await harness.getApi(user);
        const { schema } = await Dataset.API.detectSchema(api, dataset);

        await Dataset.API.setSchema(api, dataset, { schema });

        expect((await harness.objectTypes.get(user, objectType.rid)).mappingHealth).toEqual({ nodeId: 'ok', name: 'missing-column', valuation: 'incompatible-type' });
    });

    it('reads every mapping as missing once its backing dataset is trashed', async () => {
        const dataset = await harness.createDataset(user, projectRid, 'trashed', 'node_id,name,valuation\ne1,Acme,1.5\n');
        const { objectType } = await harness.objectTypes.create(user, request({ backingDatasetRid: dataset }));

        await harness.trash(user, dataset);

        expect((await harness.objectTypes.get(user, objectType.rid)).mappingHealth).toEqual({ nodeId: 'missing-column', name: 'missing-column', valuation: 'missing-column' });
    });

    it('is replaced whole, checked again, with its lineage redeclared for a new backing dataset', async () => {
        const { objectType } = await harness.objectTypes.create(user, request());
        const officers = await harness.createDataset(user, projectRid, 'officers', 'node_id,name\no1,Ada\n');

        const { objectType: replaced, mappingHealth } = await harness.objectTypes.replace(user, objectType.rid, request({
            apiName:           objectType.apiName,
            backingDatasetRid: officers,
            properties: {
                nodeId: { displayName: 'Node ID', description: null, type: 'string', column: 'node_id' },
                name:   { displayName: 'Name', description: null, type: 'string', column: 'name' },
            },
        }));

        expect(replaced).toMatchObject({ rid: objectType.rid, backingDatasetRid: officers });
        expect(mappingHealth).toEqual({ nodeId: 'ok', name: 'ok' });
        expect((await harness.library.lineage.getUpstream(user, objectType.rid, Foundations.MAIN_BRANCH)).edges).toMatchObject([{ upstreamRid: officers }]);

        await expect(harness.objectTypes.replace(user, objectType.rid, request({ apiName: objectType.apiName, titleProperty: 'nope' }))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is hidden from someone with no access, and read-only to a viewer', async () => {
        const { objectType } = await harness.objectTypes.create(user, request());
        const stranger = await harness.createUser('member');
        const viewer = await harness.createUser('member');

        await harness.grant(user, projectRid, viewer, 'viewer');

        await expect(harness.objectTypes.get(stranger, objectType.rid)).rejects.toBeInstanceOf(NotFoundException);
        expect((await harness.objectTypes.get(viewer, objectType.rid)).objectType.rid).toBe(objectType.rid);
        await expect(harness.objectTypes.replace(viewer, objectType.rid, request({ apiName: objectType.apiName }))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('is listed by name with every object type its reader can see, and not to someone with no access', async () => {
        const { objectType } = await harness.objectTypes.create(user, request());
        const stranger = await harness.createUser('member');

        const listed = await harness.objectTypes.getAll(user);
        const names = listed.map((type) => type.name);

        expect(listed.map((type) => type.rid)).toContain(objectType.rid);
        expect(names).toEqual([...names].sort());
        expect(await harness.objectTypes.getAll(stranger)).toEqual([]);
    });

    it('is created and read through the main server, as browsers do', async () => {
        const api = await harness.getApi(user);
        const created = await Ontology.API.ObjectType.create(api, request());

        expect((await Ontology.API.ObjectType.get(api, created.objectType.rid)).objectType).toEqual(created.objectType);
    });
});
