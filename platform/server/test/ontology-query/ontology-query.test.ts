import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Dataset, Forge, type Library, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { executeAsGenerationJob } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { db } from '@quarry/platform-kernel/db/pool';
import { requireEnv } from '@quarry/platform-kernel/db/table';
import { ProjectService } from '@quarry/platform-kernel/services/Library/services/project/project.service';
import { OntologySemanticService } from '@quarry/ontology-semantic-microservice';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { OntologyQueryService } from '@quarry/ontology-query-microservice';
import { MainServerHarness } from '../support/main-server-fixtures';

import Wayfinder   = Ontology.API.Wayfinder;
import Quicksearch = Ontology.Query.Quicksearch;
import SQL         = Ontology.Query.SQL;



function getType(apiName: string, parentRid: Library.Project.Rid, columns = ['id', 'firstName', 'lastName', 'city']) {

    const properties = Object.fromEntries(
        columns.map(name => [
            name,
            {
                displayName: name,
                description: null,
                type:        'string',
                column:      name,
            },
        ]),
    );

    return Ontology.ObjectType.Schema.parse({
        rid:                 Ontology.ObjectType.createRid(),
        type:                'object-type',
        name:                apiName,
        description:         null,
        parentRid,
        flags:               { hidden: false },
        createdBy:           null,
        createdAt:           new Date(),
        updatedAt:           new Date(),
        trashedAt:           null,
        initialization:      'initialized',
        initializationError: null,
        ontologyRid:         Ontology.DEFAULT_RID,
        apiName,
        pluralDisplayName:   apiName,
        ui: {
            icon:  'person',
            color: 'blue',
        },
        backingDatasetRid: Dataset.createRid(),
        primaryKey:        'id',
        titleProperty:     columns[1],
        properties,
    });
}



function getLinkType(source: Ontology.ObjectType, target: Ontology.ObjectType, property = 'id') {
    return Ontology.LinkType.Schema.parse({
        ...target,
        type: 'link-type',
        rid:  Ontology.LinkType.createRid(),
        sides: {
            from: {
                objectTypeRid: source.rid,
                displayName:   target.name,
                apiName:       target.apiName.toLowerCase(),
            },
            to: {
                objectTypeRid: target.rid,
                displayName:   source.name,
                apiName:       source.apiName.toLowerCase(),
            },
        },
        backing: {
            kind: 'foreign-key',
            foreignKey: {
                side: 'from',
                property,
            },
            oneToOne: property === 'id',
        },
    });
}



function mockLinkTypes(semantic: OntologySemanticService, linkTypes: Ontology.LinkType[]) {
    return vi.spyOn(semantic.linkTypes, 'getAll').mockResolvedValue(linkTypes);
}



