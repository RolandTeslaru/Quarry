import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { Catalog, Dataset, Foundations } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, Transactional } from '@quarry/platform-kernel/db/repository';
import { liveResources } from '@quarry/platform-kernel/db/liveness';
import { json } from '@quarry/platform-kernel/db/table';
import { DurableEventHandle, InjectDurableEvent } from '@quarry/platform-kernel/infra/durable';
import { CatalogDB } from '../../catalog.db';

import DurableEvent  = Catalog.DurableEvent;
import TabularSchema = Catalog.TabularSchema;
import Transaction   = Catalog.Transaction;

const LEASE_FROM_NOW = sql<Date>`now() + make_interval(secs => ${Transaction.LEASE_MS / 1000})`;

// One transaction to commit: its schema (left out: the one staged on it, registerFile's), whether it takes the schema
// away instead, and, for an incremental writer, how far it got (left out: none recorded).
export interface Committing {
    readonly rid:            Transaction.Rid;
    readonly datasetRid:     Dataset.Rid;
    readonly schema?:        TabularSchema | null;
    readonly schemaRemoved?: boolean;
    readonly cursor?:        string | null;
}

// The dataset write protocol (open → register → commit / abort) and view resolution.
@Injectable()
export class TransactionRepository extends Repository(CatalogDB.database) {

    constructor(
        @InjectDurableEvent(DurableEvent.DatasetUpdated)
        private readonly durableDatasetUpdatedEvent: DurableEventHandle<typeof DurableEvent.DatasetUpdated>,
    ) {
        super();
    }



    @Transactional()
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



    @Transactional()
    public async registerChanges(
        principal:      Principal,
        datasetRid:     Dataset.Rid,
        rid:            Transaction.Rid,
        changes:        Transaction.FileChange[],
    ): Promise<void> {
        await this.requireOpen(datasetRid, rid);

        if (changes.length === 0)
            return;

        await this.trx
            .insertInto('catalog.transaction_change')
            .values(changes.map((change) => CatalogDB.TransactionChange.fromDomain(rid, change)))
            .execute();
    }



    // Adds one file to an open transaction — a job's output. An append only adds: a name the dataset already has is
    // refused, as Foundry refuses it. Its files are all one format, since a version is read one way. Tabular ones also
    // share one schema: the first file's is staged on the transaction (committed with it by `commitMany`); a later
    // file must have the same columns. Raw files have none. The transaction's row lock serialises files registered at
    // once.
    @Transactional()
    public async registerFile(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        rid:        Transaction.Rid,
        file:       Extract<Transaction.FileChange, { op: 'add' }>,
        schema:     TabularSchema | null,
    ): Promise<void> {
        const transaction = await this.requireOpen(datasetRid, rid);

        if (transaction.type === 'append') {
            const view = await this.resolveView(principal, datasetRid, transaction.branch);

            if (view.files.some((existing) => existing.logicalPath === file.logicalPath))
                throw new ConflictException(`The dataset already has a file named ${file.logicalPath}`);
        }

        const other = await this.trx
            .selectFrom('catalog.transaction_change')
            .select('format')
            .where('transaction_rid', '=', rid)
            .where('op', '=', 'add')
            .limit(1)
            .executeTakeFirst();

        if (other && other.format !== file.format) {
            const message = `${file.logicalPath} is ${file.format}; the output's other files are ${other.format}`;

            throw new BadRequestException(message);
        }

        const staged = transaction.schema?.columns;

        if (schema && !staged) {
            await this.trx
                .updateTable('catalog.transaction')
                .set({ schema: json(schema) })
                .where('rid', '=', rid)
                .execute();
        }
        else if (schema && JSON.stringify(staged) !== JSON.stringify(schema.columns)) {
            const message = `${file.logicalPath} doesn't have the same columns as the output's other files`;

            throw new BadRequestException(message);
        }

        await this.trx
            .insertInto('catalog.transaction_change')
            .values(CatalogDB.TransactionChange.fromDomain(rid, file))
            .execute();
    }



    // 404 unless the transaction is this dataset's, 409 unless it's still open: before a file is uploaded into it.
    @Transactional()
    public async assertOpen(principal: Principal, datasetRid: Dataset.Rid, rid: Transaction.Rid): Promise<void> {
        await this.requireOpen(datasetRid, rid);
    }



