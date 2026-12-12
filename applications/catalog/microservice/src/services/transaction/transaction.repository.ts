import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Catalog, Dataset, Foundations, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, liveResources } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { CatalogDB } from '../../catalog.db';

import DurableEvent = Catalog.DurableEvent;
import History      = Catalog.API.Dataset.GetHistory;
import Transaction  = Catalog.Transaction;

const LEASE_FROM_NOW = sql<Date>`now() + make_interval(secs => ${Transaction.LEASE_MS / 1000})`;

// One transaction to commit, and, for an incremental writer, how far it got (left out: none recorded).
export interface Committing {
    readonly rid:        Transaction.Rid;
    readonly datasetRid: Dataset.Rid;
    readonly cursor?:    string | null;
}

// An open transaction about to commit, with the files it adds: what the dataset's new views come from.
export interface CommittingTransaction {
    readonly transaction: Transaction;
    readonly files:       Storage.File[];
}

// The dataset write protocol (open → register → commit / abort) and version resolution.
@Injectable()
export class TransactionRepository extends Repository<CatalogDB.Tables> {

    public constructor(
        @InjectDurableEvent(DurableEvent.DatasetUpdated)
        private readonly durableDatasetUpdatedEvent: DurableEventHandle<typeof DurableEvent.DatasetUpdated>,
    ) {
        super();
    }



