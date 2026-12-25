import {
    BadRequestException,
    ConflictException,
    Injectable,
    RequestTimeoutException,
} from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { CompiledQuery, sql, type RawBuilder } from 'kysely';
import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectDatabase } from './object.database';
import { getSelect } from './query/select';
import { getConditions, getMatches, getPropertyJoin, getTable, type Top } from './search/match';

import API         = Ontology.API.Query;
import ObjectType  = Ontology.ObjectType;
import OObject     = Ontology.Object;
import Property    = Ontology.Property;
import Quicksearch = Ontology.Quicksearch;
import Tables      = OntologyStorageService.Tables;

const FACET_LIMIT = 100;
const VALUE_LIMIT = 100;
const MAX_LINKS   = 2_000;

interface MetaRow {
    objectTypeRid: ObjectType.Rid;
    primaryKey:    OObject.PK;
    title:         string;
}

interface GroupRow {
    value:       Property.Value;
    primaryKeys: OObject.PK[];
}

interface SearchRow {
    hits:  MetaRow[];
    facet: Quicksearch.Response['facet'] | null;
}

interface CellsRow {
    types:   string[];
    present: boolean | null;
    cells:   Property.Value[];
}

interface LinkRow {
    query: number;
    row:   ObjectRepository.Match;
}

// Reads objects from the tables Ontology Storage keeps. `tables` are the types the caller may read, so a type that
// isn't there is one it can't see.
@Injectable()
export class ObjectRepository extends Repository<unknown> {

    protected override readonly connectionName = ObjectDatabase.connectionName;



    // ── Objects ──────────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async get(principal: Principal, tables: Tables, rid: OObject.Rid): Promise<OObject | null> {

        const source = tables[OObject.getTypeRid(rid)];

        if (!source)
            return null;

        const { objectType, table } = source;
        const columns = Object.keys(objectType.properties).map(name => sql.id(name));

        const [object] = await this.run(sql<Omit<OObject, 'rid'>>`
            select ${getTitle(objectType)} as title,
                   ${getProperties(objectType.properties)} as properties
            from (
                select ${sql.join(columns)} from ${table} where ${getKey(objectType)} = ${OObject.getPrimaryKey(rid)}
            ) t
        `);

        if (!object)
            return null;

