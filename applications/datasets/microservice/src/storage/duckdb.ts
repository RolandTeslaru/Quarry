import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { Dataset } from '@quarry/shared/domain';
import { literal, toColumnType } from '@quarry/integrations/core/duckdb';
import { Lake } from '@quarry/platform-kernel/infra/lake';

const THREADS      = 2;
const MEMORY_LIMIT = '1GB';

/**
 * One in-memory DuckDB for the server, reading the dataset bucket — for what an
 * upload or a preview has to know about a file's contents (a CSV's columns and
 * dialect, a Parquet file's schema, the first rows), and for turning a small JSON
 * write into Parquet (TransactionService.writeFromJsonToParquet). Short reads and
 * small writes only; copying data stays in the Data Connection worker.
 */
@Injectable()
export class DuckDb implements OnModuleDestroy {

    private instance: Promise<DuckDBInstance> | undefined;

    public constructor(private readonly lake: Lake) {}

    /** A connection for `fn`, closed after. */
    public async with<R>(fn: (connection: DuckDBConnection) => Promise<R>): Promise<R> {
        const connection = await (await (this.instance ??= this.create())).connect();

        try {
            return await fn(connection);
        }
        finally {
            connection.closeSync();
        }
    }

    /** The rows a query returns, each as JSON values in column order. */
    public async readRows(query: string) {
        return this.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJson();
        });
    }

    public async describeParquet(url: string): Promise<Dataset.TabularSchema> {

        const location = literal(url);

        return this.with(async (connection) => {

            const describing = await connection.runAndReadAll(`DESCRIBE SELECT * FROM read_parquet(${location})`);

            const columns: Dataset.TabularSchema.Column[] = [];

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

    public async onModuleDestroy(): Promise<void> {
        if (this.instance)
            (await this.instance).closeSync();
    }

    private async create(): Promise<DuckDBInstance> {
        // Shared by every request in the server: capped, so a heavy preview or stats query can't take the machine.
        const instance = await DuckDBInstance.create(':memory:', { threads: String(THREADS), memory_limit: MEMORY_LIMIT });
        const connection = await instance.connect();
        const { endpoint, useSsl, region, accessKey, secretKey, bucket } = this.lake.settings;

        try {
            await connection.run('INSTALL httpfs; LOAD httpfs;');
            await connection.run(`
                CREATE OR REPLACE SECRET quarry_datasets (
                    TYPE      s3,
                    KEY_ID    ${literal(accessKey)},
                    SECRET    ${literal(secretKey)},
                    ENDPOINT  ${literal(endpoint)},
                    REGION    ${literal(region)},
                    URL_STYLE 'path',
                    USE_SSL   ${useSsl},
                    SCOPE     ${literal(`s3://${bucket}`)}
                )`);
        }
        finally {
            connection.closeSync();
        }

        return instance;
    }
}
