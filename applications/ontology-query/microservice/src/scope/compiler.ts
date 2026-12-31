import { sql, type QueryExecutorProvider, type RawBuilder } from 'kysely';
import type { GQL } from '@quarry/gql';
import { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getGraphSchema } from '../query/graph';
import type { getLinkMap } from '../services/wayfinder/relationships';
import { getEdges } from './links';
import { containsText, getColumns, getMatches, getPropertyJoin, getTable, matchesType, type Top } from './match';

import Filter     = Ontology.Query.Filter;
import Scope      = Ontology.Query.Scope;
import ObjectType = Ontology.ObjectType;

export namespace ScopeCompiler {

    export interface Sources extends Pick<ReturnType<typeof getLinkMap>, 'links' | 'relations'> {
        tables: OntologyStorageService.Tables;
    }

    export interface Row {
        rid:         ObjectType.Rid;
        primary_key: Ontology.Object.PK;
        name:        string;
        title:       string;
    }

    export interface Options {
        property?: Ontology.Property.ApiName;
        ranked?:   RawBuilder<unknown>;
        top?:      Top;
    }
}



export class ScopeCompiler {

    private schema?: GQL.Schema;



    public constructor(
        private readonly trx:     QueryExecutorProvider,
        private readonly sources: ScopeCompiler.Sources,
    ) {}



    public compile(scope: Scope, options: ScopeCompiler.Options = {}) {

        const tables = Object.values(this.sources.tables).filter(({ objectType }) =>
            matchesType(scope, objectType.rid)
        );

        return this.select(scope, tables, options);
    }



    public compileCounts(scope: Scope) {

        const { text, filters } = scope;
        const { tables } = this.sources;

        const matches = getMatches(Object.values(tables), text);

        const counts = [sql`count(*)::int`];

        const first  = filters[0];
        const single = first?.type === 'objectType' && first.rids.length === 1;
        const field  = filters.find(filter => filter.type === 'property');
        const source = single ? getTable(tables, first.rids[0]) : undefined;
        const rest   = filters.slice(1);

        let from  = sql`(${matches}) s`;
        let key   = sql`s.primary_key`;
        let steps = filters;

        if (source && !text && rest.length && rest.every(filter => filter.type !== 'objectType')) {
            // Count all types once, then evaluate the remaining steps on the selected table.
            counts.unshift(sql`(select count(*)::int from ${from})`);
            from  = sql`${source.table} t`;
            key   = sql`${sql.id('t', source.objectType.primaryKey)}::text`;
            steps = rest;
        }
        else if (field) {
            const table = getTable(tables, field.objectTypeRid);

            from = sql`${from} ${getPropertyJoin(table)}`;
        }

        const types      = new Set(first?.type === 'objectType' ? first.rids : []);
        const conditions = this.getConditions(steps, types, key);

        for (const index of conditions.keys()) {
            const prefix = sql.join(conditions.slice(0, index + 1), sql` and `);

            counts.push(sql`count(*) filter (where ${prefix})::int`);
        }

        return sql<{ counts: number[] }>`select array[${sql.join(counts)}] as counts from ${from}`;
    }



    private select(
        scope:   Scope,
        tables:  OntologyStorageService.Table[],
        options: ScopeCompiler.Options,
    ): RawBuilder<ScopeCompiler.Row> {

        const { text, filters } = scope;
        const { property, ranked, top } = options;

        const types = new Set(tables.map(({ objectType }) => objectType.rid));
        const first = filters[0];
        const steps = filters.filter(filter => filter.type !== 'objectType');
        const field = steps.find(filter => filter.type === 'property');
        const value = property ? sql`, ${sql.id('t', property)} as value` : sql``;

        let source: OntologyStorageService.Table | undefined;

        if (field)
            source = getTable(this.sources.tables, field.objectTypeRid);
        else if (first?.type === 'objectType' && property)
            source = getTable(this.sources.tables, first.rids[0]);

        // A single typed table supplies both identity and properties in one scan.
        if (!text && tables.length === 1 && (steps.length || property)) {
            const { table, objectType } = tables[0];
            const key = sql`${sql.id('t', objectType.primaryKey)}::text`;

            const conditions = this.getConditions(steps, types, key);

            return sql`select ${getColumns(objectType)} ${value} from ${table} t ${getWhere(conditions)}`;
        }

        const limit   = !text && !steps.length && !property ? top : undefined;
        const matches = getMatches(tables, text, limit, ranked);
        const join    = source ? getPropertyJoin(source) : sql``;

        const conditions = this.getConditions(steps, types, sql`s.primary_key`);

        return sql`
            select s.* ${value}
            from (${matches}) s ${join} ${getWhere(conditions)}
        `;
    }



    private getConditions(filters: Filter[], types: Set<ObjectType.Rid>, key: RawBuilder<unknown>) {

        return filters.map(filter => {
            switch (filter.type) {
                case 'objectType':
                    return sql`s.rid = any(${filter.rids}::text[])`;
                case 'property':
                    return getPropertyCondition(filter, 't');
                case 'referencedBy':
                    return getReferenceCondition(filter, key, this.sources.tables);
                case 'linkedTo':
                    return this.getLinkedCondition(filter, types, key);
            }
        });
    }



    private getLinkedCondition(filter: Filter.LinkedTo, types: Set<ObjectType.Rid>, key: RawBuilder<unknown>) {

        const { tables, links, relations } = this.sources;

        this.schema ??= getGraphSchema(this.trx, tables, links);

        const route = getEdges(filter, types, relations, this.schema);

        if (!route)
            return sql`false`;

        const { edges, targets, backings } = route;

        const conditions = [sql`edge.n0 = ${key}`];

        if (types.size > 1)
            conditions.push(sql`edge.source = s.rid`);

        // GQL already resolves both endpoints of an edge. Only narrower scopes need another lookup.
        const { targetScope, backingScope } = filter;

        if (needsLookup(targetScope)) {
            const target = this.select(targetScope, Array.from(targets, rid => tables[rid]), {});

            conditions.push(sql`exists (
                select 1 from (${target}) child
                where child.rid = edge.target and child.primary_key = edge.n1
            )`);
        }

        if (backingScope && needsLookup(backingScope)) {
            const backing = this.select(backingScope, Array.from(backings, rid => tables[rid]), {});

            conditions.push(sql`exists (
                select 1 from (${backing}) child
                where child.rid = edge.backing and child.primary_key = edge.m0
            )`);
        }

        return sql`exists (select 1 from (${edges}) edge ${getWhere(conditions)})`;
    }
}



function needsLookup(scope: Scope) {
    return Boolean(scope.text) || scope.filters.some(filter => filter.type !== 'objectType');
}



function getWhere(conditions: RawBuilder<unknown>[]) {
    return conditions.length ? sql`where ${sql.join(conditions, sql` and `)}` : sql``;
}



function getReferenceCondition(
    filter: Filter.ReferencedBy,
    key:    RawBuilder<unknown>,
    tables: OntologyStorageService.Tables,
) {

    const { table }  = getTable(tables, filter.objectTypeRid);
    const references = filter.filters.map(condition => getPropertyCondition(condition, 'r'));

    return sql`exists (
        select 1 from ${table} r
        where ${sql.id('r', filter.property)}::text = ${key}
          and ${sql.join(references, sql` and `)}
    )`;
}



function getPropertyCondition(filter: Filter.Property, alias: string): RawBuilder<unknown> {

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
