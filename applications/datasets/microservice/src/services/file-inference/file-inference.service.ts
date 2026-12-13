import { Injectable } from '@nestjs/common';
import { Dataset, Storage } from '@quarry/shared/domain';
import { DuckDb } from '@quarry/platform-kernel/infra/duckdb';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { literal, toColumnType } from '@quarry/integrations/core/duckdb';

import TabularSchema = Dataset.TabularSchema;

// CSV rows and JSON documents read to infer a schema: enough to see the columns, cheap to fetch.
const SAMPLE_SIZE = 1000;


// A stored file's schema, as DuckDB infers it: one inferrer per format. Parquet's is read from its footer; CSV's and
// JSON's are guessed from the data, so their types may be wrong. Nothing is saved: what a schema means for a dataset
// is ViewService's.
@Injectable()
export class FileInferenceService {

    public constructor(
        private readonly lake:   Lake,
        private readonly duckdb: DuckDb,
    ) {}



    public async inferSchema(file: Storage.File): Promise<TabularSchema> {

        switch (TabularSchema.Reader.Format.parse(file.format)) {

            case 'csv':
                return this.inferCsv(file.key);

            case 'json':
                return this.inferJson(file.key);

            case 'parquet':
                return this.inferParquet(file.key);
        }
    }



    private async inferParquet(key: Storage.File.Key): Promise<TabularSchema> {

        const location = literal(this.lake.url(key));

        return this.duckdb.with(async (connection) => {

            const describing = await connection.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet(${location})`);

            const columns: TabularSchema.Column[] = [];

            for (const row of describing.getRowObjectsJS()) {
                columns.push({
                    name:     String(row.column_name),
                    type:     toColumnType(String(row.column_type)),
                    nullable: String(row.null) !== 'NO',
                });
            }

            return {
                columns,
                reader: { format: 'parquet' },
            };
        });
    }



    // A CSV's dialect and columns, as DuckDB sniffs them from its first rows.
    private inferCsv(key: Storage.File.Key): Promise<TabularSchema> {

        const location = this.lake.url(key);
        const query    = `SELECT Delimiter, Quote, Escape, HasHeader, Columns FROM sniff_csv(${literal(location)}, sample_size = ${SAMPLE_SIZE})`;

        return this.duckdb.with(async (connection) => {

            const result  = await connection.runAndReadAll(query);
            const sniffed = result.getRowObjectsJS()[0]!;

            const sniffedColumns = sniffed.Columns as { name: string; type: string }[];

            const columns: TabularSchema.Column[] = sniffedColumns.map((column) => ({
                name:     column.name,
                type:     toColumnType(column.type),
                nullable: true,
            }));

            return {
                columns,
                reader: {
                    format:    'csv',
                    delimiter: String(sniffed.Delimiter),
                    quote:     toCharacter(sniffed.Quote),
                    escape:    toCharacter(sniffed.Escape),
                    header:    Boolean(sniffed.HasHeader),
                },
            };
        });
    }



    // A JSON file's fields, as DuckDB detects them from its first documents: a nested object or array as a string, its JSON
    // text.
    private inferJson(key: Storage.File.Key): Promise<TabularSchema> {

        const location = this.lake.url(key);
        const query    = `DESCRIBE SELECT * FROM read_json(${literal(location)}, format = 'auto', sample_size = ${SAMPLE_SIZE})`;

        return this.duckdb.with(async (connection) => {

            const result = await connection.runAndReadAll(query);

            const columns: TabularSchema.Column[] = result.getRowObjectsJS().map((row) => ({
                name:     String(row.column_name),
                type:     toColumnType(String(row.column_type)),
                nullable: true,
            }));

            return { columns, reader: { format: 'json' } };
        });
    }
}



// DuckDB reports "no quote/escape character" as "(empty)".
function toCharacter(value: unknown): string {

    if (value === '(empty)' || value === null || value === undefined)
        return '';

    return String(value);
}
