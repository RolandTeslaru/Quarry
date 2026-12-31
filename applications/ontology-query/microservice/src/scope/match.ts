import { BadRequestException, NotFoundException } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';

type Table  = OntologyStorageService.Table;
type Tables = OntologyStorageService.Tables;

const MIN_FUZZY_LENGTH = 4;
const MAX_TOKENS       = 24;



export function getTable(tables: Tables, rid: Ontology.ObjectType.Rid): Table {

    const table = tables[rid];

    if (!table)
        throw new NotFoundException('Object type not found');

    return table;
}



export function matchesType(scope: Ontology.Query.Scope, rid: Ontology.ObjectType.Rid): boolean {
    return scope.filters.every(filter => {
        if (filter.type === 'objectType')
            return filter.rids.includes(rid);

        if (filter.type === 'property')
            return filter.objectTypeRid === rid;

        return true;
    });
}



// The first rows by title suffice when the scope only restricts types.
export interface Top {
    count:     number;
    direction: RawBuilder<unknown>;
}



export function getRankedCandidates(text: string) {

    const tokens = getTokens(text);

    if (!tokens.length)
        return;

    return sql`
        select s.id, s.object_type_rid, s.generation, s.primary_key, s.fields, pdb.score(s.id) as score
        from objects.search s
        where ${getPredicate(tokens, true)}
    `;
}



export function getMatches(tables: readonly Table[], text: string, top?: Top, ranked?: RawBuilder<unknown>) {

    if (!text)
        return getUnsearched(tables, top);

    let where = sql``;

    if (!ranked) {
        const tokens = getTokens(text);

        if (!tokens.length)
            return sql`
                select * from (${getUnsearched(tables)}) s
                where s.primary_key = ${text} or lower(s.title) = lower(${text})
            `;

        where = sql`where ${getPredicate(tokens, false)}`;
    }

    const source = ranked ?? sql`objects.search`;
    const rank   = ranked ? sql`, s.id, s.score` : sql``;

    const live = tables.map(({ objectType, generation }) => ({
        rid:       objectType.rid,
        name:      objectType.name,
        title_key: objectType.titleProperty,
        generation,
    }));

    return sql`
        select s.object_type_rid as rid, s.primary_key, l.name, ${getTitle(tables)} as title ${rank}
        from ${source} s
        join jsonb_to_recordset(${JSON.stringify(live)}::jsonb)
            as l(rid text, name text, title_key text, generation bigint)
            on s.object_type_rid = l.rid and s.generation = l.generation
        ${where}
    `;
}



// Without words to match, the search index can't help: reading all of objects.search is far slower than the typed tables.
function getUnsearched(tables: readonly Table[], top?: Top) {

    // Keeps the union valid when no type is indexed.
    const selects = [sql`
        select null::text as rid, null::text as primary_key, null::text as name, null::text as title
        where false
    `];

    for (const { objectType, table, titleOrder } of tables) {
        const key = sql.id('t', objectType.primaryKey);

        // A title index can supply the first rows of each type without sorting the whole union.
        const first = top ? sql`order by ${titleOrder} ${top.direction}, ${key}::text limit ${top.count}` : sql``;

        selects.push(sql`(select ${getColumns(objectType)} from ${table} t ${first})`);
    }

    return sql.join(selects, sql` union all `);
}



export function getColumns(objectType: Ontology.ObjectType) {

    const key   = sql`${sql.id('t', objectType.primaryKey)}::text`;
    const title = sql`${sql.id('t', objectType.titleProperty)}::text`;

    return sql`
        ${objectType.rid}::text as rid, ${key} as primary_key, ${objectType.name}::text as name,
        coalesce(nullif(${title}, ''), ${key}) as title
    `;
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



function getPredicate(tokens: string[], rank: boolean) {

    const conditions = tokens.map((token, index) => {
        const distance = token.length >= MIN_FUZZY_LENGTH ? 1 : 0;
        const prefix   = index === tokens.length - 1;
        const match    = sql`s.search_text @@@ pdb.fuzzy_term(${token}, ${distance}, true, ${prefix})`;

        // An exact word also satisfies the fuzzy clause and earns its BM25 score.
        if (rank)
            return sql`(${match} or s.search_text @@@ pdb.term(${token}::text))`;

        return match;
    });

    return sql.join(conditions, sql` and `);
}



export function containsText(column: RawBuilder<unknown>, value: string) {
    return sql`strpos(lower(${column}::text), lower(${value})) > 0`;
}
