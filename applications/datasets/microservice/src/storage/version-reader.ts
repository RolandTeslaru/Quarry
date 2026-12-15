import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Dataset } from '@quarry/shared/domain';
import { identifier, literal, scan, toColumnType } from '@quarry/integrations/core/duckdb';
import { DuckDb } from '@quarry/platform-kernel/infra/duckdb';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { getColumnList } from './files';

import API           = Dataset.API;
import TabularSchema = Dataset.TabularSchema;
import SignedUrl     = Dataset.SignedUrl;

// A sample written for one response: where it is, and which version it came from.
export interface DatasetSample {
    readonly file:     string;
    readonly sequence: Dataset.Sequence;
}


// Object storage and DuckDB can take time. Resolve the version and release the database connection first.
@Injectable()
export class VersionReader {

    public constructor(
        private readonly lake:   Lake,
        private readonly duckdb: DuckDb,
    ) {}



    public async sample(version: Dataset.Version, rows: number): Promise<DatasetSample> {

        if (version.files.length === 0)
            throw new ConflictException('The dataset has no committed data yet');

        if (!version.schema)
            throw new ConflictException(
                'The dataset holds raw files, with no schema to sample by: a transform reads them with files()',
            );

        const urls    = this.getFileUrls(version);
        const table   = scan(version.schema, urls);
        const columns = getColumnList(version.schema);
        const file    = path.join(os.tmpdir(), `quarry-sample-${randomUUID()}.parquet`);

        const sampled = `SELECT ${columns} FROM ${table} USING SAMPLE reservoir(${rows} ROWS)`;
        const query   = `COPY (${sampled}) TO ${literal(file)} (FORMAT parquet)`;

        await this.duckdb.with((connection) => connection.run(query));

        return {
            file,
            sequence: version.sequence,
        };
    }



    public async getSignedReadUrls(version: Dataset.Version): Promise<SignedUrl.Read> {

        const files: SignedUrl.Read.File[] = [];

        for (const file of version.files) {
            files.push({
                url:   await this.lake.presignGet(file.key),
                bytes: file.bytes,
            });
        }

        return {
            sequence: version.sequence,
            schema:   version.schema,
            files,
        };
    }



    public async preview(
        version: Dataset.Version,
        query:   Pick<API.Preview.Query, 'limit' | 'offset' | 'columns'>,
    ): Promise<API.Preview.Response> {

        const { limit, offset, columns } = query;

        if (!version.schema) {
            if (columns)
                throw new BadRequestException(`Unknown column "${columns[0]}". This version has no tabular schema.`);

            return {
                schema: null,
                rows:   [],
            };
        }

        const schema = columns ? selectColumns(version.schema, columns) : version.schema;

        if (version.files.length === 0) {
            return {
                schema,
                rows:   [],
            };
        }

        // CSV fields are positional. Scan with the full schema and project only in SELECT.
        const urls   = this.getFileUrls(version);
        const table  = scan(version.schema, urls);
        const select = getColumnList(schema);

        const rows = await this.duckdb.readRows(`SELECT ${select} FROM ${table} LIMIT ${limit} OFFSET ${offset}`);

        return {
            schema,
            rows,
        };
    }



    public async previewFile(
        version: Dataset.Version,
        path:    string,
        limit:   number,
    ): Promise<API.PreviewFile.Response> {

        const files = Object.fromEntries(version.files.map(file => [file.logicalPath, file]));
        const file  = files[path];

        if (!file)
            throw new NotFoundException(`This dataset has no file ${path}`);

        const url    = literal(this.lake.url(file.key));
        const format = TabularSchema.Reader.Format.parse(file.format);

        if (format === 'json') {
            const max   = API.PreviewFile.MAX_TEXT_CHARS;
            const query = `SELECT substr(content, 1, ${max}), length(content) > ${max} FROM read_text(${url})`;
            const [row] = await this.duckdb.readRows(query);

            return {
                format:    'json',
                text:      String(row![0]),
                truncated: row![1] === true,
            };
        }

        const table = format === 'parquet' ? `read_parquet(${url})` : `read_csv(${url})`;

        return {
            format,
            ...await this.readTable(`SELECT * FROM ${table} LIMIT ${limit}`),
        };
    }



    public async getColumnStats(version: Dataset.Version): Promise<API.GetColumnStats.Response> {

        if (!version.schema || version.files.length === 0) {
            return {
                sequence: version.sequence,
                rowCount: 0,
                columns:  {},
            };
        }

        const measures = version.schema.columns.flatMap(column => [
            `count(${identifier(column.name)})`,
            `approx_count_distinct(${identifier(column.name)})`,
        ]);

        const urls  = this.getFileUrls(version);
        const table = scan(version.schema, urls);
        const query = `SELECT count(*), ${measures.join(', ')} FROM ${table}`;

        const values = await this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJS()[0]!;
        });

        const rowCount = Number(values[0]);

        // After the row count, each column's two measures in schema order.
        const columns = Object.fromEntries(version.schema.columns.map((column, index) => [
            column.name,
            {
                nullCount:     rowCount - Number(values[1 + index * 2]),
                distinctCount: Number(values[2 + index * 2]),
            },
        ]));

        return {
            sequence: version.sequence,
            rowCount,
            columns,
        };
    }



    private readTable(query: string) {
        return this.duckdb.with(async (connection) => {
            const result = await connection.runAndReadAll(query);
            const types  = result.columnTypes();

            const columns: TabularSchema.Column[] = result.columnNames().map((name, index) => ({
                name,
                type:     toColumnType(types[index]!.toString()),
                nullable: true,
            }));

            return {
                columns,
                rows: result.getRowsJson(),
            };
        });
    }



    private getFileUrls(version: Pick<Dataset.Version, 'files'>): string[] {
        return version.files.map((file) => this.lake.url(file.key));
    }
}



function selectColumns(schema: TabularSchema, names: string[]): TabularSchema {

    const byName = Object.fromEntries(schema.columns.map(column => [column.name, column]));

    const columns = names.map(name => {
        if (!Object.hasOwn(byName, name))
            throw new BadRequestException(`Unknown column "${name}" in this dataset version`);

        return byName[name];
    });

    return {
        ...schema,
        columns,
    };
}