        return {
            rid,
            ...object,
        };
    }



    // Reads no other property than the title: there can be thousands of objects.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getMetas(principal: Principal, tables: Tables, rids: OObject.Rid[]): Promise<OObject.Meta[]> {

        const queries: RawBuilder<MetaRow>[] = [];

        for (const [objectTypeRid, primaryKeys] of Object.entries(getPrimaryKeys(rids))) {
            const source = tables[objectTypeRid];

            if (!source)
                continue;

            const { objectType, table } = source;
            const key = getKey(objectType);

            queries.push(sql`
                select ${objectTypeRid}::text as "objectTypeRid",
                       ${key} as "primaryKey",
                       ${getTitle(objectType)} as title
                from ${table}
                where ${key} = any(${[...primaryKeys]})
            `);
        }

        if (!queries.length)
            return [];

        const rows = await this.run(sql.join<MetaRow>(queries, sql` union all `));

        return rows.map(toMeta);
    }



    // Objects of one type, by their value for one property. The biggest group comes first.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async group(
        principal: Principal,
        tables:    Tables,
        request:   API.GroupObjects.Request,
    ): Promise<API.GroupObjects.Response['groups']> {

        const { rids, property } = request;

        const { objectType, table } = getTable(tables, OObject.getTypeRid(rids[0]));

        const key   = getKey(objectType);
        const value = getValue(property, objectType.properties[property]);

        const rows = await this.run(sql<GroupRow>`
            select to_jsonb(${value}) as value,
                   jsonb_agg(${key}) as "primaryKeys"
            from ${table}
            where ${key} = any(${rids.map(OObject.getPrimaryKey)})
            group by 1
            order by count(*) desc, 1
        `);

        return rows.map(({ value, primaryKeys }) => ({
            value,
            rids: primaryKeys.map(primaryKey => OObject.createRid(objectType.rid, primaryKey)),
        }));
    }



    // ── Search ───────────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async search(
        principal: Principal,
        tables:    Tables,
        request:   Quicksearch.Request,
    ): Promise<Quicksearch.Response> {

        const { text, filters, sort, page, facet } = request;

        const live  = Object.values(tables);
        const first = filters[0];

        const selected = first?.type === 'objectType'
            ? live.filter(({ objectType }) => first.rids.includes(objectType.rid))
            : live;

        const onlyTypes = !text && (!first || (first.type === 'objectType' && filters.length === 1));

        let top: Top | undefined;

        // Text, property filters, a property sort and a facet need every object.
        if (onlyTypes && !facet && sort?.by !== 'property')
            top = {
                count:     page.offset + page.limit + 1,
                direction: getDirection(sort),
            };

        const { matches, tier } = getMatches(selected, text, top);

        const conditions = getConditions(filters, tables);
        const where      = conditions.length ? sql`where ${sql.join(conditions, sql` and `)}` : sql``;

        // Only a single selected type can have property conditions, a property sort or a facet.
        let join         = sql``;
        let distribution = sql`null`;

        if (first?.type === 'objectType' && (filters.length > 1 || sort?.by === 'property' || facet)) {
            const source = getTable(tables, first.rids[0]);

            join = getPropertyJoin(source);

            if (facet)
                distribution = getDistribution(facet, source.objectType, join, conditions);
        }

        const [{ hits, facet: buckets }] = await this.run(sql<SearchRow>`
            with matches as not materialized (${matches}), hits as (
                select s.rid as "objectTypeRid", s.primary_key as "primaryKey", s.title
                from matches s ${join} ${where}
                order by ${getOrder(sort, text, filters, tier)}
                limit ${page.limit + 1} offset ${page.offset}
            )
            select coalesce((select jsonb_agg(hits) from hits), '[]'::jsonb) as hits,
                   ${distribution} as facet
        `);

        return {
            items:          hits.slice(0, page.limit).map(toMeta),
            objectTypeRids: live.map(({ objectType }) => objectType.rid),
            nextOffset:     hits.length > page.limit ? page.offset + page.limit : null,
            facet:          buckets ?? undefined,
        };
    }



    // How many objects are left before and after each filter.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getFilterCounts(
        principal: Principal,
        tables:    Tables,
        request:   Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {

        const { text, filters } = request;

        const { matches } = getMatches(Object.values(tables), text);

        const first  = filters[0];
        const counts = [sql`count(*)::int`];

        let from       = sql`(${matches}) s`;
        let conditions = getConditions(filters, tables);

        if (first?.type === 'objectType' && filters.length > 1) {
            const source = getTable(tables, first.rids[0]);

            if (text) {
                from = sql`${from} ${getPropertyJoin(source)}`;
            }
            else {
                // The live table is the entire population after the type step.
                counts.unshift(sql`(select count(*)::int from ${from})`);
                from = sql`${source.table} t`;
                conditions = conditions.slice(1);
            }
        }

        for (const index of conditions.keys()) {
            const prefix = sql.join(conditions.slice(0, index + 1), sql` and `);

            counts.push(sql`count(*) filter (where ${prefix})::int`);
        }

        const [result] = await this.run(sql<{ counts: number[] }>`
            select array[${sql.join(counts)}] as counts
            from ${from}
        `);

        return {
            steps: filters.map((_, index) => ({
                before: result.counts[index],
                after:  result.counts[index + 1],
            })),
        };
    }



    // The values a property has among the objects the earlier filters leave.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getFilterValues(
        principal: Principal,
        tables:    Tables,
        request:   Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        const { text, filters, property } = request;

        const first = filters[0];

        if (first?.type !== 'objectType')
            throw new BadRequestException('Select an object type first');

        const source = getTable(tables, first.rids[0]);
        const { objectType, table } = source;

        const column = sql.id('t', property);
        const value  = isPrecise(objectType.properties[property]) ? sql`value::text` : sql`value`;

        // The live table already scopes the first, object-type filter.
        const conditions = getConditions(filters, tables).slice(1);
        conditions.push(sql`${column} is not null`);

        if (text) {
            const { matches } = getMatches([source], text);
            const key = sql.id('t', objectType.primaryKey);

            conditions.push(sql`${key}::text in (select primary_key from (${matches}) s)`);
        }

        const rows = await this.run(sql<{ value: NonNullable<Property.Value> }>`
            select to_jsonb(${value}) as value
            from (
                select distinct ${column} as value
                from ${table} t
                where ${sql.join(conditions, sql` and `)}
                order by 1
                limit ${VALUE_LIMIT}
            ) choices
        `);

        return {
            values: rows.map(row => row.value),
        };
    }



    // ── Queries ──────────────────────────────────────────────────────────────────────────────────────────────────────

    // A user's own SELECT, over object types instead of tables.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async query(
        principal: Principal,
        tables:    Tables,
        request:   Ontology.Query.Request,
    ): Promise<Ontology.Query.Response> {

        const { sql: statement, page } = request;

        const { query, names } = await getSelect(statement, tables);

        // Positional aliases preserve duplicate output names. The left join supplies types for an empty page.
        const columns = names.map((_, index) => sql.id(`c${index}`));
        const types   = columns.map(column => sql`pg_typeof(p.${column})::text`);
        const cells   = columns.map(column => sql`
            case when pg_typeof(p.${column}) in ('bigint'::regtype, 'numeric'::regtype)
                 then to_jsonb(p.${column}::text)
                 else to_jsonb(p.${column})
            end
        `);

        const rows = await this.run(sql<CellsRow>`
            with results (${sql.join(columns)}) as (${query}),
            page as (
                select true as present, * from results
                limit ${page.limit + 1} offset ${page.offset}
            )
            select array[${sql.join(types)}] as types, p.present, array[${sql.join(cells)}] as cells
            from (values (1)) anchor(i) left join page p on true
        `);

        const data = rows.filter(row => row.present).map(row => row.cells);

        return {
            columns: names.map((name, index) => ({
                name,
                type: rows[0].types[index],
            })),
            rows:       data.slice(0, page.limit),
            nextOffset: data.length > page.limit ? page.offset + page.limit : null,
        };
    }



    // Follows links. Each row has the primary keys one query matched, by variable.
    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async match(
        principal: Principal,
        tables:    Tables,
        links:     GQL.Schema['links'],
        queries:   GQL.Query[],
    ): Promise<{ rows: LinkRow[]; partial: boolean }> {

        if (!queries.length)
            return {
                rows:    [],
                partial: false,
            };

        const nodes: GQL.Schema['nodes'] = {};

        for (const [rid, { objectType, table }] of Object.entries(tables))
            nodes[rid] = {
                table: table.compile(this.trx).sql,
                key:   objectType.primaryKey,
            };

        const parameters: GQL.Compiler.Parameter[] = [];

        const branches = queries.map((query, index) => {
            const { text } = query.compile('postgres', { nodes, links }, parameters);

            return `select ${index} as query, to_jsonb(match) as row from (${text}) match`;
        });

        const text  = `${branches.join(' union all ')} limit ${MAX_LINKS + 1}`;
        const query = CompiledQuery.raw(text, parameters) as CompiledQuery<LinkRow>;

        const { rows } = await this.trx.executeQuery(query).catch(rethrowQueryError);

        return {
            rows:    rows.slice(0, MAX_LINKS),
            partial: rows.length > MAX_LINKS,
        };
    }



    private async run<Row>(query: RawBuilder<Row>): Promise<Row[]> {

        const { rows } = await query.execute(this.trx).catch(rethrowQueryError);

        return rows;
    }
}

