import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql, type QueryExecutorProvider } from 'kysely';
import type { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import { TabularDatabase } from './tabular.database';
import type { TabularDB } from './tabular.db';

const STATEMENT_TIMEOUT_MS = 10_000;

@Injectable()
export class ReadRepository extends Repository<TabularDB.Tables> {

    protected override readonly connectionName = TabularDatabase.connectionName;



    @Transactional(TabularDatabase.connectionName)
    @Repository.Operation()
    public async withReadTransaction<T>(
        principal: Principal,
        work:      (trx: QueryExecutorProvider) => Promise<T>,
    ): Promise<T> {

        await sql`set transaction isolation level repeatable read, read only`.execute(this.trx);
        await sql`set local role wayfinder_reader`.execute(this.trx);
        await sql`set local search_path = pg_catalog, public, pdb`.execute(this.trx);
        await sql`set local statement_timeout = ${sql.lit(STATEMENT_TIMEOUT_MS)}`.execute(this.trx);

        return work(this.trx);
    }
}
