/// <reference types="node" />
import { createReadStream, promises as fs } from 'node:fs';
import * as path from 'node:path';
import axios, { type AxiosInstance } from 'axios';
import { Catalog, type Dataset, Forge } from '../../domain';
import { System } from '../system';

import Transaction = Catalog.Transaction;
import SignedUrl = Catalog.SignedUrl;
import Recipe = Forge.Recipe;

// Renewed well within the lease, so a slow call or two still lands in time.
const HEARTBEAT_INTERVAL_MS = Transaction.LEASE_MS / 4;

const log = System.log.withContext('Catalog');


// What a job's runtime does in Catalog, with the job's token. One per job:
//
//   getSignedReadUrls     its inputs' files at the versions pinned at the claim, read straight from storage.
//   getIncrementalStates  how far each incremental output got last time.
//   openTransactions      one leased transaction on each of its outputs, all or none. Catalog records the job that
//                         opened them, from the token. Renewed while the runtime works: if it dies, they lapse,
//                         and the datasets are free again.
//   uploadFile            one file into an output's transaction.
//   commitTransactions    the outputs' new versions, before the runtime reports success, so the job's children pin them.
//   abortTransactions     all of them, when the work failed.
export class CatalogHelper {

    public transactions: Record<Dataset.Rid, Transaction.Rid> = {};

    private heartbeats: ReturnType<typeof setInterval> | undefined;



    constructor(private readonly api: AxiosInstance) {}



    public async getSignedReadUrls(versions: Record<Dataset.Rid, Dataset.Sequence>): Promise<Record<Dataset.Rid, SignedUrl.Read>> {

        const { datasets } = await Catalog.API.Dataset.getSignedReadUrls(this.api, { versions });

        return datasets;
    }



    public async getIncrementalStates(datasetRids: Dataset.Rid[]): Promise<Transaction.Incremental.States> {

        const { states } = await Catalog.API.Transaction.getIncrementalStates(this.api, { datasetRids });

        return states;
    }



    public async openTransactions(recipe: Recipe): Promise<Record<Dataset.Rid, Transaction.Rid>> {

        const openings = Recipe.getDatasetOutputs(recipe);
        const opened   = await Catalog.API.Transaction.open(this.api, { openings });

        this.transactions = Object.fromEntries(
            opened.transactions.map((transaction) => [transaction.datasetRid, transaction.rid]),
        );

        this.heartbeats = setInterval(() => this.renew(), HEARTBEAT_INTERVAL_MS);

        return this.transactions;
    }



    // A signed URL, a PUT straight to storage, then registered: its footer read, it joins the output's next version.
    public async uploadFile(datasetRid: Dataset.Rid, file: string): Promise<void> {

        const transactionRid = this.transactions[datasetRid];
        const filename       = path.basename(file);
        const { size }       = await fs.stat(file);

        const { url } = await Catalog.API.Dataset.getSignedWriteUrl(this.api, datasetRid, transactionRid, { filename });

        await axios.put(url, createReadStream(file), {
            headers:          { 'content-length': String(size) },
            maxBodyLength:    Infinity,
            maxContentLength: Infinity,
        });

        await Catalog.API.Dataset.registerFile(this.api, datasetRid, transactionRid, {
            filename,
            bytes: size,
        });
    }



    public async commitTransactions(incrementalStates: Transaction.Incremental.States = {}): Promise<void> {

        clearInterval(this.heartbeats);

        await Catalog.API.Transaction.commit(this.api, {
            transactions: this.transactions,
            incrementalStates,
        });
    }



    // Safe to repeat.
    public async abortTransactions(): Promise<void> {

        clearInterval(this.heartbeats);

        await Catalog.API.Transaction.abort(this.api, { transactions: this.transactions });
    }



    // A failed renewal is only logged: the next one may still land in time, and a lapsed transaction fails the commit.
    private async renew(): Promise<void> {

        try {
            await Catalog.API.Transaction.heartbeat(this.api, { transactions: this.transactions });
        }
        catch (error) {
            const reason = error instanceof Error ? error.message : String(error);

            log.warning('Renewing the output transactions failed', { error: reason });
        }
    }
}
