import { BadRequestException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Dataset, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { EditQueueRepository } from '@quarry/ontology-microservice/services/holocron/edit-queue/edit-queue.repository';
import { HOLOCRON } from '@quarry/ontology-microservice/services/holocron/holocron.service';
import { KineticService } from '@quarry/ontology-microservice/services/kinetic/kinetic.service';
import { OntologyHarness } from '../support/ontology-fixtures';

import ActionType = Ontology.ActionType;


// Kinetics: an action type run with the form's values, its edits stored in the edit queue.
describe('running an action type', () => {

    let harness: OntologyHarness;
    let kinetic: KineticService;
    let editQueue: EditQueueRepository;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let entities: Dataset.Rid;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        kinetic = harness.get(KineticService);
        editQueue = harness.get(EditQueueRepository);
        user = await harness.createUser();
        projectRid = await harness.createProject(user);
        entities = await harness.createDataset(user, projectRid, 'entities', 'node_id,name,valuation\ne1,Acme,1.5\ne2,Globex,2.5\n');
    });

    afterAll(async () => {
        await harness.stop();
    });



    // Its own object type for each test: its queue starts empty, at 1.
    async function createObjectType(): Promise<Ontology.ObjectType> {
        const apiName = `OffshoreEntity${Math.floor(Math.random() * 1e9)}`;
        const { objectType } = await harness.objectTypes.create(user, {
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
        });

        return objectType;
    }



    async function createActionType(
        objectType: Ontology.ObjectType,
        parameters: ActionType['parameters'],
        effects:    ActionType.Effect[],
    ): Promise<ActionType> {
        const apiName = `act${Math.floor(Math.random() * 1e9)}`;
        const { actionType } = await harness.actionTypes.create(user, {
            parentRid:     projectRid,
            name:          apiName,
            description:   null,
            apiName,
            ui:            { icon: 'send-message', color: 'blue' },
            objectTypeRid: objectType.rid,
            parameters,
            effects,
        });

        return actionType;
    }



    // "Register entity": a generated key, its name and valuation from the form.
    function register(objectType: Ontology.ObjectType): Promise<ActionType> {
        return createActionType(
            objectType,
            {
                name:      { displayName: 'Name', description: null, type: 'string', required: true },
                valuation: { displayName: 'Valuation', description: null, type: 'double', required: false },
            },
            [{
                kind: 'create',
                objectTypeRid: objectType.rid,
                mappings: {
                    nodeId:    { from: 'generated' },
                    name:      { from: 'parameter', parameter: 'name' },
                    valuation: { from: 'parameter', parameter: 'valuation' },
                },
            }],
        );
    }



    // "Revalue entity": the entity picked, its valuation from the form and its name fixed, in two effects.
    function revalue(objectType: Ontology.ObjectType): Promise<ActionType> {
        return createActionType(
            objectType,
            {
                entity:    { displayName: 'Entity', description: null, type: 'object', required: true },
                valuation: { displayName: 'Valuation', description: null, type: 'double', required: false },
            },
            [
                {
                    kind:            'modify',
                    objectTypeRid:   objectType.rid,
                    objectParameter: 'entity',
                    mappings: {
                        valuation: { from: 'parameter', parameter: 'valuation' },
                    },
                },
                {
                    kind:            'modify',
                    objectTypeRid:   objectType.rid,
                    objectParameter: 'entity',
                    mappings: {
                        name: { from: 'static', value: 'Revalued' },
                    },
                },
            ],
        );
    }



    it('stores a create as one edit: its generated key, the form values, who ran it', async () => {
        const objectType = await createObjectType();
        const actionType = await register(objectType);

        const { edits } = await kinetic.executeAction(user, actionType.rid, { parameters: { name: 'Acme', valuation: 1.5 } });

        expect(edits).toHaveLength(1);
        expect(edits[0]).toMatchObject({
            actionTypeRid: actionType.rid,
            objectTypeRid: objectType.rid,
            sequence:      1,
            kind:          'create',
            properties:    { name: 'Acme', valuation: 1.5 },
            createdBy:     user.userRid,
        });
        expect(edits[0].properties.nodeId).toBe(edits[0].primaryKey);
        expect(await editQueue.list(HOLOCRON, objectType.rid)).toEqual(edits);
    });

    it("merges effects on the same object into one edit, and leaves out a parameter that wasn't given", async () => {
        const objectType = await createObjectType();
        const actionType = await revalue(objectType);

        const given = await kinetic.executeAction(user, actionType.rid, { parameters: { entity: 'e1', valuation: null } });
        const left  = await kinetic.executeAction(user, actionType.rid, { parameters: { entity: 'e2' } });

        expect(given.edits).toEqual([expect.objectContaining({ primaryKey: 'e1', kind: 'modify', properties: { valuation: null, name: 'Revalued' } })]);
        expect(left.edits).toEqual([expect.objectContaining({ primaryKey: 'e2', kind: 'modify', properties: { name: 'Revalued' } })]);
    });

    it("counts each object type's actions on their own, from 1", async () => {
        const first = await createObjectType();
        const second = await createObjectType();
        const onFirst = await register(first);
        const onSecond = await register(second);

        const a = await kinetic.executeAction(user, onFirst.rid, { parameters: { name: 'Acme' } });
        const b = await kinetic.executeAction(user, onSecond.rid, { parameters: { name: 'Globex' } });
        const c = await kinetic.executeAction(user, onFirst.rid, { parameters: { name: 'Initech' } });

        expect([a, b, c].map(({ edits }) => edits[0].sequence)).toEqual([1, 1, 2]);
    });

    it('refuses values that don\'t fit its parameters, naming each problem, and stores nothing', async () => {
        const objectType = await createObjectType();
        const actionType = await register(objectType);

        const refused = kinetic.executeAction(user, actionType.rid, { parameters: { valuation: 'high', colour: 'blue' } });

        await expect(refused).rejects.toBeInstanceOf(BadRequestException);
        await expect(refused).rejects.toThrow(/colour isn't one of its parameters.*name is required.*valuation must be a double/);
        expect(await editQueue.list(HOLOCRON, objectType.rid)).toEqual([]);
    });

    it("is hidden from someone who can't read the action type", async () => {
        const objectType = await createObjectType();
        const actionType = await register(objectType);
        const stranger = await harness.createUser('member');

        await expect(kinetic.executeAction(stranger, actionType.rid, { parameters: { name: 'Acme' } })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('runs through the main server, as browsers do', async () => {
        const objectType = await createObjectType();
        const actionType = await register(objectType);
        const api = await harness.getApi(user);

        const { edits } = await Ontology.API.Kinetic.executeAction(api, actionType.rid, { parameters: { name: 'Acme' } });

        expect(edits).toEqual([expect.objectContaining({ kind: 'create', properties: { name: 'Acme' } })]);
    });
});