export namespace ObjectRepository {

    export type Match = Record<string, OObject.PK>;
}



// By object type.
export function getPrimaryKeys(rids: Iterable<OObject.Rid>) {

    const keys: Record<ObjectType.Rid, Set<OObject.PK>> = {};

    for (const rid of rids) {
        const objectTypeRid = OObject.getTypeRid(rid);

        keys[objectTypeRid] ??= new Set();
        keys[objectTypeRid].add(OObject.getPrimaryKey(rid));
    }

    return keys;
}



// What the user asked for is part of the SQL, so its mistakes are theirs to hear about.
function rethrowQueryError(error: unknown): never {

    if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
        if (error.code === '57014')
            throw new RequestTimeoutException('Query exceeded the time limit');

        if (error.code === '42703')
            throw new ConflictException('A property is missing from the live index. Check indexing status and retry after reindexing.');

        if (error.code.startsWith('22') || error.code.startsWith('42'))
            throw new BadRequestException('Check your columns, expressions and value types');
    }

    throw error;
}



function toMeta({ objectTypeRid, primaryKey, title }: MetaRow): OObject.Meta {
    return {
        rid: OObject.createRid(objectTypeRid, primaryKey),
        title,
    };
}



function getKey({ primaryKey }: ObjectType) {
    return sql`${sql.id(primaryKey)}::text`;
}



