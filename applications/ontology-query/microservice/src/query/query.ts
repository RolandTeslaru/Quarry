import { sql, type QueryExecutorProvider } from 'kysely';
import type { Ontology } from '@quarry/shared/domain';
import type { OntologyStorageService } from '@quarry/ontology-storage-microservice';
import { getSelect } from './select';

interface Result {
    types:   string[];
    present: boolean | null;
    cells:   Ontology.Property.Value[];
}



export async function query(
    trx:     QueryExecutorProvider,
    tables:  OntologyStorageService.Tables,
    request: Ontology.Query.Request,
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

    const { rows } = await sql<Result>`
        with results (${sql.join(columns)}) as (${query}),
        page as (
            select true as present, * from results
            limit ${page.limit + 1} offset ${page.offset}
        )
        select array[${sql.join(types)}] as types, p.present, array[${sql.join(cells)}] as cells
        from (values (1)) anchor(i) left join page p on true
    `.execute(trx);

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
