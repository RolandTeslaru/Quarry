import { ConflictException, ForbiddenException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Dataset, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { EditQueueRepository } from '@quarry/ontology-microservice/services/holocron/edit-queue/edit-queue.repository';
import { HOLOCRON } from '@quarry/ontology-microservice/services/holocron/holocron.service';
import { OntologyHarness } from '../support/ontology-fixtures';

import Edit = Ontology.Edit;


// The edit queue: every edit, in the order their actions ran.
describe('the edit queue', () => {

    let harness: OntologyHarness;
    let editQueue: EditQueueRepository;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let entities: Dataset.Rid;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        editQueue = harness.get(EditQueueRepository);
        user = await harness.createUser();
        projectRid = await harness.createProject(user);
        entities = await harness.createDataset(user, projectRid, 'entities', 'node_id,name,valuation\ne1,Acme,1.5\ne2,Globex,2.5\n');
    });

    afterAll(async () => {
        await harness.stop();
    });



    // An object type of its own for each test: its queue starts empty.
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



    // A rename of one object, by the user: what an action hands the queue.
    function rename(objectType: Ontology.ObjectType, primaryKey: string): Edit.Draft {
        return {
            rid:           Edit.createRid(),
            actionTypeRid: Ontology.ActionType.createRid(),
            objectTypeRid: objectType.rid,
            primaryKey:    Ontology.Object.PK.parse(primaryKey),
            kind:          'modify',
            properties:    Edit.Schema.shape.properties.parse({ name: `${primaryKey} renamed`, valuation: null }),
            createdBy:     user.userRid,
        };
    }



    it("gives one action's edits one place in the queue, and the next action a later one", async () => {
        const objectType = await createObjectType();

        const first = await editQueue.append(HOLOCRON, [rename(objectType, 'e1'), rename(objectType, 'e2')]);
        const second = await editQueue.append(HOLOCRON, [rename(objectType, 'e1')]);

        expect(first.map((edit) => edit.sequence)).toEqual([first[0].sequence, first[0].sequence]);
        expect(second[0].sequence).toBeGreaterThan(first[0].sequence);
        expect(first[0]).toMatchObject({
            primaryKey: 'e1',
            kind:       'modify',
            properties: { name: 'e1 renamed', valuation: null },
            createdBy:  user.userRid,
        });
    });

    it("lists an object type's edits oldest first: all of them, or only those after a place in the queue", async () => {
        const objectType = await createObjectType();
        const other = await createObjectType();

        const [first] = await editQueue.append(HOLOCRON, [rename(objectType, 'e2'), rename(objectType, 'e1')]);
        const [second] = await editQueue.append(HOLOCRON, [{ ...rename(objectType, 'e1'), kind: 'delete', properties: {} }]);

        await editQueue.append(HOLOCRON, [rename(other, 'e1')]);

        const all = await editQueue.list(HOLOCRON, objectType.rid);
        const later = await editQueue.list(HOLOCRON, objectType.rid, first.sequence);

        expect(all.map((edit) => [edit.primaryKey, edit.kind])).toEqual([['e1', 'modify'], ['e2', 'modify'], ['e1', 'delete']]);
        expect(later.map((edit) => edit.rid)).toEqual([second.rid]);
    });

    it('takes an object once per action', async () => {
        const objectType = await createObjectType();

        await expect(editQueue.append(HOLOCRON, [rename(objectType, 'e1'), rename(objectType, 'e1')])).rejects.toBeInstanceOf(ConflictException);
        expect(await editQueue.list(HOLOCRON, objectType.rid)).toEqual([]);
    });

    it('is read by whoever may read the object type, and appended to by no user', async () => {
        const objectType = await createObjectType();
        const stranger = await harness.createUser('member');

        await editQueue.append(HOLOCRON, [rename(objectType, 'e1')]);

        expect(await editQueue.list(user, objectType.rid)).toHaveLength(1);
        expect(await editQueue.list(stranger, objectType.rid)).toEqual([]);
        await expect(editQueue.append(user, [rename(objectType, 'e2')])).rejects.toBeInstanceOf(ForbiddenException);
    });
});
