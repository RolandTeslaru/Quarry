import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository } from '@quarry/platform-kernel/db/transactional';
import type { CatalogDB } from '../catalog.db';
import { type Committing, TransactionRepository } from '../services/transaction/transaction.repository';
import { type NewView, ViewRepository } from '../services/view/view.repository';

import Transaction = Catalog.Transaction;
import View        = Catalog.View;


// The `catalog` schema's writes that span transactions and views. Each is one method here, so it's one transaction:
// the sub-repositories' calls join it. Transactions and views on their own are TransactionService's and ViewService's.
@Injectable()
export class CatalogRepository extends Repository<CatalogDB.Tables> {

    constructor(
        private readonly transactions: TransactionRepository,
        private readonly views:        ViewRepository,
    ) {
        super();
    }



    // The transactions committed, and the new views they bring added at the versions they committed as. A transaction
    // that can't commit throws, and nothing commits.
    @Transactional()
    @Repository.Operation()
    public async commitMany(
        principal:    Principal,
        transactions: Committing[],
        newViews:     NewView[],
    ): Promise<Transaction[]> {

        const committed = await this.transactions.commitMany(principal, transactions);

        const sequences = Object.fromEntries(committed
            .filter((transaction) => transaction.status === 'committed')
            .map((transaction) => [transaction.rid, transaction.sequence]));

        const views: View[] = newViews.map(({ transaction, schema }) => ({
            rid:            View.createRid(),
            datasetRid:     transaction.datasetRid,
            branch:         transaction.branch,
            transactionRid: transaction.rid,
            sequence:       sequences[transaction.rid],
            schema,
            origin:         'detected',
            setBy:          Principal.actorOf(principal),
            setAt:          new Date(),
        }));

        await this.views.insertMany(principal, views);

        return committed;
    }
}
