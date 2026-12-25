import { BadRequestException, NotFoundException } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';

import Quicksearch = Ontology.Quicksearch;

type Table  = OntologyStorageService.Table;
type Tables = OntologyStorageService.Tables;

const MIN_FUZZY_LENGTH = 4;
const MAX_TOKENS       = 24;



// One the caller can't read isn't there either.
export function getTable(tables: Tables, rid: Ontology.ObjectType.Rid): Table {

    const table = tables[rid];

    if (!table)
        throw new NotFoundException('Object type not found');

    return table;
}



// The first objects of each type by title: enough for a page when nothing else narrows or orders them.
export interface Top {
    count:     number;
    direction: RawBuilder<unknown>;
}

export function getMatches(tables: readonly Table[], text: string, top?: Top) {

    const match  = getMatch(text);
    const source = match.predicate ? getSearched(tables, match.predicate, match.score) : getUnsearched(tables, top);

    const matches = sql`select * from (${source}) s where ${match.matches}`;

    return {
        matches,
        tier: match.tier,
    };
}



function getSearched(tables: readonly Table[], predicate: RawBuilder<unknown>, score: RawBuilder<unknown>) {

    const live = tables.map(({ objectType, generation }) => ({
        rid:       objectType.rid,
        name:      objectType.name,
        title_key: objectType.titleProperty,
        generation,
    }));

    return sql`
        select s.object_type_rid as rid, s.primary_key, l.name, ${getTitle(tables)} as title,
               s.search_text, ${score} as score
        from objects.search s
        join jsonb_to_recordset(${JSON.stringify(live)}::jsonb)
            as l(rid text, name text, title_key text, generation bigint)
            on s.object_type_rid = l.rid and s.generation = l.generation
        where ${predicate}
    `;
}



// Without words to match, the search index can't help: reading all of objects.search is far slower than the typed tables.
function getUnsearched(tables: readonly Table[], top?: Top) {

    // Keeps the union valid when no type is indexed.
    const selects = [sql`
        select null::text as rid, null::text as primary_key, null::text as name, null::text as title, 0 as score
        where false
    `];

    for (const { objectType, table, titleOrder } of tables) {
        const key   = sql`${sql.id(objectType.primaryKey)}::text`;
        const title = sql`${sql.id(objectType.titleProperty)}::text`;

        // Read off the type's title index, instead of sorting every object there is.
        const first = top ? sql`order by ${titleOrder} ${top.direction}, ${key} limit ${top.count}` : sql``;

        selects.push(sql`(
            select ${objectType.rid}::text, ${key}, ${objectType.name}::text, coalesce(nullif(${title}, ''), ${key}), 0
            from ${table} ${first}
        )`);
    }

    return sql.join(selects, sql` union all `);
}



export function getPropertyJoin({ objectType, table }: Table) {

    const key = sql.id('t', objectType.primaryKey);

    return sql`left join ${table} t on s.rid = ${objectType.rid} and ${key}::text = s.primary_key`;
}



// A non-text title lives only on the typed table.
function getTitle(tables: readonly Table[]) {

    const text = sql`s.fields ->> l.title_key`;
    const cases: RawBuilder<unknown>[] = [];

    for (const { objectType, table } of tables) {
        const { rid, titleProperty, properties, primaryKey } = objectType;

        if (primaryKey === titleProperty || properties[titleProperty].type === 'string')
            continue;

        cases.push(sql`
            when ${rid} then (
                select ${sql.id('t', titleProperty)}::text from ${table} t
                where ${sql.id('t', primaryKey)}::text = s.primary_key
            )
        `);
    }

    const title = cases.length ? sql`case l.rid ${sql.join(cases, sql` `)} else ${text} end` : text;

    return sql`coalesce(nullif(${title}, ''), s.primary_key)`;
}



function getTokens(text: string): string[] {

    const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

    if (tokens.length > MAX_TOKENS)
        throw new BadRequestException(`Search accepts up to ${MAX_TOKENS} words`);

    return tokens;
}



function getMatch(text: string) {

    const tokens = getTokens(text);
    const exact  = sql`(s.primary_key = ${text} or lower(s.title) = lower(${text}))`;

    if (!tokens.length)
        return {
            predicate: null,
            matches:   text ? exact : sql`true`,
            tier:      sql`0::int`,
            score:     sql`0`,
        };

    const conditions = tokens.map((token, index) => {
        const distance = token.length >= MIN_FUZZY_LENGTH ? 1 : 0;
        const prefix   = index === tokens.length - 1;

        return sql`s.search_text @@@ pdb.fuzzy_term(${token}, ${distance}, true, ${prefix})`;
    });

    const predicate = sql.join(conditions, sql` and `);
    const words     = sql`regexp_split_to_array(lower(s.search_text), '[^[:alnum:]]+')`;
    const complete  = tokens.slice(0, -1);
    const prefix    = tokens[tokens.length - 1] + '%';

    const tier = sql`case
        when ${exact} then 0
        when ${words} @> ${tokens}::text[] then 1
        when ${words} @> ${complete}::text[] and exists (
            select from unnest(${words}) term where term like ${prefix}
        ) then 2
        else 3
    end`;

    return {
        predicate,
        matches: sql`true`,
        tier,
        score: sql`pdb.score(s.id)`,
    };
}



export function containsText(column: RawBuilder<unknown>, value: string) {
    return sql`strpos(lower(${column}::text), lower(${value})) > 0`;
}



export function getConditions(filters: Quicksearch.Filter[], tables: Tables): RawBuilder<unknown>[] {

    const conditions: RawBuilder<unknown>[] = [];

    let primaryKey = '';

    for (const filter of filters) {
        switch (filter.type) {
            case 'objectType':
                primaryKey = tables[filter.rids[0]]?.objectType.primaryKey;
                conditions.push(sql`s.rid = any(${filter.rids}::text[])`);
                break;
            case 'property':
                conditions.push(getPropertyCondition(filter, 't'));
                break;
            case 'referencedBy': {
                const { table }  = getTable(tables, filter.objectTypeRid);
                const references = filter.filters.map(condition => getPropertyCondition(condition, 'r'));

                conditions.push(sql`${sql.id('t', primaryKey)} in (
                    select ${sql.id('r', filter.property)} from ${table} r
                    where ${sql.join(references, sql` and `)}
                )`);
                break;
            }
        }
    }

    return conditions;
}



function getPropertyCondition(filter: Quicksearch.PropertyFilter, alias: string): RawBuilder<unknown> {

    const column = sql.id(alias, filter.property);

    switch (filter.operator) {
        case 'present':
            return sql`${column} is not null`;
        case 'missing':
            return sql`${column} is null`;
        case 'in':
            return sql`${column} = any(${filter.values})`;
        case 'contains':
            return containsText(column, filter.value);
        case 'range': {
            const bounds: RawBuilder<unknown>[] = [];

            if (filter.from !== undefined)
                bounds.push(sql`${column} >= ${filter.from}`);

            if (filter.to !== undefined)
                bounds.push(sql`${column} < ${filter.to}`);

            return sql.join(bounds, sql` and `);
        }
    }
}
