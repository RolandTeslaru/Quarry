import { BadRequestException } from '@nestjs/common';
import { sql, type RawBuilder } from 'kysely';
import type { A_Const, FuncCall, Node, TypeCast } from 'libpg-query';
import type { Ontology } from '@quarry/shared/domain';

const SEARCH_OPERATORS = new Set(['&&&', '|||', '===', '@@@']);

const OPERATORS = new Set([
    '=', '<>', '<', '<=', '>', '>=', '+', '-', '*', '/', '%', '||',
    '~~', '!~~', '~~*', '!~~*',
]);

const FUNCTIONS = new Set([
    'count', 'sum', 'avg', 'min', 'max', 'lower', 'upper', 'length', 'round', 'abs',
    'pdb.score', 'pdb.snippet', 'pdb.match', 'pdb.fuzzy_term', 'pdb.term', 'pdb.phrase',
]);

export type Expression = RawBuilder<unknown>;

export interface Relations {
    types:  Map<string, Ontology.ObjectType>;
    search: Set<string>;
}



export function getName(node: Node): string {
    if ('String' in node && node.String.sval)
        return node.String.sval;

    throw new BadRequestException('Expected an identifier');
}



function getColumn(fields: Node[], relations: Relations, outputs: string[]): Expression {

    if (fields.length < 1 || fields.length > 2)
        throw new BadRequestException('Use a property name or an alias and property name');

    const names = fields.map(getName);
    const key   = names[names.length - 1];

    if (names.length === 1 && outputs.includes(key))
        return sql.id(key);

    for (const [alias, type] of relations.types) {
        if (names.length === 2 && names[0] !== alias)
            continue;

        if (Object.hasOwn(type.properties, key))
            return sql.id(...names);
    }

    throw new BadRequestException('Unknown or unavailable property');
}



function getSearchField(node: Node | undefined, relations: Relations, score = false): Expression {

    if (!node || !('ColumnRef' in node))
        throw new BadRequestException('Search requires an object property');

    const fields = node.ColumnRef.fields?.map(getName) ?? [];
    const key    = fields[fields.length - 1];

    const matches = [...relations.types].filter(([alias, type]) =>
        (fields.length === 1 || (fields.length === 2 && fields[0] === alias)) &&
        Object.hasOwn(type.properties, key),
    );

    if (matches.length !== 1)
        throw new BadRequestException('Unknown or ambiguous search property');

    const [alias, type] = matches[0];

    relations.search.add(alias);

    if (score) {
        if (key !== type.primaryKey)
            throw new BadRequestException('Use the primary key for pdb.score');

        return sql.id(alias, '__search_id');
    }

    if (key !== type.primaryKey && type.properties[key as Ontology.Property.ApiName].type !== 'string')
        throw new BadRequestException('Search requires a text property or primary key');

    // ParadeDB resolves the JSON path at plan time. The key is a validated property of this type.
    return sql`(${sql.id(alias, '__search_fields')} ->> ${sql.lit(key)})`;
}



