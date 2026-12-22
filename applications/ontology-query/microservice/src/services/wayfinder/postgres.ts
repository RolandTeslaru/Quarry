import { CompiledQuery, type QueryExecutorProvider } from 'kysely';
import type { GQL } from '@quarry/gql';
import type { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';

const MAX_LINKS = 2_000;

export interface Graph {
    trx:    QueryExecutorProvider;
    tables: OntologyStorageService.Tables;
    schema: GQL.Schema;
}

export type Match = Record<string, Ontology.Object.PK>;



export function getSchema(
    trx:    QueryExecutorProvider,
    tables: OntologyStorageService.Tables,
    links:  GQL.Schema['links'],
): GQL.Schema {

    const nodes: GQL.Schema['nodes'] = {};

    for (const [rid, { objectType, table }] of Object.entries(tables))
        nodes[rid] = {
            table: table.compile(trx).sql,
            key:   objectType.primaryKey,
        };

    return {
        nodes,
        links,
    };
}



// The only code that knows which engine runs Wayfinder's GQL. Each query returns element IDs by variable.
export async function getMatches({ trx, schema }: Graph, queries: GQL.Query[]) {

    type Result = {
        query: number;
        row:   Match;
    };

    if (!queries.length)
        return {
            rows:    [],
            partial: false,
        };

    const parameters: GQL.Compiler.Parameter[] = [];

    const branches = queries.map((query, index) => {
        const { text } = query.compile('postgres', schema, parameters);

        return `select ${index} as query, to_jsonb(match) as row from (${text}) match`;
    });

    const text  = `${branches.join(' union all ')} limit ${MAX_LINKS + 1}`;
    const query = CompiledQuery.raw(text, parameters);

    const { rows } = await trx.getExecutor().executeQuery<Result>(query as CompiledQuery<Result>);

    return {
        rows:    rows.slice(0, MAX_LINKS),
        partial: rows.length > MAX_LINKS,
    };
}
