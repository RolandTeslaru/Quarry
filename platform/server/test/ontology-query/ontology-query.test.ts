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



function getType(apiName: string, parentRid: Library.Project.Rid) {

    const properties = Object.fromEntries(
        ['id', 'firstName', 'lastName', 'city'].map(name => [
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
        titleProperty:     'firstName',
        properties,
    });
}



describe('Ontology Query reads on the tabular index', () => {

    let harness:   MainServerHarness;
    let queries:   OntologyQueryService;
    let principal: Principal.User;
    let person:    Ontology.ObjectType;
    let pilot:     Ontology.ObjectType;
    let aircraft:  Ontology.ObjectType;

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

        const storage  = harness.get(OntologyStorageService);
        const semantic = harness.get(OntologySemanticService);

        const objectTypes = [person, pilot, aircraft];

        vi.spyOn(semantic.objectTypes, 'getAll').mockResolvedValue(objectTypes);

        const pool  = new Pool({ connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_MIGRATION_URL') });
        const owner = new Kysely({ dialect: new PostgresDialect({ pool }) });

        try {
            for (const objectType of objectTypes) {
                await sql`
                    insert into library.resource (rid, type, name, parent_rid, created_by)
                    values (${objectType.rid}, 'object-type', ${objectType.name}, ${project.rid}, ${principal.userRid})
                `.execute(db());

                if (objectType.rid === aircraft.rid)
                    continue;

                const opened = await storage.generations.open(objectType, Forge.Job.createRid(), vi.fn());

                await sql`
                    insert into ${sql.id(opened.schema, opened.table)} (id, "firstName", "lastName", city)
                    values ('P-1', 'Elena', 'Ionescu', 'Bucharest'), ('P-2', 'Elena', 'Marin', 'Paris')
                `.execute(owner);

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
        const link = Ontology.LinkType.Schema.parse({
            ...person,
            type: 'link-type',
            rid:  Ontology.LinkType.createRid(),
            sides: {
                from: {
                    objectTypeRid: pilot.rid,
                    displayName:   'Person',
                    apiName:       'person',
                },
                to: {
                    objectTypeRid: person.rid,
                    displayName:   'Pilot',
                    apiName:       'pilot',
                },
            },
            backing: {
                kind: 'foreign-key',
                foreignKey: {
                    side:     'from',
                    property: 'id',
                },
                oneToOne: true,
            },
        });

        const links = vi.spyOn(semantic.linkTypes, 'list').mockResolvedValue({
            linkTypes:  [link],
            nextOffset: null,
        });
        const primaryKey = Ontology.Object.PK.parse('P-1');
        const start  = Ontology.Object.createRid(pilot.rid, primaryKey);
        const target = Ontology.Object.createRid(person.rid, primaryKey);

        try {
            const neighbors = await queries.wayfinder.getNeighbors(principal, { starts: [start] });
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
            expect(neighbors.types[person.rid]).not.toHaveProperty('properties');
            expect(reverse).not.toHaveProperty('items');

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
            expect(graph.types[person.rid]).not.toHaveProperty('properties');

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

            const restricted = await queries.wayfinder.getNeighbors(principal, { starts: [start] });

            expect(restricted.links).toEqual([]);
            expect(restricted.types).toEqual({});
            expect(restricted.hops).toEqual([]);
        }
        finally {
            links.mockRestore();
        }
    });

    it('excludes unreadable types and unpublished generations from hits, type options and field searches', async () => {
        const semantic = harness.get(OntologySemanticService);
        const owner    = new Pool({ connectionString: requireEnv('HOLOCRON_TABULAR_INDEX_MIGRATION_URL') });

        try {
            await owner.query(`
                insert into objects.search (object_type_rid, generation, primary_key, search_text, fields)
                values ($1, 2, 'P-1', 'Elena Private', '{"firstName":"Elena","lastName":"Private"}')
            `, [person.rid]);

            vi.mocked(semantic.objectTypes.getAll).mockResolvedValueOnce([person]);

            const search = Ontology.Quicksearch.Request.parse({ text: 'Elena' });
            const result = await queries.quickSearch(principal, search);

            expect(result.objectTypeRids).toEqual([person.rid]);
            expect(result.items.map(item => Ontology.Object.getPrimaryKey(item.rid))).toEqual(['P-1', 'P-2']);

            const statement = Ontology.Query.Request.parse({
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
        const request = Ontology.Query.Request.parse({ sql: 'SELECT "lastName" FROM "Person" ORDER BY id' });

        catalog.mockResolvedValueOnce([current]);

        const result = await queries.query(principal, request);

        expect(result.rows).toEqual([['Ionescu'], ['Marin']]);

        catalog.mockResolvedValueOnce([current]);

        const missing = Ontology.Query.Request.parse({ sql: 'SELECT "fullName" FROM "Person"' });

        await expect(queries.query(principal, missing)).rejects.toBeInstanceOf(ConflictException);
    });

    it('matches across properties and keeps separate identities when primary keys coincide', async () => {
        const first = Ontology.Quicksearch.Request.parse({
            text: 'elena ionesu',
            page: { limit: 1 },
        });

        const second = Ontology.Quicksearch.Request.parse({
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
        const search  = (page: object) => queries.quickSearch(principal, Ontology.Quicksearch.Request.parse({ filters, sort, page }));

        const { items: all } = await search({ limit: 100 });

        const paged: Ontology.Object.Rid[] = [];
        let offset: number | null = 0;

        while (offset !== null) {
            const page: Ontology.Quicksearch.Response = await search({ offset, limit: 1 });

            paged.push(...page.items.map(item => item.rid));
            offset = page.nextOffset;
        }

        expect(all).toHaveLength(only.length || 4);
        expect(paged).toEqual(all.map(item => item.rid));
    });

    it('finds an object whose key has no words by its exact key only', async () => {
        const { items } = await queries.quickSearch(principal, Ontology.Quicksearch.Request.parse({ text: '!!!' }));

        expect(items).toEqual([]);
    });

    it.each(['', 'Elena'])('counts each applied filter in order for text "%s"', async text => {
        const filters: Ontology.Quicksearch.Filter[] = [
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

        const options = await queries.getFilterValues(principal, {
            text,
            filters,
            property: Ontology.Property.ApiName.parse('lastName'),
        });

        expect(options.values).toEqual(['Marin']);
    });



    it('keeps the objects another type links to, unless the caller cannot read that type', async () => {
        const request = Ontology.Quicksearch.Request.parse({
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
        const request: Ontology.Quicksearch.FilterValues.Request = {
            text:     '',
            property: Ontology.Property.ApiName.parse('firstName'),
            filters:  [{
                type: 'objectType',
                rids: [person.rid],
            }],
        };

        expect((await queries.getFilterValues(principal, request)).values).toEqual(['Elena']);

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
        const request = Ontology.Quicksearch.Request.parse({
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



    it('returns only the requested facet when a filtered page is beyond the last match', async () => {
        const request = Ontology.Quicksearch.Request.parse({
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
            facet: {
                property: 'city',
                position: 1,
            },
        });

        const result = await queries.quickSearch(principal, request);

        expect(result.items).toEqual([]);
        expect(result.nextOffset).toBeNull();
        expect(result.facet).toEqual([
            {
                value: 'Bucharest',
                count: 1,
            },
            {
                value: 'Paris',
                count: 1,
            },
        ]);
    });

    it('preserves selected columns and applies ParadeDB operators to logical type names', async () => {
        const request = Ontology.Query.Request.parse({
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
        const request = Ontology.Query.Request.parse({ sql: statement });

        await expect(queries.query(principal, request)).rejects.toBeInstanceOf(BadRequestException);
    });
});
