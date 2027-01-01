import { BadRequestException, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql, type RawBuilder } from 'kysely';
import { Foundations, Ontology } from '@quarry/shared/domain';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { ObjectDatabase } from './object.database';
import { rethrowQueryError } from './query/errors';
import type { Sources } from './query/joins';
import { getSelect } from './query/select';
import { ScopeCompiler } from './scope/compiler';
import { containsText, getRankedCandidates, getTable } from './scope/match';

import Pagination  = Foundations.Pagination;
import API         = Ontology.API.Object;
import ObjectType  = Ontology.ObjectType;
import OObject     = Ontology.Object;
import Property    = Ontology.Property;
import Quicksearch = Ontology.Query.Quicksearch;
import Sort        = Ontology.Query.Sort;
import SQL         = Ontology.Query.SQL;
import Tables      = OntologyStorageService.Tables;

const INITIAL_CANDIDATE_LIMIT = 64;
const MAX_CANDIDATE_LIMIT     = 4096;
const CANDIDATE_GROWTH        = 4;

interface MetaRow {
    objectTypeRid: ObjectType.Rid;
    primaryKey:    OObject.PK;
    title:         string;
}

interface RankedPage {
    hits:           MetaRow[];
    candidatesFull: boolean;
}

interface GroupRow {
    value:       Property.Value;
    primaryKeys: OObject.PK[];
}

interface CellsRow {
    types:   string[];
    present: boolean | null;
    cells:   Property.Value[];
}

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



    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async group(
        principal: Principal,
        tables:    Tables,
        request:   API.Group.Request,
    ): Promise<API.Group.Response['groups']> {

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
        sources:   Sources,
        request:   Quicksearch.Request,
    ): Promise<Quicksearch.Response> {

        const { sort, page, ...scope } = request;
        const { tables } = sources;

        const compiler   = new ScopeCompiler(this.trx, sources);
        const relevance  = scope.text && (!sort || sort.by === 'relevance');
        const candidates = relevance ? getRankedCandidates(scope.text) : undefined;

        const matches = compiler.compile(scope, {
            ranked:   candidates ? sql`candidates` : undefined,
            property: sort?.by === 'property' ? sort.property : undefined,
            top: {
                count:     page.offset + page.limit + 1,
                direction: getDirection(sort),
            },
        });

        const order = candidates ? sql`s.score desc, s.id` : getOrder(sort);

        const hits = sql<MetaRow>`
            select s.rid as "objectTypeRid", s.primary_key as "primaryKey", s.title
            from (${matches}) s
            order by ${order}
            limit ${page.limit + 1} offset ${page.offset}
        `;

        const rows = candidates
            ? await this.getRankedPage(candidates, hits, page)
            : await this.run(hits);

        const { items, nextOffset } = Pagination.Offset.toPage(rows, page);

        return {
            items:          items.map(toMeta),
            objectTypeRids: Object.values(tables).map(({ objectType }) => objectType.rid),
            nextOffset,
        };
    }



    private async getRankedPage(
        candidates: RawBuilder<unknown>,
        hits:       RawBuilder<MetaRow>,
        page:       Pagination.Offset.Page,
    ): Promise<MetaRow[]> {

        let limit = Math.max(INITIAL_CANDIDATE_LIMIT, page.offset + page.limit + 1);

        while (limit <= MAX_CANDIDATE_LIMIT) {
            const [result] = await this.run(sql<RankedPage>`
                with candidates as materialized (
                    ${candidates}
                    order by score desc, id
                    limit ${limit}
                )
                select (select count(*) from candidates) = ${limit} as "candidatesFull",
                       array(select row_to_json(h) from (${hits}) h) as hits
            `);

            // A short page is final only once the index has run out of candidates.
            if (result.hits.length > page.limit || !result.candidatesFull)
                return result.hits;

            limit *= CANDIDATE_GROWTH;
        }

        // Sparse scopes and deep pages can require the complete eligible set.
        return this.run(sql<MetaRow>`
            with candidates as not materialized (${candidates})
            ${hits}
        `);
    }



    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getFilterCounts(
        principal: Principal,
        sources:   Sources,
        request:   Quicksearch.FilterCounts.Request,
    ): Promise<Quicksearch.FilterCounts.Response> {

        const { filters } = request;

        const compiler = new ScopeCompiler(this.trx, sources);
        const [result] = await this.run(compiler.compileCounts(request));

        return {
            steps: filters.map((_, index) => ({
                before: result.counts[index],
                after:  result.counts[index + 1],
            })),
            total: result.counts[filters.length],
        };
    }



    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async getFilterValues(
        principal: Principal,
        sources:   Sources,
        request:   Quicksearch.FilterValues.Request,
    ): Promise<Quicksearch.FilterValues.Response> {

        const { property, search, page, ...scope } = request;
        const first = scope.filters[0];

        if (first?.type !== 'objectType')
            throw new BadRequestException('Select an object type first');

        const { objectType } = getTable(sources.tables, first.rids[0]);

        const compiler = new ScopeCompiler(this.trx, sources);
        const matches  = compiler.compile(scope, { property });

        const value = isPrecise(objectType.properties[property]) ? sql`value::text` : sql`value`;
        const where = search ? sql`and ${containsText(sql`s.value`, search)}` : sql``;

        const rows = await this.run(sql<{ value: NonNullable<Property.Value> }>`
            select to_jsonb(${value}) as value
            from (
                select distinct s.value
                from (${matches}) s
                where s.value is not null ${where}
                order by 1
                limit ${page.limit + 1} offset ${page.offset}
            ) choices
        `);

        const values = rows.map(row => row.value);

        return Pagination.Offset.toPage(values, page);
    }



    // ── Queries ──────────────────────────────────────────────────────────────────────────────────────────────────────

    @Transactional(ObjectDatabase.connectionName)
    @Repository.Operation()
    public async query(
        principal: Principal,
        tables:    Tables,
        request:   SQL.Request,
    ): Promise<SQL.Response> {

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



    private async run<Row>(query: RawBuilder<Row>): Promise<Row[]> {

        const { rows } = await query.execute(this.trx).catch(rethrowQueryError);

        return rows;
    }
}



export function getPrimaryKeys(rids: Iterable<OObject.Rid>) {

    const keys: Record<ObjectType.Rid, Set<OObject.PK>> = {};

    for (const rid of rids) {
        const objectTypeRid = OObject.getTypeRid(rid);

        keys[objectTypeRid] ??= new Set();
        keys[objectTypeRid].add(OObject.getPrimaryKey(rid));
    }

    return keys;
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



function getDirection(sort: Sort | undefined): RawBuilder<unknown> {
    return sort && 'direction' in sort && sort.direction === 'desc' ? sql`desc` : sql`asc`;
}



function getOrder(sort: Sort | undefined) {

    const fields: RawBuilder<unknown>[] = [];

    const direction = getDirection(sort);

    if (sort?.by === 'property') {
        fields.push(sql`s.value ${direction} nulls last`);
    }
    else {
        if (sort?.by === 'objectType')
            fields.push(sql`s.name ${direction}`);

        fields.push(sql`left(s.title, ${sql.lit(OntologyStorageService.TITLE_SORT_LENGTH)}) ${direction}`);
    }

    fields.push(sql`s.rid`, sql`s.primary_key`);

    return sql.join(fields);
}
