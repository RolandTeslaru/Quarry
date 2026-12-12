import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Foundations, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Lake } from '@quarry/platform-kernel/infra/lake';
import { Sweep } from '@quarry/platform-kernel/infra/sweep';
import { HeadRepository } from './head.repository';
import { TransactionService } from './services/transaction/transaction.service';

const STALE_OPEN_HOURS   = 24;
const SWEEP_ABORTED_DAYS = 7;



@Injectable()
export class CatalogService {

    public constructor(
        public readonly transactions: TransactionService,
        private readonly repository:  HeadRepository,
        private readonly lake:        Lake,
    ) {}



    @Transactional()
    public async createHead(
        principal: Principal,
        targetRid: Library.Resource.Rid,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Catalog.Head> {
        return this.repository.create(principal, targetRid, branch);
    }



    @Transactional()
    public async deleteHeads(principal: Principal.Service, targetRid: Library.Resource.Rid): Promise<void> {
        await this.repository.delete(principal, targetRid);
    }



    // Transactions left open longer than STALE_OPEN_HOURS aborted, then the storage prefix of every one aborted in the
    // last SWEEP_ABORTED_DAYS deleted (idempotent: an already-swept prefix lists empty).
    @Sweep(Catalog.Sweep.Transactions.Definition)
    public async sweepTransactions(): Promise<Catalog.Sweep.Transactions.Result> {

        const self = Principal.SELF('catalog.sweep.transactions');

        const aborted = await this.transactions.abortStale(self, STALE_OPEN_HOURS);
        const sweep   = await this.transactions.getRecentlyAborted(self, SWEEP_ABORTED_DAYS);

        let filesDeleted = 0;

        for (const transaction of sweep)
            filesDeleted += await this.lake.deletePrefix(Catalog.getStoragePrefix(transaction.target_rid, transaction.rid));

        return {
            aborted: aborted.length,
            filesDeleted,
        };
    }
}