describe('Ontology Query reads on the tabular index', () => {

    let harness:   MainServerHarness;
    let queries:   OntologyQueryService;
    let principal: Principal.User;
    let person:    Ontology.ObjectType;
    let pilot:     Ontology.ObjectType;
    let aircraft:  Ontology.ObjectType;
    let flights:   Ontology.ObjectType;

    beforeAll(async () => {

        harness   = await MainServerHarness.start();
        queries   = harness.get(OntologyQueryService);
        principal = await harness.createUser();

        const project = await harness.get(ProjectService).create(principal, {
            name:        'Ontology Query fixtures',
            description: null,
        });

        person   = getType('Person', project.rid);
        pilot    = getType('Pilot', project.rid);
        aircraft = getType('Aircraft', project.rid);
        flights  = getType('Flight', project.rid, ['id', 'captain', 'copilot']);

        const storage  = harness.get(OntologyStorageService);
        const semantic = harness.get(OntologySemanticService);

        const objectTypes = [person, pilot, aircraft];

        vi.spyOn(semantic.objectTypes, 'getAll').mockResolvedValue(objectTypes);

        // They aren't in the database: the collector's lookups search the mocked lists.
        vi.spyOn(semantic.objectTypes, 'getMany').mockImplementation(async (caller, rids) => {
            const found = await semantic.objectTypes.getAll(caller);

            return Object.fromEntries(
                found.filter(type => rids.includes(type.rid)).map(type => [type.rid, type]),
            );
        });

        vi.spyOn(semantic.linkTypes, 'getMany').mockImplementation(async (caller, rids) => {
            const found = await semantic.linkTypes.getAll(caller);

            return Object.fromEntries(
                found.filter(link => rids.includes(link.rid)).map(link => [link.rid, link]),
            );
        });

        vi.spyOn(semantic.linkTypes, 'getAllByObjectTypes').mockImplementation(async (caller, rids) => {
            const found = await semantic.linkTypes.getAll(caller);

            return found.filter(link => Ontology.LinkType.getObjectTypeRids(link).some(rid => rids.includes(rid)));
        });

        const pool  = new Pool({ connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_MIGRATION_URL') });
        const owner = new Kysely({ dialect: new PostgresDialect({ pool }) });

        try {
            for (const objectType of [...objectTypes, flights]) {
                await sql`
                    insert into library.resource (rid, type, name, parent_rid, created_by)
                    values (${objectType.rid}, 'object-type', ${objectType.name}, ${project.rid}, ${principal.userRid})
                `.execute(db());

                if (objectType.rid === aircraft.rid)
                    continue;

                const opened = await storage.generations.open(objectType, Forge.Job.createRid(), vi.fn());

                const table = sql.id(opened.schema, opened.table);

                if (objectType.rid === flights.rid) {
                    await sql`
                        insert into ${table} (id, captain, copilot)
                        select 'F-' || i, 'P-1', 'P-2' from generate_series(1, 2001) as i
                    `.execute(owner);
                }
                else {
                    await sql`
                        insert into ${table} (id, "firstName", "lastName", city)
                        values ('P-1', 'Elena', 'Ionescu', 'Bucharest'), ('P-2', 'Elena', 'Marin', 'Paris')
                    `.execute(owner);
                }

                await executeAsGenerationJob(opened, 'select objects.populate_generation_search()');

                await storage.generations.commit(objectType, opened.lease, {
                    datasetRid: objectType.backingDatasetRid,
                    sequence:   Dataset.Sequence.parse(1),
                }, []);
            }
        }
        finally {
            await owner.destroy();
        }
    });

    afterAll(async () => {
        vi.restoreAllMocks();
        await harness.stop();
    });



    it('traverses live foreign keys in both directions and respects the readable graph', async () => {
        const semantic = harness.get(OntologySemanticService);
        const link = getLinkType(pilot, person);

        const links = mockLinkTypes(semantic, [link]);
        const primaryKey = Ontology.Object.PK.parse('P-1');
        const start  = Ontology.Object.createRid(pilot.rid, primaryKey);
        const target = Ontology.Object.createRid(person.rid, primaryKey);

        try {
            const request = Wayfinder.GetNeighbors.Request.parse({ starts: [start] });
            const neighbors = await queries.wayfinder.getNeighbors(principal, request);
            const reverse   = await queries.wayfinder.getLinks(principal, {
                starts: [target],
                within: [start],
            });

            expect(neighbors.links).toEqual([{
                linkTypeRid: link.rid,
                from:        start,
                to:          target,
            }]);
            expect(reverse.links).toEqual(neighbors.links);
            expect(neighbors).not.toHaveProperty('items');
            expect(reverse).not.toHaveProperty('items');

            const meta = neighbors.types[person.rid];

            expect(meta.apiName).toBe(person.apiName);
            expect(meta.propertyCount).toBe(Object.keys(person.properties).length);
            expect(meta).not.toHaveProperty('properties');
            expect(meta).not.toHaveProperty('description');

            const graph = await queries.wayfinder.hydrateGraph(principal, {
                starts: [start, target],
                links:  neighbors.links,
            });

            expect(graph.links).toEqual(neighbors.links);
            expect(graph.items).toHaveLength(2);
            expect(graph.items).toContainEqual({
                rid:   target,
                title: 'Elena',
            });
            expect(graph.types[person.rid]).toEqual(meta);

            const empty = await queries.wayfinder.hydrateGraph(principal, {
                starts: [],
                links:  [],
            });

            expect(empty.types).toEqual({});
            expect(empty.hops).toEqual([]);

            const listed = await queries.getObjectMetas(principal, { rids: [target] });

            expect(listed.objects).toEqual([{
                rid:   target,
                title: 'Elena',
            }]);

            const { object } = await queries.getObject(principal, { rid: target });

            expect(object).toMatchObject({
                rid:        target,
                properties: { city: 'Bucharest' },
            });

            const missing = Ontology.Object.createRid(person.rid, Ontology.Object.PK.parse('P-404'));

            expect(await queries.getObject(principal, { rid: missing })).toEqual({ object: null });

            const { groups } = await queries.groupObjects(principal, {
                rids:     [target, missing],
                property: Ontology.Property.ApiName.parse('city'),
            });

            expect(groups).toEqual([{
                value: 'Bucharest',
                rids:  [target],
            }]);

            vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([pilot]);

            const restricted = await queries.wayfinder.getNeighbors(principal, request);

            expect(restricted.links).toEqual([]);
            expect(restricted.types).toEqual({});
            expect(restricted.hops).toEqual([]);
        }
        finally {
            links.mockRestore();
        }
    });



    it('intersects shared neighbors by type and key across relationships', async () => {
        const semantic = harness.get(OntologySemanticService);
        const links = mockLinkTypes(semantic, [
            getLinkType(pilot, person),
            getLinkType(person, person),
        ]);

        const key    = Ontology.Object.PK.parse('P-1');
        const source = Ontology.Object.createRid(pilot.rid, key);
        const target = Ontology.Object.createRid(person.rid, key);

        try {
            const request = Wayfinder.GetSharedNeighbors.Request.parse({
                starts: [source, target, source],
            });

            const result = await queries.wayfinder.getSharedNeighbors(principal, request);

            expect(result.links).toHaveLength(2);
            expect(result.partial).toBe(false);

            const other = Ontology.Object.createRid(pilot.rid, Ontology.Object.PK.parse('P-2'));

            const disjoint = await queries.wayfinder.getSharedNeighbors(principal, {
                ...request,
                starts: [source, other],
            });

            expect(disjoint.links).toEqual([]);
        }
        finally {
            links.mockRestore();
        }
    });



    it('intersects all connections before applying the traversal limit', async () => {
        const semantic = harness.get(OntologySemanticService);
        const links = mockLinkTypes(semantic, [
            getLinkType(flights, pilot, 'captain'),
            getLinkType(flights, pilot, 'copilot'),
        ]);

        const starts = ['P-1', 'P-2'].map(key =>
            Ontology.Object.createRid(pilot.rid, Ontology.Object.PK.parse(key)),
        );

        try {
            vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([flights, pilot]);

            const result = await queries.wayfinder.getSharedNeighbors(principal, { starts });

            expect(result.links).toHaveLength(2000);
            expect(result.partial).toBe(true);
        }
        finally {
            links.mockRestore();
        }
    });



    it.each([128, 4097])('excludes unreadable types and pages past %i unpublished matches', async count => {
        const semantic = harness.get(OntologySemanticService);
        const owner    = new Pool({ connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_MIGRATION_URL') });

        try {
            await owner.query(`
                insert into objects.search (object_type_rid, generation, primary_key, search_text, fields)
                select $1, 2, 'P-' || i, 'Elena Elena Elena Private', '{"firstName":"Elena","lastName":"Private"}'
                from generate_series(1, $2::int) i
            `, [person.rid, count]);

            vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([person]);

            const search = Quicksearch.Request.parse({ text: 'Elena' });
            const result = await queries.quickSearch(principal, search);

            const keys = result.items.map(item => Ontology.Object.getPrimaryKey(item.rid));

            expect(result.objectTypeRids).toEqual([person.rid]);
            expect(keys.sort()).toEqual(['P-1', 'P-2']);
            expect(result.nextOffset).toBeNull();

            const statement = SQL.Request.parse({
                sql: `SELECT p."lastName" FROM "Person" p WHERE p."lastName" &&& 'Private'`,
            });

            expect((await queries.query(principal, statement)).rows).toEqual([]);
        }
        finally {
            await owner.query('delete from objects.search where object_type_rid = $1 and generation = 2', [person.rid]);
            await owner.end();
        }
    });

    it('searches only committed generations while a selected type is building its first index', async () => {
        const storage = harness.get(OntologyStorageService);
        const opened  = await storage.generations.open(aircraft, Forge.Job.createRid(), vi.fn());

        try {
            const search = (rids: Ontology.ObjectType.Rid[]) => queries.quickSearch(principal, {
                text:    'Elena',
                filters: [{
                    type: 'objectType',
                    rids,
                }],
                page: {
                    limit:  10,
                    offset: 0,
                },
            });

            const mixed = await search([person.rid, aircraft.rid]);

            expect(mixed.items.map(item => Ontology.Object.getTypeRid(item.rid))).toEqual([person.rid, person.rid]);
            expect(mixed.objectTypeRids).toEqual([person.rid, pilot.rid]);

            const pending = await search([aircraft.rid]);

            expect(pending.items).toEqual([]);
            expect(pending.nextOffset).toBeNull();
        }
        finally {
            await storage.generations.abort(aircraft.rid, opened.lease);
        }
    });

    it('reads current properties and reports a missing column only when a query needs it', async () => {
        const semantic = harness.get(OntologySemanticService);
        const current  = Ontology.ObjectType.Schema.parse({
            ...person,
            properties: {
                ...person.properties,
                fullName: person.properties[person.titleProperty],
            },
        });

        const catalog = vi.mocked(semantic.objectTypes.getAll);
        const request = SQL.Request.parse({ sql: 'SELECT "lastName" FROM "Person" ORDER BY id' });

        catalog.mockResolvedValueOnce([current]);

        const result = await queries.query(principal, request);

        expect(result.rows).toEqual([['Ionescu'], ['Marin']]);

        catalog.mockResolvedValueOnce([current]);

        const missing = SQL.Request.parse({ sql: 'SELECT "fullName" FROM "Person"' });

        await expect(queries.query(principal, missing)).rejects.toBeInstanceOf(ConflictException);
    });



    it('keeps tied matches in the same order across pages when primary keys coincide', async () => {
        const all = await queries.quickSearch(principal, Quicksearch.Request.parse({ text: 'elena ionesu' }));

        const first = Quicksearch.Request.parse({
            text: 'elena ionesu',
            page: { limit: 1 },
        });

        const second = Quicksearch.Request.parse({
            text: 'elena ionesu',
            page: {
                limit:  1,
                offset: 1,
            },
        });

        const a = await queries.quickSearch(principal, first);
        const b = await queries.quickSearch(principal, second);

        expect(a.items).toHaveLength(1);
        expect(b.items).toHaveLength(1);
        expect([...a.items, ...b.items]).toEqual(all.items);
        expect(a.nextOffset).toBe(1);
        expect(b.nextOffset).toBeNull();
        expect(Ontology.Object.getTypeRid(a.items[0].rid))
            .not.toBe(Ontology.Object.getTypeRid(b.items[0].rid));
        expect(a.items[0]).not.toHaveProperty('properties');
    });

    it.each([
        [undefined, []],
        [{ by: 'title', direction: 'desc' }, []],
        [{ by: 'objectType', direction: 'desc' }, []],
        [undefined, ['P-1', 'P-2']],
    ] as const)('lists everything a page at a time without text, sorted by %o', async (sort, only) => {
        const filters = only.length ? [{ type: 'objectType', rids: [person.rid] }] : [];
        const search  = (page: object) => queries.quickSearch(principal, Quicksearch.Request.parse({ filters, sort, page }));

        const { items: all } = await search({ limit: 100 });

        const paged: Ontology.Object.Rid[] = [];
        let offset: number | null = 0;

        while (offset !== null) {
            const page: Quicksearch.Response = await search({ offset, limit: 1 });

            paged.push(...page.items.map(item => item.rid));
            offset = page.nextOffset;
        }

        expect(all).toHaveLength(only.length || 4);
        expect(paged).toEqual(all.map(item => item.rid));
    });

    it('finds an object whose key has no words by its exact key only', async () => {
        const { items } = await queries.quickSearch(principal, Quicksearch.Request.parse({ text: '!!!' }));

        expect(items).toEqual([]);
    });

    it.each(['', 'Elena'])('counts each applied filter in order for text "%s"', async text => {
        const filters: Ontology.Query.Filter[] = [
            {
                type: 'objectType',
                rids: [person.rid],
            },
            {
                type:          'property',
                objectTypeRid: person.rid,
                property:      Ontology.Property.ApiName.parse('city'),
                operator:      'in',
                values:        ['Paris'],
            },
        ];

        const result = await queries.getFilterCounts(principal, {
            text,
            filters,
        });

        expect(result.steps).toEqual([
            {
                before: 4,
                after:  2,
            },
            {
                before: 2,
                after:  1,
            },
        ]);
        expect(result.total).toBe(1);

        const unfiltered = await queries.getFilterCounts(principal, {
            text,
            filters: [],
        });

        expect(unfiltered).toEqual({
            steps: [],
            total: 4,
        });

        const request = Quicksearch.FilterValues.Request.parse({
            text,
            filters,
            property: 'lastName',
        });

        const options = await queries.getFilterValues(principal, request);

        expect(options).toEqual({
            items:      ['Marin'],
            nextOffset: null,
        });
    });



    it('searches property values across pages within the object search', async () => {
        const request = Quicksearch.FilterValues.Request.parse({
            text:     'Elena',
            filters:  [{
                type: 'objectType',
                rids: [person.rid],
            }],
            property: 'city',
            page:     { limit: 1 },
        });

        const first = await queries.getFilterValues(principal, request);

        expect(first).toEqual({
            items:      ['Bucharest'],
            nextOffset: 1,
        });

        const second = await queries.getFilterValues(principal, {
            ...request,
            page: {
                limit:  1,
                offset: 1,
            },
        });

        expect(second).toEqual({
            items:      ['Paris'],
            nextOffset: null,
        });

        const matching = await queries.getFilterValues(principal, {
            ...request,
            search: 'ARI',
        });

        expect(matching).toEqual(second);
    });



    it.each(['', 'Elena'])('uses one linked scope for hits, counts and values with text "%s"', async text => {
        const semantic = harness.get(OntologySemanticService);
        const link     = getLinkType(pilot, person);
        const links    = mockLinkTypes(semantic, [link]);

        const key    = Ontology.Object.PK.parse('P-2');
        const target = Ontology.Object.createRid(person.rid, key);

        const scope = Ontology.Query.Scope.parse({
            text,
            filters: [
                {
                    type: 'objectType',
                    rids: [person.rid],
                },
                {
                    type: 'linkedTo',
                    links: [{
                        linkTypeRid: link.rid,
                        direction:   'reverse',
                    }],
                    targetScope: {
                        text: 'Marin',
                        filters: [{
                            type: 'objectType',
                            rids: [pilot.rid],
                        }],
                    },
                },
            ],
        });

        try {
            const hits   = await queries.quickSearch(principal, Quicksearch.Request.parse(scope));
            const counts = await queries.getFilterCounts(principal, scope);

            const values = await queries.getFilterValues(principal, Quicksearch.FilterValues.Request.parse({
                ...scope,
                property: 'city',
            }));

            expect(hits.items.map(item => item.rid)).toEqual([target]);
            expect(counts.steps[1]).toEqual({
                before: 2,
                after:  1,
            });
            expect(values.items).toEqual(['Paris']);

            links.mockResolvedValueOnce([]);

            await expect(queries.quickSearch(principal, Quicksearch.Request.parse(scope)))
                .rejects.toBeInstanceOf(BadRequestException);
        }
        finally {
            links.mockRestore();
        }
    });



    it('follows directions between objects of the same type and filters the backing object', async () => {
        const semantic = harness.get(OntologySemanticService);
        const crew = Ontology.LinkType.Schema.parse({
            ...getLinkType(pilot, pilot),
            backing: {
                kind:          'object',
                objectTypeRid: flights.rid,
                foreignKeys: {
                    from: 'captain',
                    to:   'copilot',
                },
            },
        });

        const profile = getLinkType(pilot, person);
        const links   = mockLinkTypes(semantic, [crew, profile]);

        async function search(filter: Ontology.Query.Filter.LinkedTo) {
            vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([pilot, person, flights]);

            const request = Quicksearch.Request.parse({
                filters: [
                    {
                        type: 'objectType',
                        rids: [pilot.rid],
                    },
                    filter,
                ],
            });

            const { items } = await queries.quickSearch(principal, request);

            return items.map(item => Ontology.Object.getPrimaryKey(item.rid)).sort();
        }

        function crewOn(direction: Ontology.LinkType.Direction, flight: string) {
            return Ontology.Query.Filter.LinkedTo.Schema.parse({
                type: 'linkedTo',
                links: [{
                    linkTypeRid: crew.rid,
                    direction,
                    backingScope: {
                        filters: [{
                            type:          'property',
                            objectTypeRid: flights.rid,
                            property:      'id',
                            operator:      'in',
                            values:        [flight],
                        }],
                    },
                }],
                targetScope: {},
            });
        }

        try {
            expect(await search(crewOn('forward', 'F-1'))).toEqual(['P-1']);
            expect(await search(crewOn('reverse', 'F-1'))).toEqual(['P-2']);
            expect(await search(crewOn('both', 'F-1'))).toEqual(['P-1', 'P-2']);
            expect(await search(crewOn('both', 'F-0'))).toEqual([]);

            const linked = Ontology.Query.Filter.LinkedTo.Schema.parse({
                type: 'linkedTo',
                targetScope: {
                    filters: [
                        {
                            type: 'objectType',
                            rids: [pilot.rid],
                        },
                        {
                            type:  'linkedTo',
                            links: [{ linkTypeRid: profile.rid }],
                            targetScope: { text: 'Marin' },
                        },
                    ],
                },
            });

            expect(await search(linked)).toEqual(['P-1']);

            const backed = crewOn('both', 'F-1');

            // No object stores this link, so there's nothing for the scope to match.
            expect(await search({
                ...backed,
                links: [{
                    ...backed.links![0],
                    linkTypeRid: profile.rid,
                }],
            })).toEqual([]);
        }
        finally {
            links.mockRestore();
        }
    });



    it('keeps the objects another type links to, unless the caller cannot read that type', async () => {
        const request = Quicksearch.Request.parse({
            filters: [
                {
                    type: 'objectType',
                    rids: [person.rid],
                },
                {
                    type:          'referencedBy',
                    objectTypeRid: pilot.rid,
                    property:      'id',
                    filters:       [{
                        type:          'property',
                        objectTypeRid: pilot.rid,
                        property:      'city',
                        operator:      'in',
                        values:        ['Paris'],
                    }],
                },
            ],
        });

        const result = await queries.quickSearch(principal, request);
        const counts = await queries.getFilterCounts(principal, {
            text:    '',
            filters: request.filters,
        });

        expect(result.items.map(item => Ontology.Object.getPrimaryKey(item.rid))).toEqual(['P-2']);
        expect(counts.steps[1]).toEqual({
            before: 2,
            after:  1,
        });

        const semantic = harness.get(OntologySemanticService);
        vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([person]);

        await expect(queries.quickSearch(principal, request)).rejects.toBeInstanceOf(NotFoundException);
    });



    it('lists distinct property values only for a single readable live type', async () => {
        const request = Quicksearch.FilterValues.Request.parse({
            property: 'firstName',
            filters:  [{
                type: 'objectType',
                rids: [person.rid],
            }],
        });

        expect((await queries.getFilterValues(principal, request)).items).toEqual(['Elena']);

        const semantic = harness.get(OntologySemanticService);
        vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([pilot]);

        await expect(queries.getFilterValues(principal, request)).rejects.toBeInstanceOf(NotFoundException);

        vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([pilot]);

        await expect(queries.getFilterCounts(principal, {
            text:    request.text,
            filters: request.filters,
        })).rejects.toBeInstanceOf(NotFoundException);
    });



    it.each([
        ['NeSc', ['P-1']],
        ['%', []],
        ['_', []],
    ] as const)('matches a literal substring "%s" in rows and filter counts', async (value, keys) => {
        const request = Quicksearch.Request.parse({
            filters: [
                {
                    type: 'objectType',
                    rids: [person.rid],
                },
                {
                    type:          'property',
                    objectTypeRid: person.rid,
                    property:      'lastName',
                    operator:      'contains',
                    value,
                },
            ],
        });

        const result = await queries.quickSearch(principal, request);
        const counts = await queries.getFilterCounts(principal, request);

        expect(result.items.map(item => Ontology.Object.getPrimaryKey(item.rid))).toEqual(keys);
        expect(counts.steps[1]).toEqual({
            before: 2,
            after:  keys.length,
        });
    });



    it('returns an empty page beyond the last filtered match', async () => {
        const request = Quicksearch.Request.parse({
            text: 'ele',
            filters: [
                {
                    type: 'objectType',
                    rids: [person.rid],
                },
                {
                    type:          'property',
                    objectTypeRid: person.rid,
                    property:      'city',
                    operator:      'in',
                    values:        ['Paris'],
                },
            ],
            page: { offset: 10 },
        });

        const result = await queries.quickSearch(principal, request);

        expect(result.items).toEqual([]);
        expect(result.nextOffset).toBeNull();
    });



    it('preserves selected columns and applies ParadeDB operators to logical type names', async () => {
        const request = SQL.Request.parse({
            sql: `SELECT "lastName", pdb.score(id) AS score FROM "Person"
                  WHERE "lastName" &&& 'ionesu'::pdb.fuzzy(1) ORDER BY score DESC`,
        });

        const result = await queries.query(principal, request);

        expect(result.columns.map(column => column.name)).toEqual(['lastName', 'score']);
        expect(result.rows).toEqual([['Ionescu', expect.any(Number)]]);
    });

    it.each([
        'DELETE FROM "Person"',
        'SELECT * FROM objects.hidden',
        'SELECT * FROM objects.search',
        'SELECT __search_fields FROM "Person"',
        'SELECT * FROM "Unknown"',
        'SELECT * FROM "Person"; SELECT * FROM "Pilot"',
        'SELECT current_database() FROM "Person"',
    ])('refuses SQL outside the read contract: %s', async statement => {
        const request = SQL.Request.parse({ sql: statement });

        await expect(queries.query(principal, request)).rejects.toBeInstanceOf(BadRequestException);
    });
});
