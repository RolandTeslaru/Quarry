import { BadRequestException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { type Dataset, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { OntologyHarness } from '../support/ontology-fixtures';

/** Link types (docs/design/ontology.md §5, §6): two sides and a backing, checked when saved, read with mapping states. */
describe('link types', () => {

    let harness: OntologyHarness;
    let user: Principal.User;
    let projectRid: Library.Project.Rid;
    let relationships: Dataset.Rid;
    let officer: Ontology.ObjectType;
    let entity: Ontology.ObjectType;
    let position: Ontology.ObjectType;

    beforeAll(async () => {
        harness = await OntologyHarness.start();
        user = await harness.createUser();
        projectRid = await harness.createProject(user);

        const officers = await harness.createDataset(user, projectRid, 'officers', 'node_id,name,entity_id,age\no1,Ada,e1,34\no2,Bo,e2,51\n');
        const entities = await harness.createDataset(user, projectRid, 'entities', 'node_id,name\ne1,Acme\ne2,Globex\n');
        const positions = await harness.createDataset(user, projectRid, 'positions', 'position_id,officer_id,entity_id,role\np1,o1,e1,director\n');

        relationships = await harness.createDataset(user, projectRid, 'relationships', 'from_id,to_id\no1,e1\no2,e1\n');

        officer = await createObjectType('Officer', officers, {
            nodeId:   { displayName: 'Node ID', description: null, type: 'string', column: 'node_id' },
            name:     { displayName: 'Name', description: null, type: 'string', column: 'name' },
            entityId: { displayName: 'Entity ID', description: null, type: 'string', column: 'entity_id' },
            age:      { displayName: 'Age', description: null, type: 'long', column: 'age' },
        }, 'nodeId');
        entity = await createObjectType('Entity', entities, {
            nodeId: { displayName: 'Node ID', description: null, type: 'string', column: 'node_id' },
            name:   { displayName: 'Name', description: null, type: 'string', column: 'name' },
        }, 'nodeId');
        position = await createObjectType('Position', positions, {
            positionId: { displayName: 'Position ID', description: null, type: 'string', column: 'position_id' },
            officerId:  { displayName: 'Officer ID', description: null, type: 'string', column: 'officer_id' },
            entityId:   { displayName: 'Entity ID', description: null, type: 'string', column: 'entity_id' },
            role:       { displayName: 'Role', description: null, type: 'string', column: 'role' },
        }, 'positionId');
    });

    afterAll(async () => {
        await harness.stop();
    });

    async function createObjectType(
        name:              string,
        backingDatasetRid: Dataset.Rid,
        properties:        z.input<typeof Ontology.ObjectType.Schema.shape.properties>,
        primaryKey:        string,
    ): Promise<Ontology.ObjectType> {
        const { objectType } = await harness.objectTypes.create(user, Ontology.API.ObjectType.Create.Request.parse({
            parentRid:         projectRid,
            name,
            description:       null,
            apiName:           name,
            pluralDisplayName: `${name}s`,
            ui:                { icon: 'person', color: 'blue' },
            backingDatasetRid,
            primaryKey,
            titleProperty:     primaryKey,
            properties,
        }));

        return objectType;
    }

    /** A side of a link: from this object type, named this, leading to one object or many. */
    function side(objectType: Ontology.ObjectType, apiName: string, cardinality: Ontology.LinkType.Side.Cardinality): Ontology.LinkType.Side {
        return Ontology.LinkType.Side.Schema.parse({
            objectTypeRid: objectType.rid,
            displayName:   apiName,
            apiName,
            cardinality,
        });
    }

    /** Named after its sides: names are unique in a folder, and these object types have many links. Parsed, as the controller would. */
    function request(
        sides:   Ontology.LinkType['sides'],
        backing: z.input<typeof Ontology.LinkType.Backing.Schema>,
    ): Ontology.API.LinkType.Create.Request {
        return Ontology.API.LinkType.Create.Request.parse({
            parentRid:   projectRid,
            name:        `${sides.from.apiName} ↔ ${sides.to.apiName}`,
            description: null,
            sides,
            backing,
        });
    }

    it('allows a link between a pending type and a type whose setup failed', async () => {
        const service = Principal.SELF('holocron');

        await harness.objectTypes.finishInitialization(service, entity.rid, 'Setup failed');

        const { objectTypes } = await harness.objectTypes.getMetas(user, { rids: [officer.rid, entity.rid] });

        expect(objectTypes[officer.rid].initialization).toBe('pending');
        expect(objectTypes[entity.rid].initialization).toBe('failed');

        const definition = request(
            {
                from: side(officer, 'pendingEmployer', 'one'),
                to:   side(entity, 'pendingEmployees', 'many'),
            },
            {
                kind: 'foreign-key',
                foreignKey: {
                    side:     'from',
                    property: 'entityId',
                },
            },
        );

        const { linkType } = await harness.linkTypes.create(user, definition);

        expect(linkType.sides).toEqual(definition.sides);
    });



    it("by a foreign key: named after its object types, listed from both, its lineage from both", async () => {
        const { linkType, mappingHealth } = await harness.linkTypes.create(user, {
            ...request(
                { from: side(officer, 'employer', 'one'), to: side(entity, 'employees', 'many') },
                { kind: 'foreign-key', foreignKey: { side: 'from', property: 'entityId' } },
            ),
            name: null,
        });

        expect(linkType).toMatchObject({ type: 'link-type', name: 'Officer ↔ Entity', ontologyRid: Ontology.DEFAULT_RID });
        expect(mappingHealth).toEqual({ foreignKey: 'ok' });
        expect(await harness.linkTypes.get(user, linkType.rid)).toEqual({ linkType, mappingHealth });
        expect((await harness.linkTypes.listForObjectType(user, entity.rid)).linkTypes.map((link) => link.rid)).toContain(linkType.rid);
        expect((await harness.linkTypes.listForObjectType(user, officer.rid)).linkTypes.map((link) => link.rid)).toContain(linkType.rid);

        const { edges } = await harness.library.lineage.getUpstream(user, linkType.rid, Foundations.MAIN_BRANCH);
        const upstreams = edges.map((edge) => edge.upstreamRid).sort();

        expect(upstreams).toEqual([officer.rid, entity.rid].sort());
    });

    it('by a foreign key: refuses the wrong cardinality, and a key of another type than what it points at', async () => {
        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'employerMany', 'many'), to: side(entity, 'employeesMany', 'many') },
            { kind: 'foreign-key', foreignKey: { side: 'from', property: 'entityId' } },
        ))).rejects.toThrow(/holds the foreign key, so it leads to one object/);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'byAge', 'one'), to: side(entity, 'ofAge', 'many') },
            { kind: 'foreign-key', foreignKey: { side: 'from', property: 'age' } },
        ))).rejects.toThrow(/foreignKey: not the same type as the primary key/);
    });

    it('by a join dataset: many to many, a column per side, its lineage from the dataset too', async () => {
        const { linkType, mappingHealth } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'relatedEntities', 'many'), to: side(entity, 'relatedOfficers', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        expect(mappingHealth).toEqual({ from: 'ok', to: 'ok' });

        const { edges } = await harness.library.lineage.getUpstream(user, linkType.rid, Foundations.MAIN_BRANCH);

        expect(edges.map((edge) => edge.upstreamRid)).toContain(relationships);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'missingEntities', 'many'), to: side(entity, 'missingOfficers', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'nope' } },
        ))).rejects.toThrow(/to: not there/);
    });

    it('through an intermediary object type: how a link gets properties of its own', async () => {
        const { linkType, mappingHealth } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'heldPositionsAt', 'many'), to: side(entity, 'positionHolders', 'many') },
            { kind: 'object', objectTypeRid: position.rid, foreignKeys: { from: 'officerId', to: 'entityId' } },
        ));

        expect(mappingHealth).toEqual({ from: 'ok', to: 'ok' });
        expect((await harness.library.lineage.getUpstream(user, linkType.rid, Foundations.MAIN_BRANCH)).edges.map((edge) => edge.upstreamRid)).toContain(position.rid);
    });

    it('saves the target of an intermediary key and recomputes it when the parameter is remapped', async () => {
        await harness.linkTypes.create(user, request(
            {
                from: side(officer, 'appointments', 'many'),
                to:   side(entity, 'appointees', 'many'),
            },
            {
                kind:          'object',
                objectTypeRid: position.rid,
                foreignKeys: {
                    from: 'officerId',
                    to:   'entityId',
                },
            },
        ));

        const definition = Ontology.API.ActionType.Create.Request.parse({
            parentRid: projectRid,
            name:      'Assign position',
            apiName:   'assignPosition',
            ui: {
                icon:  'person',
                color: 'blue',
            },
            parameters: {
                employer: {
                    type:        'string',
                    displayName: 'Employer',
                    description: null,
                    required:    true,
                },
            },
            effects: [{
                kind:          'create',
                objectTypeRid: position.rid,
                mappings: {
                    positionId: { from: 'generated' },
                    entityId: {
                        from:      'parameter',
                        parameter: 'employer',
                    },
                },
            }],
        });

        const { actionType } = await harness.actionTypes.create(user, definition);

        expect(actionType.parameters).toMatchObject({
            employer: {
                type:       'string',
                foreignKey: { objectTypeRid: entity.rid },
            },
        });

        const replacement = Ontology.API.ActionType.Replace.Request.parse({
            ...actionType,
            effects: [{
                kind:          'create',
                objectTypeRid: position.rid,
                mappings: {
                    positionId: { from: 'generated' },
                    role: {
                        from:      'parameter',
                        parameter: 'employer',
                    },
                },
            }],
        });

        const saved = await harness.actionTypes.replace(user, actionType.rid, replacement);

        expect(saved.actionType.parameters).toEqual(definition.parameters);
    });



    it("names each side once on its object type: not a property's name, not another link's, not both sides of a self-link", async () => {
        await harness.linkTypes.create(user, request(
            { from: side(officer, 'colleagues', 'many'), to: side(entity, 'staff', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'name', 'many'), to: side(entity, 'staffNamed', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toThrow(/Side from: its object type has a property named name/);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'colleagues', 'many'), to: side(entity, 'otherStaff', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toThrow(/Side from: another link of its object type is already named colleagues/);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'relatives', 'many'), to: side(officer, 'relatives', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is replaced whole: its own names are free to keep', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'partners', 'many'), to: side(entity, 'partneredWith', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        const { linkType: replaced } = await harness.linkTypes.replace(user, linkType.rid, {
            sides:   { from: side(officer, 'partners', 'many'), to: side(entity, 'partnerOfficers', 'many') },
            backing: linkType.backing,
        });

        expect(replaced.sides.to.apiName).toBe('partnerOfficers');
    });

    it('is listed with every link type its reader can see', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'listedEntities', 'many'), to: side(entity, 'listedOfficers', 'many') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        expect((await harness.linkTypes.list(user)).linkTypes.map((link) => link.rid)).toContain(linkType.rid);
    });

    it('refuses an object type it can\'t find, and lists none for one', async () => {
        const unknown = Ontology.ObjectType.createRid();

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'ghosts', 'many'), to: { ...side(entity, 'ghostOfficers', 'many'), objectTypeRid: unknown } },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toBeInstanceOf(NotFoundException);

        await expect(harness.linkTypes.listForObjectType(user, unknown)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is purged once trashed: its row and its lineage go, its Library row stays, the tombstone', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'purgedEmployer', 'one'), to: side(entity, 'purgedEmployees', 'many') },
            { kind: 'foreign-key', foreignKey: { side: 'from', property: 'entityId' } },
        ));

        await harness.trash(user, linkType.rid);
        await harness.get(TrashService).purge(user, linkType.rid);
        await harness.get(TrashService).runPurgeHandler(linkType.rid);

        expect(await harness.countRows('ontology.link_type', 'rid', linkType.rid)).toBe(0);
        expect(await harness.countRows('library.lineage_edge', 'declared_by_rid', linkType.rid)).toBe(0);
        expect(await harness.countRows('library.resource', 'rid', linkType.rid)).toBe(1);
        expect((await harness.linkTypes.listForObjectType(user, officer.rid)).linkTypes.map((link) => link.rid)).not.toContain(linkType.rid);
    });
});