// Only emit syntax from the supported nodes. The original SQL never reaches Postgres.
export function getExpression(node: Node | undefined, relations: Relations, outputs: string[] = []): Expression {

    const expression = (value?: Node): Expression => getExpression(value, relations);

    if (!node)
        throw new BadRequestException('Missing expression');

    if ('ColumnRef' in node)
        return getColumn(node.ColumnRef.fields ?? [], relations, outputs);

    if ('A_Const' in node)
        return getConstant(node.A_Const);

    if ('FuncCall' in node)
        return getFunction(node.FuncCall, relations);

    if ('TypeCast' in node)
        return getFuzzy(node.TypeCast, relations);

    if ('NullTest' in node) {
        const value = expression(node.NullTest.arg);

        if (node.NullTest.nulltesttype === 'IS_NULL')
            return sql`(${value} is null)`;

        return sql`(${value} is not null)`;
    }

    if ('BoolExpr' in node) {
        const { boolop, args } = node.BoolExpr;

        if (boolop === 'NOT_EXPR')
            return sql`(not ${expression(args?.[0])})`;

        const join = boolop === 'AND_EXPR' ? sql` and ` : sql` or `;

        return sql`(${sql.join((args ?? []).map(expression), join)})`;
    }

    if ('A_Expr' in node) {
        const { name, lexpr, rexpr, kind } = node.A_Expr;
        const operator = name?.map(getName).join('.');

        if (kind === 'AEXPR_IN' && rexpr && 'List' in rexpr) {
            const values = (rexpr.List.items ?? []).map(expression);
            const test   = operator === '=' ? sql`in` : sql`not in`;

            return sql`(${expression(lexpr)} ${test} (${sql.join(values)}))`;
        }

        if (kind !== 'AEXPR_OP' && kind !== 'AEXPR_LIKE' && kind !== 'AEXPR_ILIKE')
            throw new BadRequestException('Unsupported comparison');

        if (operator && SEARCH_OPERATORS.has(operator))
            return sql`(${getSearchField(lexpr, relations)} ${sql.raw(operator)} ${expression(rexpr)})`;

        if (!operator || !OPERATORS.has(operator))
            throw new BadRequestException('Unsupported operator');

        if (!lexpr && (operator === '-' || operator === '+'))
            return sql`(${sql.raw(operator)} ${expression(rexpr)})`;

        return sql`(${expression(lexpr)} ${sql.raw(operator)} ${expression(rexpr)})`;
    }

    throw new BadRequestException('Unsupported SQL expression');
}



function getConstant(value: A_Const): Expression {

    if (value.isnull)
        return sql`null`;

    if (value.sval)
        return sql.val(value.sval.sval ?? '');

    if (value.ival)
        return sql`${value.ival.ival ?? 0}::integer`;

    if (value.fval)
        return sql`${value.fval.fval}::numeric`;

    if (value.boolval)
        return sql`${value.boolval.boolval ?? false}::boolean`;

    throw new BadRequestException('Unsupported literal');
}



export function getFunctionName(call: FuncCall): string {

    const name = call.funcname?.map(getName).join('.');

    if (!name || !FUNCTIONS.has(name))
        throw new BadRequestException('Unsupported function');

    return name;
}



function getFunction(call: FuncCall, relations: Relations): Expression {

    const name = getFunctionName(call);

    if (call.agg_order || call.agg_filter || call.over || call.func_variadic || call.agg_within_group)
        throw new BadRequestException('Unsupported function clause');

    const argumentsSql = (call.args ?? []).map((arg, index) => {
        if (index === 0 && (name === 'pdb.score' || name === 'pdb.snippet'))
            return getSearchField(arg, relations, name === 'pdb.score');

        return getExpression(arg, relations);
    });

    const args     = call.agg_star ? sql`*` : sql.join(argumentsSql);
    const distinct = call.agg_distinct ? sql`distinct ` : sql``;

    return sql`${sql.raw(name)}(${distinct}${args})`;
}



function getFuzzy(cast: TypeCast, relations: Relations): Expression {

    const type = cast.typeName;

    if (type?.names?.map(getName).join('.') !== 'pdb.fuzzy' || type.arrayBounds)
        throw new BadRequestException('Only the pdb.fuzzy cast is supported');

    const modifiers = (type.typmods ?? []).map((modifier, index) => {
        if (index === 0 && 'A_Const' in modifier && modifier.A_Const.ival) {
            const distance = modifier.A_Const.ival.ival ?? 0;

            if (distance >= 0 && distance <= 2)
                return sql.lit(distance);
        }

        if (index > 0 && index < 3 && 'ColumnRef' in modifier) {
            const flag = modifier.ColumnRef.fields?.map(getName).join('.');

            if (flag === 't' || flag === 'f')
                return sql.raw(flag);
        }

        throw new BadRequestException('Use pdb.fuzzy(distance [, t | f [, t | f]]) with distance 0, 1 or 2');
    });

    return sql`${getExpression(cast.arg, relations)}::pdb.fuzzy(${sql.join(modifiers)})`;
}
