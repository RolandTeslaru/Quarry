import { BadRequestException } from '@nestjs/common';
import { sql } from 'kysely';
import { parse, type Node, type ParseResult, type SelectStmt } from 'libpg-query';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getExpression, getFunctionName, getName, type Expression, type Relations } from './expressions';



export async function getSelect(
    statement: string,
    tables:    OntologyStorageService.Tables,
) {

    let parsed: ParseResult;

    try {
        parsed = await parse(statement);
    }
    catch {
        throw new BadRequestException('Invalid PostgreSQL syntax');
    }

    const node = parsed.stmts?.[0]?.stmt;

    if (parsed.stmts?.length !== 1 || !node || !('SelectStmt' in node))
        throw new BadRequestException('Supply one SELECT statement');

    const select = node.SelectStmt;

    if (select.intoClause || select.withClause || select.lockingClause || select.windowClause ||
        select.valuesLists || select.op !== 'SETOP_NONE' || select.limitOption === 'LIMIT_OPTION_WITH_TIES')
        throw new BadRequestException('Unsupported SELECT clause');

    if (!select.fromClause?.length || !select.targetList?.length)
        throw new BadRequestException('Select properties from an object type');

    const types = new Map<string, OntologyStorageService.Table>();

    for (const table of Object.values(tables))
        types.set(table.objectType.apiName, table);

    const relations: Relations = {
        types:  new Map(),
        search: new Set(),
    };

    function getFrom(item: Node): () => Expression {

        if ('RangeVar' in item) {
            const { relname, alias, schemaname, catalogname } = item.RangeVar;

            if (!relname || schemaname || catalogname || alias?.colnames)
                throw new BadRequestException('Use unqualified object type API names');

            const source = types.get(relname);

            if (!source)
                throw new BadRequestException('Unknown or unavailable object type');

            const name = alias?.aliasname ?? relname;

            relations.types.set(name, source.objectType);

            // Projections and predicates determine which aliases need the shared search index.
            return () => {
                if (!relations.search.has(name))
                    return sql`${source.table} as ${sql.id(name)}`;

                const { objectType, table, generation } = source;
                const key = sql.id('t', objectType.primaryKey);

                return sql`(
                    select t.*, s.id as __search_id, s.fields as __search_fields
                    from ${table} t
                    join objects.search s on s.object_type_rid = ${objectType.rid}
                        and s.generation = ${generation} and s.primary_key = ${key}::text
                ) as ${sql.id(name)}`;
            };
        }

        if ('JoinExpr' in item) {
            const { larg, rarg, jointype, quals, alias } = item.JoinExpr;

            if (!larg || !rarg || !quals || alias || (jointype !== 'JOIN_INNER' && jointype !== 'JOIN_LEFT'))
                throw new BadRequestException('Use JOIN or LEFT JOIN with an ON condition');

            const join  = jointype === 'JOIN_LEFT' ? sql`left join` : sql`join`;
            const left  = getFrom(larg);
            const right = getFrom(rarg);

            const condition = getExpression(quals, relations);

            return () => sql`(${left()} ${join} ${right()} on ${condition})`;
        }

        throw new BadRequestException('Expected an object type or join');
    }

    const from = select.fromClause.map(getFrom);

    const names:       string[]     = [];
    const projections: Expression[] = [];

    for (const target of select.targetList) {
        if (!('ResTarget' in target) || !target.ResTarget.val)
            throw new BadRequestException('Expected a result column');

        const { name, val } = target.ResTarget;

        if ('ColumnRef' in val && val.ColumnRef.fields) {
            const fields = val.ColumnRef.fields;
            const last   = fields[fields.length - 1];

            if ('A_Star' in last) {
                const qualifier = fields.slice(0, -1).map(getName);

                if (qualifier.length > 1 || (qualifier.length && !relations.types.has(qualifier[0])))
                    throw new BadRequestException('Unknown table alias');

                for (const [alias, type] of relations.types) {
                    if (qualifier.length && qualifier[0] !== alias)
                        continue;

                    for (const key of Object.keys(type.properties)) {
                        names.push(key);
                        projections.push(sql.id(alias, key));
                    }
                }

                continue;
            }

            names.push(name ?? getName(last));
        }
        else if ('FuncCall' in val) {
            names.push(name ?? getFunctionName(val.FuncCall));
        }
        else {
            names.push(name ?? '?column?');
        }

        const expression = getExpression(val, relations);

        if (name)
            projections.push(sql`${expression} as ${sql.id(name)}`);
        else
            projections.push(expression);
    }

    for (const item of select.distinctClause ?? [])
        if (Object.keys(item).length)
            throw new BadRequestException('DISTINCT ON is unsupported');

    const clauses  = getClauses(select, relations, names);
    const distinct = select.distinctClause ? sql`distinct` : sql``;

    const query = sql`
        select ${distinct} ${sql.join(projections)}
        from ${sql.join(from.map(render => render()))} ${sql.join(clauses, sql` `)}
    `;

    return {
        names,
        query,
    };
}



function getClauses(select: SelectStmt, relations: Relations, names: string[]): Expression[] {

    const clauses: Expression[] = [];
    const expression = (node: Node) => getExpression(node, relations);

    if (select.whereClause)
        clauses.push(sql`where ${expression(select.whereClause)}`);

    if (select.groupClause)
        clauses.push(sql`group by ${sql.join(select.groupClause.map(expression))}`);

    if (select.havingClause)
        clauses.push(sql`having ${expression(select.havingClause)}`);

    if (select.sortClause) {
        const order = select.sortClause.map(item => {
            if (!('SortBy' in item) || item.SortBy.useOp)
                throw new BadRequestException('Unsupported ORDER BY clause');

            const { node, sortby_dir, sortby_nulls } = item.SortBy;
            const direction = sortby_dir === 'SORTBY_DESC' ? sql`desc` : sql`asc`;

            let nulls = sql``;

            if (sortby_nulls === 'SORTBY_NULLS_FIRST')
                nulls = sql`nulls first`;
            else if (sortby_nulls === 'SORTBY_NULLS_LAST')
                nulls = sql`nulls last`;

            return sql`${getExpression(node, relations, names)} ${direction} ${nulls}`;
        });

        clauses.push(sql`order by ${sql.join(order)}`);
    }

    if (select.limitCount)
        clauses.push(sql`limit ${expression(select.limitCount)}`);

    if (select.limitOffset)
        clauses.push(sql`offset ${expression(select.limitOffset)}`);

    return clauses;
}
