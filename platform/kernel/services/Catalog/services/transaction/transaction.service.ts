import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { Catalog, Foundations, Library } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { CatalogDB } from '../../catalog.db';
import { TransactionRepository } from './transaction.repository';
import { WriteService } from './write.service';

import Transaction = Catalog.Transaction;
import Resource    = Library.Resource;



@Injectable()
export class TransactionService {

    public constructor(
        public readonly write:       WriteService,
        private readonly repository: TransactionRepository,
    ) {}



    @Transactional()
    public async open(
        principal:  Principal,
        targetRid:  Resource.Rid,
        type:       Transaction.Type,
        provenance: Transaction.Provenance,
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Transaction> {
        const row = await this.repository.open(principal, targetRid, {
            rid:        Transaction.createRid(),
            branch,
            type,
            provenance,
        });

        return CatalogDB.Transaction.toDomain(row);
    }



    // Leased writers renew the entire batch until they commit or abort it.
    @Transactional()
    public async openMany(
        principal: Principal.User,
        openings:  Transaction.Opening[],
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Transaction[]> {

        const provenance = principal.provenance ?? { type: 'user-api' };

        const values = openings.map(opening => ({
            ...opening,
            rid: Transaction.createRid(),
            provenance,
        }));

        const rows = await this.repository.openMany(principal, branch, values);

        return rows.map(CatalogDB.Transaction.toDomain);
    }



    @Transactional()
    public async heartbeatMany(
        principal:    Principal,
        transactions: Record<Resource.Rid, Transaction.Rid>,
    ): Promise<void> {
        await this.repository.heartbeatMany(principal, getAddresses(transactions));
    }



    @Transactional()
    public async commit<Target extends Resource.Rid>(
        principal: Principal,
        targetRid: Target,
        rid:       Transaction.Rid,
    ): Promise<Transaction<Target>> {

        const [committed] = await this.commitMany(principal, { [targetRid]: rid });

        return committed as Transaction<Target>;
    }



    @Transactional()
    public async commitMany(
        principal:    Principal,
        transactions: Record<Resource.Rid, Transaction.Rid>,
        incremental:  Record<Resource.Rid, Transaction.Incremental> = {},
    ): Promise<Transaction.Committed[]> {

        const commits = Object.entries(transactions).map(([targetRid, rid]) => ({
            rid,
            targetRid,
            incremental: incremental[targetRid],
        }));

        return this.repository.commitMany(principal, commits);
    }



    @Transactional()
    public async getCommittingMany<Target extends Resource.Rid>(
        principal:    Principal,
        transactions: Record<Target, Transaction.Rid>,
    ): Promise<Transaction.Pending<Target>[]> {

        const pending = await this.repository.getCommittingMany(principal, getAddresses(transactions));

        // The query matches both RIDs, so every target belongs to the supplied set.
        return pending as Transaction.Pending<Target>[];
    }



    @Transactional()
    public async getLatestMany(
        principal:   Principal,
        targetRids:  Resource.Rid[],
        branch = Foundations.MAIN_BRANCH,
    ): Promise<Record<Resource.Rid, Transaction | null>> {
        return this.repository.getLatestMany(principal, targetRids, branch);
    }



    @Transactional()
    public async getHistory(
        principal:  Principal,
        targetRid: Resource.Rid,
        branch:     Foundations.Branch,
        offset:     number,
        limit:      number,
    ): Promise<Transaction.HistoryEntry[]> {
        return this.repository.getHistory(principal, targetRid, branch, offset, limit);
    }



    @Transactional()
    public async abortMany(principal: Principal, transactions: Record<Resource.Rid, Transaction.Rid>): Promise<void> {
        await this.repository.abortMany(principal, getAddresses(transactions));
    }



    @Transactional()
    public async abort(principal: Principal, targetRid: Resource.Rid, transactionRid: Transaction.Rid): Promise<void> {
        await this.abortMany(principal, { [targetRid]: transactionRid });
    }



    @Transactional()
    public async getVersionFiles(
        principal:  Principal,
        targetRid: Resource.Rid,
        branch:     Foundations.Branch,
        sequence?:  Transaction.Sequence,
    ): Promise<Catalog.Version> {
        return this.repository.getVersionFiles(principal, targetRid, branch, sequence);
    }



    @Transactional()
    public async abortStale(principal: Principal.Service, hours: number): Promise<Transaction.Rid[]> {
        return this.repository.abortStale(principal, hours);
    }



    @Transactional()
    public async getRecentlyAborted(
        principal: Principal.Service,
        days:      number,
    ): Promise<Pick<CatalogDB.Transaction.Row, 'rid' | 'target_rid'>[]> {
        return this.repository.getRecentlyAborted(principal, days);
    }
}



function getAddresses(
    transactions: Record<Resource.Rid, Transaction.Rid>,
): Transaction.Address[] {

    return Object.entries(transactions).map(([targetRid, rid]) => ({
        targetRid,
        rid,
    }));
}