    // Renews these leases, all or none: 409 if one has lapsed or finished, since nothing revives it.
    @Transactional()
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
    //   3. committed with that sequence, its schema and, where it applies, its cursor: on a snapshot that starts a
    //      base, or on an append
    //
    // Then `catalog:dataset:updated` for each, published in this transaction. One refused: why, as requireOpen says
    // it, and nothing committed.
    @Transactional()
    public async commitMany(principal: Principal, transactions: Committing[]): Promise<Transaction[]> {

        if (transactions.length === 0)
            return [];

        // Each transaction as a row of the statement's input.
        const committing = transactions.map(({ rid, datasetRid, schema, schemaRemoved, cursor }) => ({
            rid,
            dataset_rid:    datasetRid,
            keeps_staged:   schema === undefined,
            schema:         schema ?? null,
            schema_removed: schemaRemoved ?? false,
            gives_cursor:   cursor !== undefined,
            cursor:         cursor ?? null,
        }));

        const { rows } = await sql<CatalogDB.Transaction.Row>`
            with committing as (
                select *
                  from jsonb_to_recordset(${JSON.stringify(committing)}::jsonb)
                    as c(rid text, dataset_rid text, keeps_staged boolean, schema jsonb, schema_removed boolean,
                         gives_cursor boolean, cursor text)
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
                   schema      = case when c.keeps_staged then t.schema else c.schema end,
                   schema_removed = c.schema_removed,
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



    // Each dataset's schema on the branch, as resolveView reads it — the newest one since the latest snapshot,
    // since a snapshot resets it — in two queries. Null with nothing committed, for raw files, for a trashed
    // dataset, or where RLS hides the transactions: what reads it treats them all as no columns.
    @Transactional()
    public async getSchemas(
        principal:   Principal,
        datasetRids: Dataset.Rid[],
        branch:      Foundations.Branch,
    ): Promise<Record<Dataset.Rid, TabularSchema | null>> {
        const schemas: Record<Dataset.Rid, TabularSchema | null> = {};

        for (const datasetRid of datasetRids)
            schemas[datasetRid] = null;

        const live = [...await liveResources(this.trx, datasetRids)] as Dataset.Rid[];

        if (live.length === 0)
            return schemas;

        const committed = this.trx
            .selectFrom('catalog.transaction')
            .where('dataset_rid', 'in', live)
            .where('branch', '=', branch)
            .where('status', '=', 'committed');

        const snapshots = await committed
            .select(['dataset_rid', (eb) => eb.fn.max('sequence').as('sequence')])
            .where('type', '=', 'snapshot')
            .groupBy('dataset_rid')
            .execute();

        // The newest schema set or removed: a removal's is null.
        const newest = await committed
            .distinctOn('dataset_rid')
            .select(['dataset_rid', 'sequence', 'schema'])
            .where((eb) => eb.or([eb('schema', 'is not', null), eb('schema_removed', '=', true)]))
            .orderBy('dataset_rid')
            .orderBy('sequence', 'desc')
            .execute();

        const latestSnapshot = Object.fromEntries(snapshots.map((snapshot) => [
            snapshot.dataset_rid,
            snapshot.sequence,
        ]));

        // The newest schema counts only if no snapshot came after it. Committed rows always have a sequence.
        for (const row of newest) {
            const since = latestSnapshot[row.dataset_rid] ?? 0;

            if (row.sequence! >= since)
                schemas[row.dataset_rid] = row.schema;
        }

        return schemas;
    }



    // Its schema left out: the one staged on it.
    public async commit(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        rid:        Transaction.Rid,
        schema?:    TabularSchema | null,
    ): Promise<Transaction> {

        const [committed] = await this.commitMany(principal, [{ rid, datasetRid, schema }]);

        return committed;
    }



    // Aborts the open ones among these transactions, in one query. Finished ones are left alone, so it's safe to
    // repeat. Each is addressed through its dataset, which may be trashed: aborting is how a writer cleans up after
    // one.
    @Transactional()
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



    // The file set at `sequence` (default: the branch's head): the latest
    // committed snapshot at or before it, then every later committed
    // transaction in order, applied by logical path.
    @Transactional()
    public async resolveView(
        principal:  Principal,
        datasetRid: Dataset.Rid,
        branch:     Foundations.Branch,
        sequence?:  Dataset.Sequence,
    ): Promise<Dataset.View> {
        let head = sequence;

        // Default: the branch's head.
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
                schema:   null,
                files:    [],
                rowCount: 0,
            };
        }

        const committed = this.trx
            .selectFrom('catalog.transaction')
            .where('dataset_rid', '=', datasetRid)
            .where('branch', '=', branch)
            .where('status', '=', 'committed')
            .where('sequence', '<=', head);

        const snapshot = await committed
            .select((eb) => eb.fn.max('sequence').as('sequence'))
            .where('type', '=', 'snapshot')
            .executeTakeFirst();

        const from = snapshot?.sequence ?? Dataset.Sequence.parse(1);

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

        const view = new Map<string, Dataset.View.File>();

        for (const change of changes) {
            if (change.op === 'remove') {
                view.delete(change.logical_path);
                continue;
            }

            view.set(change.logical_path, {
                ...CatalogDB.TransactionChange.toFile(change),
                logicalPath: change.logical_path,
            });
        }

        // A snapshot resets the schema: the newest one set or removed since it — none for raw files a snapshot brought,
        // or once removed.
        const latestSchema = await committed
            .select('schema')
            .where((eb) => eb.or([eb('schema', 'is not', null), eb('schema_removed', '=', true)]))
            .where('sequence', '>=', from)
            .orderBy('sequence', 'desc')
            .limit(1)
            .executeTakeFirst();

        const list = [...view.values()];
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
            schema:   latestSchema?.schema ?? null,
            files:    list,
            rowCount,
        };
    }



    // ── Housekeeping ─────────────────────────────────────────────────────────────────────────────────────────────────

    // Aborts transactions left open longer than `hours`, and lapsed ones; returns their RIDs.
    @Transactional('service')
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
    @Transactional('service')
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
    // (The dataset's liveness was checked by @Transactional — it's a top-level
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