function getTitle(objectType: ObjectType) {
    return sql`coalesce(nullif(${sql.id(objectType.titleProperty)}::text, ''), ${getKey(objectType)})`;
}



// JSON would round these: they go out as text.
function isPrecise(property: Property | undefined): boolean {
    return property?.type === 'long' || property?.type === 'decimal';
}



function getValue(name: Property.ApiName, property: Property | undefined) {
    return isPrecise(property) ? sql`${sql.id(name)}::text` : sql.id(name);
}



function getProperties(properties: ObjectType['properties']) {

    const fields: RawBuilder<unknown>[] = [];

    for (const [name, property] of Object.entries(properties)) {
        if (isPrecise(property))
            fields.push(sql`jsonb_build_object(${name}::text, ${getValue(name, property)})`);
    }

    return sql.join([sql`to_jsonb(t.*)`, ...fields], sql` || `);
}



function getDistribution(
    facet:      NonNullable<Quicksearch.Request['facet']>,
    objectType: ObjectType,
    join:       RawBuilder<unknown>,
    conditions: RawBuilder<unknown>[],
) {

    const property = objectType.properties[facet.property] as Property | undefined;
    const scope    = conditions.slice(0, facet.position);
    const asText   = typeof facet.interval === 'number' || isPrecise(property);
    const output   = asText ? sql`value::text` : sql`value`;

    return sql`(
        select coalesce(jsonb_agg(jsonb_build_object('value', ${output}, 'count', count)), '[]'::jsonb)
        from (
            select ${getFacetValue(facet, property?.type)} as value, count(*)::int as count
            from matches s ${join}
            where ${sql.join(scope, sql` and `)}
            group by 1 order by 2 desc, 1 limit ${FACET_LIMIT}
        ) bucket
    )`;
}



function getFacetValue(facet: NonNullable<Quicksearch.Request['facet']>, type: Property.Type | undefined) {

    const column = sql.id('t', facet.property);

    if (typeof facet.interval === 'number')
        return sql`floor(${column}::numeric / ${facet.interval}) * ${facet.interval}::numeric`;

    if (facet.interval)
        return sql`date_trunc(${facet.interval}, ${column}::timestamp)::date::text`;

    if (type === 'date' || type === 'timestamp')
        return sql`${column}::text`;

    return column;
}



function getDirection(sort: Quicksearch.Sort | undefined): RawBuilder<unknown> {
    return sort && 'direction' in sort && sort.direction === 'desc' ? sql`desc` : sql`asc`;
}



function getOrder(
    sort:    Quicksearch.Sort | undefined,
    text:    string,
    filters: Quicksearch.Filter[],
    tier:    RawBuilder<unknown>,
) {

    const fields: RawBuilder<unknown>[] = [];

    const direction = getDirection(sort);

    if (sort?.by === 'property') {
        fields.push(sql`${sql.id('t', sort.property)} ${direction} nulls last`);
    }
    else {
        if (sort?.by === 'objectType')
            fields.push(sql`s.name ${direction}`);

        if (text && (!sort || sort.by === 'relevance')) {
            fields.push(sql`${tier} asc`);

            if (filters[0]?.type === 'objectType' && filters[0].rids.length === 1)
                fields.push(sql`s.score desc`);
        }

        fields.push(sql`left(s.title, ${sql.lit(OntologyStorageService.TITLE_SORT_LENGTH)}) ${direction}`);
    }

    fields.push(sql`s.rid`, sql`s.primary_key`);

    return sql.join(fields);
}