    @Transactional()
    @Repository.Operation()
    public async open(principal: Principal, datasetRid: Dataset.Rid, values: {
        rid:        Transaction.Rid;
        branch:     Foundations.Branch;
        type:       Transaction.Type;
        provenance: Transaction.Provenance;
    }): Promise<CatalogDB.Transaction.Row> {

        const { rid, branch, type, provenance } = values;

        await this.abortLapsed([datasetRid], branch);

        // transaction_one_open: a second writer on the same branch fails here with 23505 → Conflict.
        return this.trx
            .insertInto('catalog.transaction')
            .values({
                rid,
                dataset_rid: datasetRid,
                branch,
                type,
                provenance:  json(provenance),
                started_by:  Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();
    }



    // Opens one leased transaction on each dataset, all or none. Datasets are inside
    // the payload, so their liveness is checked here; one already being
    // written is a conflict, named (transaction_one_open is the backstop).
    @Transactional()
    @Repository.Operation()
    public async openMany(principal: Principal, branch: Foundations.Branch, values: {
        rid:               Transaction.Rid;
        datasetRid:        Dataset.Rid;
        type:              Transaction.Type;
        provenance:        Transaction.Provenance;
        incrementalColumn: string | null;
    }[]): Promise<CatalogDB.Transaction.Row[]> {
        if (values.length === 0)
            return [];

        const datasetRids = values.map((value) => value.datasetRid);

        const live = await liveResources(this.trx, datasetRids);

        if (datasetRids.some((rid) => !live.has(rid)))
            throw new NotFoundException('Not found');

        await this.abortLapsed(datasetRids, branch);

        const busy = await this.trx
            .selectFrom('catalog.transaction')
            .select('dataset_rid')
            .where('dataset_rid', 'in', datasetRids)
            .where('branch', '=', branch)
            .where('status', '=', 'open')
            .executeTakeFirst();

        if (busy)
            throw new ConflictException(`${busy.dataset_rid} is already being written`);

        return this.trx
            .insertInto('catalog.transaction')
            .values(values.map((value) => ({
                rid:         value.rid,
                dataset_rid: value.datasetRid,
                branch,
                type:        value.type,
                provenance:  json(value.provenance),
                incremental: value.incrementalColumn
                    ? json({ column: value.incrementalColumn, cursor: null })
                    : null,
                started_by:  Principal.actorOf(principal),
                expires_at:  LEASE_FROM_NOW,
            })))
            .returningAll()
            .execute();
    }



    // Adds one stored file to an open transaction, at a logical path. An append only adds: a name the dataset already has is
    // refused, as Foundry refuses it. Its files are all one format, since a version is read one way. The
    // transaction's row lock serialises files registered at once.
    @Transactional()
    @Repository.Operation()
    public async registerFile(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        rid:         Transaction.Rid,
        logicalPath: string,
        file:        Storage.File,
    ): Promise<void> {
        const transaction = await this.requireOpen(datasetRid, rid);

        if (transaction.type === 'append') {
            const { files } = await this.getVersionFiles(principal, datasetRid, transaction.branch);

            if (files.some((existing) => existing.logicalPath === logicalPath))
                throw new ConflictException(`The dataset already has a file named ${logicalPath}: write it as a snapshot to replace its files`);
        }

        const other = await this.trx
            .selectFrom('catalog.transaction_change')
            .select('format')
            .where('transaction_rid', '=', rid)
            .where('op', '=', 'add')
            .limit(1)
            .executeTakeFirst();

        if (other && other.format !== file.format) {
            const message = `${logicalPath} is ${file.format}; the output's other files are ${other.format}`;

            throw new BadRequestException(message);
        }

        await this.trx
            .insertInto('catalog.transaction_change')
            .values(CatalogDB.TransactionChange.fromDomain(rid, { op: 'add', logicalPath, ...file }))
            .execute();
    }



    // 404 unless the transaction is this dataset's, 409 unless it's still open: before a file is uploaded into it.
    @Transactional()
    @Repository.Operation()
    public async assertOpen(principal: Principal, datasetRid: Dataset.Rid, rid: Transaction.Rid): Promise<void> {
        await this.requireOpen(datasetRid, rid);
    }



    // Renews these leases, all or none: 409 if one has lapsed or finished, since nothing revives it.
    @Transactional()
    @Repository.Operation()
    public async heartbeatMany(
        principal:    Principal,
        transactions: { rid: Transaction.Rid; datasetRid: Dataset.Rid }[],
    ): Promise<void> {

        const renewed = await this.trx
            .updateTable('catalog.transaction')
            .set({ expires_at: LEASE_FROM_NOW })
            .where((eb) => eb.or(transactions.map((transaction) => eb.and([
                eb('rid', '=', transaction.rid),
                eb('dataset_rid', '=', transaction.datasetRid),
            ]))))
            .where('status', '=', 'open')
            .where('expires_at', '>=', sql<Date>`now()`)
            .returning('rid')
            .execute();

        if (renewed.length < transactions.length)
            throw new ConflictException('A transaction lapsed or finished');
    }



    // Commits these open transactions in one statement, whatever their number:
    //
    //   1. each one still open and not lapsed, locked
    //   2. its branch's next sequence (the row lock serialises commits on a branch)
    //   3. committed with that sequence and, where it applies, its cursor: on a snapshot that starts a base, or on an
    //      append
    //
    // Then `catalog:dataset:updated` for each, published in this transaction. One refused: why, as requireOpen says
    // it, and nothing committed.
    @Transactional()
    @Repository.Operation()
    public async commitMany(principal: Principal, transactions: Committing[]): Promise<Transaction[]> {

        if (transactions.length === 0)
            return [];

        // Each transaction as a row of the statement's input.
        const committing = transactions.map(({ rid, datasetRid, cursor }) => ({
            rid,
            dataset_rid:  datasetRid,
            gives_cursor: cursor !== undefined,
            cursor:       cursor ?? null,
        }));

        const { rows } = await sql<CatalogDB.Transaction.Row>`
            with committing as (
                select *
                  from jsonb_to_recordset(${JSON.stringify(committing)}::jsonb)
                    as c(rid text, dataset_rid text, gives_cursor boolean, cursor text)
            ),
            open as (
                select t.rid, t.dataset_rid, t.branch
                  from catalog.transaction t
                  join committing c on c.rid = t.rid and c.dataset_rid = t.dataset_rid
                 where t.status = 'open'
                   and coalesce(t.expires_at >= now(), true)
                   for update of t
            ),
            bumped as (
                update catalog.branch b
                   set last_sequence = b.last_sequence + 1
                  from open o
                 where b.dataset_rid = o.dataset_rid and b.name = o.branch
             returning b.dataset_rid, b.name, b.last_sequence
            )
            update catalog.transaction t
               set status      = 'committed',
                   sequence    = bumped.last_sequence,
                   incremental = case
                       when c.gives_cursor and (t.incremental is not null or t.type = 'append')
                       then coalesce(t.incremental, '{}'::jsonb) || jsonb_build_object('cursor', c.cursor)
                       else t.incremental
                   end,
                   finished_at = ${new Date()}
              from open o
              join committing c on c.rid = o.rid
              join bumped on bumped.dataset_rid = o.dataset_rid and bumped.name = o.branch
             where t.rid = o.rid
         returning t.*`.execute(this.trx);

        // A transaction that didn't commit: requireOpen throws why, and the whole database transaction rolls back.
        const committedRids = new Set(rows.map((row) => row.rid));

        for (const { rid, datasetRid } of transactions)
            if (!committedRids.has(rid))
                await this.requireOpen(datasetRid, rid);

        const committed = rows.map(CatalogDB.Transaction.toDomain);

        await this.durableDatasetUpdatedEvent.publish(committed.map((transaction) => ({
            payload: { transaction },
            eventId: transaction.rid,
        })));

        return committed;
    }



    // Each dataset's cursor, reading by its column, in two queries:
    //
    //   1. its base: the newest committed snapshot. None, no column, or another column: null, a new base is due
    //   2. its newest committed append with a cursor, if it came after the base; else the base's own
    //
    // Appends without a cursor, updates and deletes are skipped. Datasets are a list here, so their liveness is
    // checked here.
    @Transactional()
    @Repository.Operation()
    public async getIncrementalCursors(
        principal: Principal,
        datasets:  { datasetRid: Dataset.Rid; column: string }[],
        branch:    Foundations.Branch,
    ): Promise<Record<Dataset.Rid, string | null>> {

        const datasetRids = datasets.map(({ datasetRid }) => datasetRid);
        const cursors: Record<Dataset.Rid, string | null> = {};

        if (datasetRids.length === 0)
            return cursors;

        const live = await liveResources(this.trx, datasetRids);

        if (datasetRids.some((rid) => !live.has(rid)))
            throw new NotFoundException('Not found');

        // Each dataset's newest committed transaction of a type.
        const newest = this.trx
            .selectFrom('catalog.transaction as t')
            .distinctOn('t.dataset_rid')
            .select(['t.dataset_rid', 't.sequence', 't.incremental'])
            .where('t.dataset_rid', 'in', datasetRids)
            .where('t.branch', '=', branch)
            .where('t.status', '=', 'committed')
            .orderBy('t.dataset_rid')
            .orderBy('t.sequence', 'desc');

        const bases = await newest
            .where('t.type', '=', 'snapshot')
            .execute();

        const appends = await newest
            .where('t.type', '=', 'append')
            .where('t.incremental', 'is not', null)
            .execute();

        const columnOf = Object.fromEntries(datasets.map(({ datasetRid, column }) => [datasetRid, column]));
        const appendOf = Object.fromEntries(appends.map((append) => [append.dataset_rid, append]));

        for (const datasetRid of datasetRids)
            cursors[datasetRid] = null;

        for (const base of bases) {
            const { incremental } = base;

            // Only a snapshot's incremental has a column: `in` tells TypeScript which shape this is.
            if (!incremental || !('column' in incremental) || incremental.column !== columnOf[base.dataset_rid])
                continue;

            const append = appendOf[base.dataset_rid];

            // Committed rows always have a sequence.
            if (append?.incremental && append.sequence! > base.sequence!)
                cursors[base.dataset_rid] = append.incremental.cursor;
            else
                cursors[base.dataset_rid] = incremental.cursor;
        }

        return cursors;
    }



    public async getIncrementalCursor(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        column:     string,
        branch:     Foundations.Branch,
    ): Promise<string | null> {

        const cursors = await this.getIncrementalCursors(principal, [{ datasetRid, column }], branch);

        return cursors[datasetRid];
    }



    // Each dataset's newest committed transaction on the branch, in one query; null if it has none. Datasets are a
    // list here, so their liveness is checked here.
    @Transactional()
    @Repository.Operation()
    public async getLatestMany(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch:      Foundations.Branch,
    ): Promise<Record<Dataset.Rid, Transaction | null>> {
        const latest: Record<Dataset.Rid, Transaction | null> = {};

        if (datasetRids.length === 0)
            return latest;

        const live = await liveResources(this.trx, datasetRids);

        if (datasetRids.some((rid) => !live.has(rid)))
            throw new NotFoundException('Not found');

        const rows = await this.trx
            .selectFrom('catalog.transaction')
            .distinctOn('dataset_rid')
            .selectAll()
            .where('dataset_rid', 'in', datasetRids)
            .where('branch', '=', branch)
            .where('status', '=', 'committed')
            .orderBy('dataset_rid')
            .orderBy('sequence', 'desc')
            .execute();

        for (const datasetRid of datasetRids)
            latest[datasetRid] = null;

        for (const row of rows)
            latest[row.dataset_rid] = CatalogDB.Transaction.toDomain(row);

        return latest;
    }



    // A page of the branch's open and committed transactions, newest first (open ones on top), each with the files it
    // added, in one query. One more than asked, to tell whether another page follows.
    @Transactional()
    @Repository.Operation()
    public async getHistory(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        offset:     number,
        limit:      number,
    ): Promise<History.Entry[]> {

        const rows = await this.trx
            .selectFrom('catalog.transaction as t')
            .leftJoin('catalog.transaction_change as c', (join) => join
                .onRef('c.transaction_rid', '=', 't.rid')
                .on('c.op', '=', 'add'))
            .selectAll('t')
            .select((eb) => [
                eb.fn.count<string>('c.logical_path').as('added_files'),
                eb.fn.coalesce(eb.fn.sum<string>('c.bytes'), sql<string>`0`).as('added_bytes'),
            ])
            .where('t.dataset_rid', '=', datasetRid)
            .where('t.branch', '=', branch)
            .where('t.status', '!=', 'aborted')
            .groupBy('t.rid')
            .orderBy(sql`t.sequence desc nulls first`)
            .orderBy('t.started_at', 'desc')
            .offset(offset)
            .limit(limit + 1)
            .execute();

        return rows.map(({ added_files, added_bytes, ...row }) => ({
            transaction: CatalogDB.Transaction.toDomain(row),
            addedFiles:  Number(added_files),
            addedBytes:  Number(added_bytes),
        }));
    }



    public async commit(principal: Principal, datasetRid: Dataset.Rid, rid: Transaction.Rid): Promise<Transaction> {

        const [committed] = await this.commitMany(principal, [{ rid, datasetRid }]);

        return committed;
    }



    // These open transactions, each with the files it adds, in two queries: what the dataset's new views come from,
    // before they commit.
    @Transactional()
    @Repository.Operation()
    public async getCommittingMany(
        principal:    Principal,
        transactions: { rid: Transaction.Rid; datasetRid: Dataset.Rid }[],
    ): Promise<CommittingTransaction[]> {

        if (transactions.length === 0)
            return [];

        const rows = await this.trx
            .selectFrom('catalog.transaction')
            .selectAll()
            .where((eb) => eb.or(transactions.map((transaction) => eb.and([
                eb('rid', '=', transaction.rid),
                eb('dataset_rid', '=', transaction.datasetRid),
            ]))))
            .where('status', '=', 'open')
            .execute();

        const changes = await this.trx
            .selectFrom('catalog.transaction_change')
            .selectAll()
            .where('transaction_rid', 'in', rows.map((row) => row.rid))
            .where('op', '=', 'add')
            .orderBy('logical_path')
            .execute();

        return rows.map((row) => ({
            transaction: CatalogDB.Transaction.toDomain(row),
            files:       changes
                .filter((change) => change.transaction_rid === row.rid)
                .map((change) => CatalogDB.TransactionChange.toFile(change)),
        }));
    }



    // Aborts the open ones among these transactions, in one query. Finished ones are left alone, so it's safe to
    // repeat. Each is addressed through its dataset, which may be trashed: aborting is how a writer cleans up after
    // one.
    @Transactional()
    @Repository.Operation()
    public async abortMany(
        principal:    Principal,
        transactions: { rid: Transaction.Rid; datasetRid: Dataset.Rid }[],
    ): Promise<void> {

        if (transactions.length === 0)
            return;

        await this.trx
            .updateTable('catalog.transaction')
            .set({ status: 'aborted', finished_at: new Date() })
            .where((eb) => eb.or(transactions.map((transaction) => eb.and([
                eb('rid', '=', transaction.rid),
                eb('dataset_rid', '=', transaction.datasetRid),
            ]))))
            .where('status', '=', 'open')
            .execute();
    }



    public async abort(principal: Principal, datasetRid: Dataset.Rid, rid: Transaction.Rid): Promise<void> {
        await this.abortMany(principal, [{ rid, datasetRid }]);
    }



    // Replay from the last snapshot at or before the requested commit.
    @Transactional()
    @Repository.Operation()
    public async getVersionFiles(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence?:  Dataset.Sequence,
    ): Promise<Omit<Catalog.Version, 'schema'>> {

        let head = sequence;

        if (head === undefined) {
            const tip = await this.trx
                .selectFrom('catalog.branch')
                .select('last_sequence')
                .where('dataset_rid', '=', datasetRid)
                .where('name', '=', branch)
                .executeTakeFirstOrThrow();

            head = tip.last_sequence;
        }

        if (head === 0) {
            return {
                branch,
                sequence: head,
                files:    [],
                rowCount: 0,
            };
        }

        const committed = this.trx
            .selectFrom('catalog.transaction')
            .where('dataset_rid', '=', datasetRid)
            .where('branch', '=', branch)
            .where('status', '=', 'committed');

        const snapshot = committed
            .select((eb) => eb.fn.max('sequence').as('sequence'))
            .where('type', '=', 'snapshot')
            .where('sequence', '<=', head);

        const version = await committed
            .select(snapshot.as('snapshot'))
            .where('sequence', '=', head)
            .executeTakeFirst();

        if (!version)
            throw new NotFoundException(`Dataset version ${head} not found`);

        const from = version.snapshot ?? Dataset.Sequence.parse(1);

        const changes = await this.trx
            .selectFrom('catalog.transaction as t')
            .innerJoin('catalog.transaction_change as c', 'c.transaction_rid', 't.rid')
            .selectAll('c')
            .where('t.dataset_rid', '=', datasetRid)
            .where('t.branch', '=', branch)
            .where('t.status', '=', 'committed')
            .where('t.sequence', '>=', from)
            .where('t.sequence', '<=', head)
            .orderBy('t.sequence')
            .execute();

        const byPath = new Map<string, Catalog.Version.File>();

        for (const change of changes) {
            if (change.op === 'remove') {
                byPath.delete(change.logical_path);
                continue;
            }

            byPath.set(change.logical_path, {
                ...CatalogDB.TransactionChange.toFile(change),
                logicalPath: change.logical_path,
            });
        }

        const list = [...byPath.values()];
        // Known only if every file is a Parquet file that reported its rows.
        let rowCount: number | null = 0;

        for (const file of list) {
            if (file.format !== 'parquet' || file.rowCount === null) {
                rowCount = null;
                break;
            }

            rowCount += file.rowCount;
        }

        return {
            branch,
            sequence: head,
            files:    list,
            rowCount,
        };
    }



    // ── Housekeeping ─────────────────────────────────────────────────────────────────────────────────────────────────

    // Aborts transactions left open longer than `hours`, and lapsed ones; returns their RIDs.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async abortStale(principal: Principal.Service, hours: number): Promise<Transaction.Rid[]> {
        const rows = await this.trx
            .updateTable('catalog.transaction')
            .set({ status: 'aborted', finished_at: new Date() })
            .where('status', '=', 'open')
            .where((eb) => eb.or([
                eb('started_at', '<', sql<Date>`now() - make_interval(hours => ${hours})`),
                eb('expires_at', '<', sql<Date>`now()`),
            ]))
            .returning('rid')
            .execute();

        return rows.map((row) => row.rid);
    }



    // Transactions aborted within the last `days` — their storage prefixes are swept (idempotently).
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async getRecentlyAborted(
        principal: Principal.Service,
        days:      number,
    ): Promise<Pick<CatalogDB.Transaction.Row, 'rid' | 'dataset_rid'>[]> {
        return this.trx
            .selectFrom('catalog.transaction')
            .select(['rid', 'dataset_rid'])
            .where('status', '=', 'aborted')
            .where('finished_at', '>', sql<Date>`now() - make_interval(days => ${days})`)
            .execute();
    }



    // The transaction, locked, if it belongs to this dataset and is still open — and, if leased, renewed in time.
    // (The dataset's liveness was checked by @Repository.Operation — it's a top-level
    // argument — so a dataset trashed mid-write takes no more files or commits.)
    private async requireOpen(datasetRid: Dataset.Rid, rid: Transaction.Rid): Promise<CatalogDB.Transaction.Row> {
        const row = await this.trx
            .selectFrom('catalog.transaction')
            .selectAll()
            .select(sql<boolean>`coalesce(expires_at < now(), false)`.as('lapsed'))
            .where('rid', '=', rid)
            .where('dataset_rid', '=', datasetRid)
            .forUpdate()
            .executeTakeFirst();

        if (!row)
            throw new NotFoundException('Not found');

        if (row.status !== 'open')
            throw new ConflictException(`Transaction is ${row.status}`);

        if (row.lapsed)
            throw new ConflictException('Transaction lapsed: its writer stopped renewing it');

        return row;
    }



    // Leased transactions their writers stopped renewing, aborted: the datasets are free again.
    private async abortLapsed(datasetRids: Dataset.Rid[], branch: Foundations.Branch): Promise<void> {

        await this.trx
            .updateTable('catalog.transaction')
            .set({ status: 'aborted', finished_at: new Date() })
            .where('dataset_rid', 'in', datasetRids)
            .where('branch', '=', branch)
            .where('status', '=', 'open')
            .where('expires_at', '<', sql<Date>`now()`)
            .execute();
    }
}
