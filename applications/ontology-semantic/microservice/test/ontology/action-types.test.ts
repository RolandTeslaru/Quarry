import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { type Dataset, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { OntologyHarness } from '../support/ontology-fixtures';

import API = Ontology.API.ActionType;

type Changes = Partial<z.input<typeof API.Create.Request>>;


// Action types: an object type's ways to change its objects, checked against it when saved.
describe('action types', () => {

    let harness: OntologyHarness;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let entities: Dataset.Rid;
    let objectType: Ontology.ObjectType;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        user = await harness.createUser();
        projectRid = await harness.createProject(user);
        entities = await harness.createDataset(user, projectRid, 'entities', 'node_id,name,valuation\ne1,Acme,1.5\n');

        const created = await harness.objectTypes.create(user, Ontology.API.ObjectType.Create.Request.parse({
            parentRid:         projectRid,
            name:              'Offshore Entity',
            description:       null,
            apiName:           'OffshoreEntity',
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

        objectType = created.objectType;
    });

    afterAll(async () => {
        await harness.stop();
    });



    // "Create Offshore Entity": a generated primary key, the name and valuation from the form. Its names are its own.
    // Parsed, as the controller would.
    function request(changes: Changes = {}): API.Create.Request {

        const apiName = `createEntity${Math.floor(Math.random() * 1e9)}`;

        return API.Create.Request.parse({
            parentRid:     projectRid,
            name:          apiName,
            description:   null,
            apiName,
            ui:            { icon: 'send-message', color: 'blue' },
            parameters: {
                name:      { displayName: 'Name', description: null, type: 'string', required: true },
                valuation: { displayName: 'Valuation', description: null, type: 'double', required: false },
            },
            effects: [{
                kind: 'create',
                objectTypeRid: objectType.rid,
                mappings: {
                    nodeId:    { from: 'generated' },
                    name:      { from: 'parameter', parameter: 'name' },
                    valuation: { from: 'parameter', parameter: 'valuation' },
                },
            }],
            ...changes,
        });
    }



    // "Rename Offshore Entity": the entity picked, its name from the form.
    function modify(objectRequired = true): Changes {
        return {
            parameters: {
                entity: {
                    displayName:   'Entity',
                    description:   null,
                    type:          'objectRef',
                    objectTypeRid: objectType.rid,
                    required:      objectRequired,
                },
                name: { displayName: 'Name', description: null, type: 'string', required: true },
            },
            effects: [{
                kind:            'modify',
                objectTypeRid:   objectType.rid,
                objectParameter: 'entity',
                mappings: {
                    name: { from: 'parameter', parameter: 'name' },
                },
            }],
        };
    }



    it('is created on its object type in the default ontology: a library resource, its parameters in form order', async () => {
        const created = request();
        const { actionType } = await harness.actionTypes.create(user, created);

        expect(actionType).toMatchObject({
            type:        'action-type',
            name:        created.name,
            parentRid:   projectRid,
            ontologyRid: Ontology.DEFAULT_RID,
            effects:     created.effects,
        });
        expect(Object.keys(actionType.parameters)).toEqual(['name', 'valuation']);
        expect(await harness.actionTypes.get(user, actionType.rid)).toEqual({ actionType, objectTypeRids: [objectType.rid] });
    });

    it('is listed with every action type its reader can see, and under its object type', async () => {
        const { actionType } = await harness.actionTypes.create(user, request());

        const all = await harness.actionTypes.list(user);
        const own = await harness.actionTypes.list(user, {
            objectTypeRid: objectType.rid,
        });

        expect(all.objectTypes).toBeUndefined();
        expect(all.actionTypes.map((listed) => listed.rid)).toContain(actionType.rid);
        expect(own.actionTypes.map((listed) => listed.rid)).toContain(actionType.rid);
    });

    it("refuses a create that doesn't fit its object type, naming each problem", async () => {
        const refused = harness.actionTypes.create(user, request({
            effects: [{
                kind: 'create',
                objectTypeRid: objectType.rid,
                mappings: {
                    name:      { from: 'parameter', parameter: 'valuation' },
                    valuation: { from: 'current-time' },
                    address:   { from: 'static', value: 'Nowhere' },
                },
            }],
        }));

        await expect(refused).rejects.toBeInstanceOf(BadRequestException);
        await expect(refused).rejects.toThrow(/name: the parameter valuation is a double, not a string.*valuation: the current time goes only in a timestamp property.*address isn't a property of OffshoreEntity.*must map the primary key nodeId/);
    });

    it('refuses a modify that changes the primary key, or whose object parameter is optional', async () => {
        const { parameters } = modify(false);

        const refused = harness.actionTypes.create(user, request({
            parameters,
            effects: [{
                kind:            'modify',
                objectTypeRid:   objectType.rid,
                objectParameter: 'entity',
                mappings: {
                    nodeId: { from: 'static', value: 'e2' },
                },
            }],
        }));

        await expect(refused).rejects.toThrow(/object parameter entity must be required.*can't change the primary key nodeId/);
        await expect(harness.actionTypes.create(user, request(modify()))).resolves.toBeDefined();
    });

    it('takes several effects, kept in order, and one create at most', async () => {
        const { parameters } = modify();
        const { effects: [create] } = request();

        const rename = Ontology.ActionType.Effect.Schema.parse({
            kind:            'modify',
            objectTypeRid:   objectType.rid,
            objectParameter: 'entity',
            mappings: {
                name: { from: 'parameter', parameter: 'name' },
            },
        });
        const revalue = Ontology.ActionType.Effect.Schema.parse({
            kind:            'modify',
            objectTypeRid:   objectType.rid,
            objectParameter: 'entity',
            mappings: {
                valuation: { from: 'static', value: 0 },
            },
        });

        const { actionType } = await harness.actionTypes.create(user, request({ parameters, effects: [rename, revalue] }));

        expect(actionType.effects).toEqual([rename, revalue]);
        await expect(harness.actionTypes.create(user, request({ effects: [create, create] }))).rejects.toThrow(/2 create effects/);
    });

    it('takes an API name once per ontology', async () => {
        const first = request();

        await harness.actionTypes.create(user, first);

        await expect(harness.actionTypes.create(user, request({ apiName: first.apiName, name: `${first.name} again` }))).rejects.toBeInstanceOf(ConflictException);
    });

    it('is replaced whole, and checked again', async () => {
        const { actionType } = await harness.actionTypes.create(user, request());
        const { apiName } = actionType;

        const { actionType: replaced } = await harness.actionTypes.replace(user, actionType.rid, {
            ...request(modify()),
            apiName,
        });

        expect(replaced.effects).toMatchObject([{ kind: 'modify', objectParameter: 'entity' }]);
        await expect(harness.actionTypes.replace(user, actionType.rid, { ...request(modify(false)), apiName })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is hidden from someone with no access, and read-only to a viewer', async () => {
        const { actionType } = await harness.actionTypes.create(user, request());
        const stranger = await harness.createUser('member');
        const viewer = await harness.createUser('member');

        await harness.grant(user, projectRid, viewer, 'viewer');

        await expect(harness.actionTypes.get(stranger, actionType.rid)).rejects.toBeInstanceOf(NotFoundException);
        expect((await harness.actionTypes.get(viewer, actionType.rid)).actionType.rid).toBe(actionType.rid);
        await expect(harness.actionTypes.replace(viewer, actionType.rid, request({ apiName: actionType.apiName }))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('is created and read through the main server, as browsers do', async () => {
        const api = await harness.getApi(user);
        const { actionType } = await API.create(api, request());

        expect((await API.get(api, actionType.rid)).actionType).toEqual(actionType);
        const result = await API.list(api, {
            objectTypeRid:          objectType.rid,
            includeObjectTypeMetas: true,
        });

        expect(result.nextOffset).toBeNull();
        expect(result.actionTypes).toContainEqual(actionType);
        expect(result.objectTypes?.[objectType.rid]).toMatchObject({
            name:          objectType.name,
            ui:            objectType.ui,
            propertyCount: Object.keys(objectType.properties).length,
        });
    });



    it('is purged once trashed: its rows go, its Library row stays, the tombstone', async () => {

        const { actionType } = await harness.actionTypes.create(user, request());

        await harness.trash(user, actionType.rid);
        await harness.get(TrashService).runPurgeHandler(actionType.rid);
        await harness.get(TrashService).runPurgeHandler(actionType.rid);

        expect(await harness.countRows('ontology.action_type', 'rid', actionType.rid)).toBe(0);
        expect(await harness.countRows('ontology.action_type_object_type', 'action_type_rid', actionType.rid)).toBe(0);
        expect(await harness.countRows('library.resource', 'rid', actionType.rid)).toBe(1);
    });
});
