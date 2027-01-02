import { BadRequestException, NotFoundException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { type Dataset, Foundations, type Library, Ontology } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { TrashService } from '@quarry/platform-kernel/services/Library/services/trash/trash.service';
import { OntologyHarness } from '../support/ontology-fixtures';

import API = Ontology.API.LinkType;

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

    /** A side of a link: from this object type, named this. */
    function side(objectType: Ontology.ObjectType, apiName: string): Ontology.LinkType.Side {
        return Ontology.LinkType.Side.Schema.parse({
            objectTypeRid: objectType.rid,
            displayName:   apiName,
            apiName,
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

        const { objectTypes } = await harness.objectTypes.getMetas(user, [officer.rid, entity.rid]);

        expect(objectTypes[officer.rid].initialization).toBe('pending');
        expect(objectTypes[entity.rid].initialization).toBe('failed');

        const definition = request(
            {
                from: side(officer, 'pendingEmployer'),
                to:   side(entity, 'pendingEmployees'),
            },
            {
                kind: 'foreign-key',
                foreignKey: {
                    side:     'from',
                    property: 'entityId',
                },
                oneToOne: false,
            },
        );

        const { linkType } = await harness.linkTypes.create(user, definition);

        expect(linkType.sides).toEqual(definition.sides);
    });



    it("by a foreign key: named after its object types, listed from both, its lineage from both", async () => {
        const { linkType, mappingHealth } = await harness.linkTypes.create(user, {
            ...request(
                { from: side(officer, 'employer'), to: side(entity, 'employees') },
                { kind: 'foreign-key', foreignKey: { side: 'from', property: 'entityId' }, oneToOne: false },
            ),
            name: null,
        });

        expect(linkType).toMatchObject({ type: 'link-type', name: 'Officer ↔ Entity', ontologyRid: Ontology.DEFAULT_RID });
        expect(mappingHealth).toEqual({ foreignKey: 'ok' });
        expect(await harness.linkTypes.get(user, linkType.rid)).toEqual({ linkType, mappingHealth });

        const api = await harness.getApi(user);

        const from = await API.list(api, {
            includeObjectTypeMetas: true,
            match: {
                type:           'endpoint',
                objectTypeRids: [officer.rid],
            },
        });
        const to = await API.list(api, {
            match: {
                type:           'endpoint',
                objectTypeRids: [entity.rid],
            },
        });

        expect(from.items).toContainEqual(linkType);
        expect(to.items).toContainEqual(linkType);
        expect(to.objectTypes).toBeUndefined();
        expect(from.objectTypes?.[officer.rid]?.name).toBe(officer.name);
        expect(from.objectTypes?.[entity.rid]?.ui).toEqual(entity.ui);

        const { edges } = await harness.library.lineage.getUpstream(user, linkType.rid, Foundations.MAIN_BRANCH);
        const upstreams = edges.map((edge) => edge.upstreamRid).sort();

        expect(upstreams).toEqual([officer.rid, entity.rid].sort());
    });

    it('by a foreign key: refuses a key of another type than what it points at', async () => {
        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'byAge'), to: side(entity, 'ofAge') },
            { kind: 'foreign-key', foreignKey: { side: 'from', property: 'age' }, oneToOne: false },
        ))).rejects.toThrow(/foreignKey: not the same type as the primary key/);
    });

    it('by a join dataset: many to many, a column per side, its lineage from the dataset too', async () => {
        const { linkType, mappingHealth } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'relatedEntities'), to: side(entity, 'relatedOfficers') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        expect(mappingHealth).toEqual({ from: 'ok', to: 'ok' });

        const { edges } = await harness.library.lineage.getUpstream(user, linkType.rid, Foundations.MAIN_BRANCH);

        expect(edges.map((edge) => edge.upstreamRid)).toContain(relationships);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'missingEntities'), to: side(entity, 'missingOfficers') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'nope' } },
        ))).rejects.toThrow(/to: not there/);
    });

    it('collects both ends of a link and the object type storing it, from any of them', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'collectedEntities'), to: side(entity, 'collectedOfficers') },
            { kind: 'object', objectTypeRid: position.rid, foreignKeys: { from: 'officerId', to: 'entityId' } },
        ));

        const all = [officer.rid, entity.rid, position.rid].sort();

        const byLinkType = await harness.collector.collectAllFromLinkTypes(user, [linkType.rid], []);

        expect(byLinkType.linkTypes).toEqual([linkType]);
        expect(byLinkType.objectTypes.map(objectType => objectType.rid).sort()).toEqual(all);

        for (const rid of all) {
            const { linkTypes, objectTypes } = await harness.collector.collectAllFromObjectTypes(user, [rid]);

            expect(linkTypes).toContainEqual(linkType);
            expect(objectTypes.map(objectType => objectType.rid)).toEqual(expect.arrayContaining(all));
        }

        const unlinked = await harness.collector.collectAllFromLinkTypes(user, [], [officer.rid]);

        expect(unlinked.linkTypes).toEqual([]);
        expect(unlinked.objectTypes.map(objectType => objectType.rid)).toEqual([officer.rid]);
    });

    it('through an intermediary object type: how a link gets properties of its own', async () => {
        const { linkType, mappingHealth } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'heldPositionsAt'), to: side(entity, 'positionHolders') },
            { kind: 'object', objectTypeRid: position.rid, foreignKeys: { from: 'officerId', to: 'entityId' } },
        ));

        expect(mappingHealth).toEqual({ from: 'ok', to: 'ok' });

        const via = await harness.linkTypes.list(user, {
            includeObjectTypeMetas: true,
            match: {
                type:                  'backing',
                backingObjectTypeRids: [position.rid],
            },
        });

        const end = await harness.linkTypes.list(user, {
            match: {
                type:           'endpoint',
                objectTypeRids: [position.rid],
            },
        });

        async function list(
            direction: Ontology.LinkType.Direction,
            from:      Ontology.ObjectType,
            to?:       Ontology.ObjectType,
        ) {
            const { items } = await harness.linkTypes.list(user, {
                match: {
                    type:               'directional',
                    direction,
                    fromObjectTypeRids: [from.rid],
                    toObjectTypeRids:   to ? [to.rid] : undefined,
                },
            });

            return items;
        }

        expect(via.items).toContainEqual(linkType);
        expect(via.nextOffset).toBeNull();
        expect(via.objectTypes?.[position.rid]).toBeUndefined();
        expect(via.objectTypes?.[officer.rid]?.name).toBe(officer.name);
        expect(via.objectTypes?.[entity.rid]?.name).toBe(entity.name);
        expect(end.items).not.toContainEqual(linkType);

        expect(await list('forward', officer, entity)).toContainEqual(linkType);
        expect(await list('forward', entity)).not.toContainEqual(linkType);
        expect(await list('reverse', entity, officer)).toContainEqual(linkType);
        expect(await list('reverse', officer, entity)).not.toContainEqual(linkType);
        expect(await list('both', officer, entity)).toContainEqual(linkType);
        expect(await list('both', entity, officer)).toContainEqual(linkType);
        expect(await list('both', entity, entity)).not.toContainEqual(linkType);

        const fromOfficer = await harness.linkTypes.list(user, { fromObjectTypeRids: [officer.rid, position.rid] });
        const fromEntity  = await harness.linkTypes.list(user, { fromObjectTypeRids: [entity.rid] });
        const between     = await harness.linkTypes.list(user, { fromObjectTypeRids: [officer.rid], toObjectTypeRids: [entity.rid] });

        expect(fromOfficer.items).toContainEqual(linkType);
        expect(fromEntity.items).not.toContainEqual(linkType);
        expect(between.items).toContainEqual(linkType);

        const { edges } = await harness.library.lineage.getUpstream(user, linkType.rid, Foundations.MAIN_BRANCH);

        expect(edges.map(edge => edge.upstreamRid)).toContain(position.rid);
    });

    it('saves the target of an intermediary key and recomputes it when the parameter is remapped', async () => {
        await harness.linkTypes.create(user, request(
            {
                from: side(officer, 'appointments'),
                to:   side(entity, 'appointees'),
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
            { from: side(officer, 'colleagues'), to: side(entity, 'staff') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'name'), to: side(entity, 'staffNamed') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toThrow(/Side from: its object type has a property named name/);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'colleagues'), to: side(entity, 'otherStaff') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toThrow(/Side from: another link of its object type is already named colleagues/);

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'relatives'), to: side(officer, 'relatives') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toBeInstanceOf(BadRequestException);
    });

    it('is replaced whole: its own names are free to keep', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'partners'), to: side(entity, 'partneredWith') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        const { linkType: replaced } = await harness.linkTypes.replace(user, linkType.rid, {
            sides:   { from: side(officer, 'partners'), to: side(entity, 'partnerOfficers') },
            backing: linkType.backing,
        });

        expect(replaced.sides.to.apiName).toBe('partnerOfficers');
    });

    it('returns only requested, readable live link types keyed by RID', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'batchEntities'), to: side(entity, 'batchOfficers') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        const api  = await harness.getApi(user);
        const rids = [linkType.rid, Ontology.LinkType.createRid(), linkType.rid];

        const result = await API.getMany(api, { rids });
        const empty  = await API.getMany(api, { rids: [] });

        expect(result.linkTypes).toEqual({ [linkType.rid]: linkType });
        expect(empty.linkTypes).toEqual({});

        const stranger = await harness.createUser('member');

        expect(await harness.linkTypes.getMany(stranger, rids)).toEqual({});

        await harness.trash(user, linkType.rid);

        expect(await harness.linkTypes.getMany(user, rids)).toEqual({});
    });



    it('is listed with every link type its reader can see', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'listedEntities'), to: side(entity, 'listedOfficers') },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ));

        expect(await harness.linkTypes.getAll(user)).toContainEqual(linkType);
    });



    it('lists a readable link with only the endpoints the caller can read', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            {
                from: side(officer, 'visibleEmployers'),
                to:   side(entity, 'visibleEmployees'),
            },
            {
                kind:       'foreign-key',
                foreignKey: {
                    side:     'from',
                    property: 'entityId',
                },
                oneToOne: false,
            },
        ));

        const viewer = await harness.createUser('member');

        await harness.grant(user, linkType.rid, viewer, 'viewer');
        await harness.grant(user, officer.rid, viewer, 'viewer');

        const page = await harness.linkTypes.list(viewer, { includeObjectTypeMetas: true });

        expect(page.items).toContainEqual(linkType);
        expect(page.objectTypes?.[officer.rid]?.name).toBe(officer.name);
        expect(page.objectTypes?.[entity.rid]).toBeUndefined();

        const api  = await harness.getApi(viewer);
        const view = await Ontology.API.getView(api, {
            objectTypeRids: [officer.rid, entity.rid],
            linkTypeRids:   [linkType.rid],
        });

        expect(view.objectTypes).toEqual(page.objectTypes);
        expect(view.linkTypes).toEqual({ [linkType.rid]: linkType });
    });



    it('returns distinct neighbors in either direction and only through readable links', async () => {
        const viewer = await harness.createUser('member');

        await harness.grant(user, officer.rid, viewer, 'viewer');
        await harness.grant(user, entity.rid, viewer, 'viewer');
        await harness.grant(user, position.rid, viewer, 'viewer');

        const api = await harness.getApi(viewer);

        const params = Ontology.API.ObjectType.GetNeighbors.Request.parse({
            fromObjectTypeRids: [officer.rid],
        });

        const hidden = await Ontology.API.ObjectType.getNeighbors(api, params);

        expect(hidden.objectTypes).toEqual([]);

        for (const [from, to, suffix] of [
            [officer, entity, 'One'],
            [entity, officer, 'Two'],
            [position, officer, 'Three'],
        ] as const) {
            const { linkType } = await harness.linkTypes.create(user, request(
                {
                    from: side(from, `neighborFrom${suffix}`),
                    to:   side(to, `neighborTo${suffix}`),
                },
                {
                    kind:       'dataset',
                    datasetRid: relationships,
                    columns:    {
                        from: 'from_id',
                        to:   'to_id',
                    },
                },
            ));

            await harness.grant(user, linkType.rid, viewer, 'viewer');
        }

        const both = await Ontology.API.ObjectType.getNeighbors(api, params);

        expect(both.objectTypes.map(type => type.rid)).toEqual([entity.rid, position.rid]);
        expect(both).not.toHaveProperty('nextOffset');

        const forward = await Ontology.API.ObjectType.getNeighbors(api, {
            ...params,
            direction: 'forward',
        });

        const reverse = await Ontology.API.ObjectType.getNeighbors(api, {
            ...params,
            fromObjectTypeRids: [position.rid],
            direction:          'reverse',
        });

        const incoming = await Ontology.API.ObjectType.getNeighbors(api, {
            ...params,
            direction: 'reverse',
        });

        const several = await Ontology.API.ObjectType.getNeighbors(api, {
            ...params,
            fromObjectTypeRids: [officer.rid, position.rid],
            direction:          'forward',
        });

        expect(several.objectTypes.map(type => type.rid)).toEqual([entity.rid, officer.rid]);
        expect(forward.objectTypes.map(type => type.rid)).toEqual([entity.rid]);
        expect(reverse.objectTypes).toEqual([]);
        expect(incoming.objectTypes.map(type => type.rid)).toEqual([entity.rid, position.rid]);

        const searched = await Ontology.API.ObjectType.getNeighbors(api, {
            ...params,
            searchText: 'posi',
        });

        expect(searched.objectTypes.map(type => type.rid)).toEqual([position.rid]);
    });



    it('rejects a missing endpoint when creating or listing links', async () => {
        const unknown = Ontology.ObjectType.createRid();

        await expect(harness.linkTypes.create(user, request(
            { from: side(officer, 'ghosts'), to: { ...side(entity, 'ghostOfficers'), objectTypeRid: unknown } },
            { kind: 'dataset', datasetRid: relationships, columns: { from: 'from_id', to: 'to_id' } },
        ))).rejects.toBeInstanceOf(NotFoundException);

        await expect(harness.linkTypes.list(user, {
            match: {
                type:           'endpoint',
                objectTypeRids: [unknown],
            },
        })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('is purged once trashed: its row and its lineage go, its Library row stays, the tombstone', async () => {
        const { linkType } = await harness.linkTypes.create(user, request(
            { from: side(officer, 'purgedEmployer'), to: side(entity, 'purgedEmployees') },
            { kind: 'foreign-key', foreignKey: { side: 'from', property: 'entityId' }, oneToOne: false },
        ));

        await harness.trash(user, linkType.rid);
        await harness.get(TrashService).purge(user, linkType.rid);
        await harness.get(TrashService).runPurgeHandler(linkType.rid);

        expect(await harness.countRows('ontology.link_type', 'rid', linkType.rid)).toBe(0);
        expect(await harness.countRows('library.lineage_edge', 'declared_by_rid', linkType.rid)).toBe(0);
        expect(await harness.countRows('library.resource', 'rid', linkType.rid)).toBe(1);

        const result = await harness.linkTypes.getMany(user, [linkType.rid]);

        expect(result).toEqual({});
    });
});
