import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { literal } from '@quarry/integrations/core/duckdb';
import { Lake } from '@quarry/platform-kernel/infra/lake';

const THREADS      = 2;
const MEMORY_LIMIT = '1GB';

// One in-memory instance shared by server-side readers and writers.
@Injectable()
export class DuckDb implements OnModuleDestroy {

    private instance: Promise<DuckDBInstance> | undefined;

    public constructor(private readonly lake: Lake) {}



    public async with<R>(fn: (connection: DuckDBConnection) => Promise<R>): Promise<R> {
        const connection = await (await (this.instance ??= this.create())).connect();

        try {
            return await fn(connection);
        }
        finally {
            connection.closeSync();
        }
    }



    public async readRows(query: string) {
        return this.with(async (connection) => {
            const result = await connection.runAndReadAll(query);

            return result.getRowsJson();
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
