import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { sql } from 'kysely';
import { Catalog, Foundations, Library, Storage } from '@quarry/shared/domain';
import { Principal } from '@quarry/platform-kernel/auth/principal';
import { Repository, liveResources } from '@quarry/platform-kernel/db/transactional';
import { json } from '@quarry/platform-kernel/db/table';
import { CatalogDB } from '../../catalog.db';

import Transaction = Catalog.Transaction;
import Resource    = Library.Resource;

const LEASE_FROM_NOW = sql<Date>`now() + make_interval(secs => ${Transaction.LEASE_MS / 1000})`;

export interface Committing extends Transaction.Address {
    readonly incremental?: Transaction.Incremental;
}

// The resource write protocol (open → register → commit / abort) and version resolution.
@Injectable()
export class TransactionRepository extends Repository<CatalogDB.Tables> {

    @Transactional()
    @Repository.Operation()
    public async open(principal: Principal, targetRid: Resource.Rid, values: {
        rid:        Transaction.Rid;
        branch:     Foundations.Branch;
        type:       Transaction.Type;
        provenance: Transaction.Provenance;
    }): Promise<CatalogDB.Transaction.Row> {

        const { rid, branch, type, provenance } = values;

        await this.abortLapsed([targetRid], branch);

        // transaction_one_open: a second writer on the same branch fails here with 23505 → Conflict.
        return this.trx
            .insertInto('catalog.transaction')
            .values({
                rid,
                target_rid:  targetRid,
                branch,
                type,
                provenance:  json(provenance),
                started_by:  Principal.actorOf(principal),
            })
            .returningAll()
            .executeTakeFirstOrThrow();
    }



    // Targets inside the batch aren't top-level arguments, so liveness is checked here.
    @Transactional()
    @Repository.Operation()
    public async openMany(
        principal: Principal,
        branch:    Foundations.Branch,
        values:    (Transaction.Opening & {
            rid:        Transaction.Rid;
            provenance: Transaction.Provenance;
        })[],
    ): Promise<CatalogDB.Transaction.Row[]> {

        if (values.length === 0)
            return [];

        const targetRids = values.map((value) => value.targetRid);

        const live = await liveResources(this.trx, targetRids);

        if (targetRids.some((rid) => !live.has(rid)))
            throw new NotFoundException('Not found');

        await this.abortLapsed(targetRids, branch);

        const busy = await this.trx
            .selectFrom('catalog.transaction')
            .select('target_rid')
            .where('target_rid', 'in', targetRids)
            .where('branch', '=', branch)
            .where('status', '=', 'open')
            .executeTakeFirst();

        if (busy)
            throw new ConflictException(`${busy.target_rid} is already being written`);

        return this.trx
            .insertInto('catalog.transaction')
            .values(values.map((value) => ({
                rid:         value.rid,
                target_rid:  value.targetRid,
                branch,
                type:        value.type,
                provenance:  json(value.provenance),
                incremental: value.incremental ? json(value.incremental) : null,
                started_by:  Principal.actorOf(principal),
                expires_at:  LEASE_FROM_NOW,
            })))
            .returningAll()
            .execute();
    }



    // Lock the transaction during registration so concurrent writers cannot replace an existing path.
    @Transactional()
    @Repository.Operation()
    public async registerFiles(
        principal: Principal,
        targetRid: Resource.Rid,
        rid:       Transaction.Rid,
        files:     Catalog.Version.File[],
    ): Promise<void> {

        const transaction = await this.requireOpen(targetRid, rid);

        if (transaction.type === 'append') {
            const version = await this.getVersionFiles(principal, targetRid, transaction.branch);
            const paths   = new Set(version.files.map(file => file.logicalPath));

            for (const { logicalPath } of files) {
                if (paths.has(logicalPath)) {
                    const message = `The ${Resource.getType(targetRid)} already has a file named ${logicalPath}: `
                                  + 'write it as a snapshot to replace its files';

                    throw new ConflictException(message);
                }
            }
        }

        await this.trx
            .insertInto('catalog.transaction_change')
            .values(files.map(file => ({
                transaction_rid: rid,
                logical_path:    file.logicalPath,
                op:              'add' as const,
                format:          file.format,
                key:             file.key,
                bytes:           file.bytes,
            })))
            .execute();
    }



    @Transactional()
    @Repository.Operation()
    public async assertOpen(principal: Principal, targetRid: Resource.Rid, rid: Transaction.Rid): Promise<void> {
        await this.requireOpen(targetRid, rid);
    }



    // Renews these leases, all or none: 409 if one has lapsed or finished, since nothing revives it.
    @Transactional()
    @Repository.Operation()
    public async heartbeatMany(
        principal:    Principal,
        transactions: Transaction.Address[],
    ): Promise<void> {

        const renewed = await this.trx
            .updateTable('catalog.transaction')
            .set({ expires_at: LEASE_FROM_NOW })
            .where((eb) => eb.or(transactions.map((transaction) => eb.and([
                eb('rid', '=', transaction.rid),
                eb('target_rid', '=', transaction.targetRid),
            ]))))
            .where('status', '=', 'open')
            .where('expires_at', '>=', sql<Date>`now()`)
            .returning('rid')
            .execute();

        if (renewed.length < transactions.length)
            throw new ConflictException('A transaction lapsed or finished');
    }



    // Lock the open transactions and advance their heads together. A single refused commit rolls back the batch.
    @Transactional()
    @Repository.Operation()
    public async commitMany(principal: Principal, transactions: Committing[]): Promise<Transaction.Committed[]> {

        if (transactions.length === 0)
            return [];

        const committing = transactions.map(({ rid, targetRid, incremental }) => ({
            rid,
            target_rid: targetRid,
            incremental,
        }));

        const { rows } = await sql<CatalogDB.Transaction.Row>`
            with committing as (
                select *
                  from jsonb_to_recordset(${JSON.stringify(committing)}::jsonb)
                    as c(rid text, target_rid text, incremental jsonb)
            ),
            open as (
                select t.rid, t.target_rid, t.branch
                  from catalog.transaction t
                  join committing c on c.rid = t.rid and c.target_rid = t.target_rid
                 where t.status = 'open'
                   and coalesce(t.expires_at >= now(), true)
                   for update of t
            ),
            bumped as (
                update catalog.head b
                   set last_sequence = b.last_sequence + 1
                  from open o
                 where b.target_rid = o.target_rid and b.branch = o.branch
             returning b.target_rid, b.branch, b.last_sequence
            )
            update catalog.transaction t
               set status      = 'committed',
                   sequence    = bumped.last_sequence,
                   incremental = coalesce(c.incremental, t.incremental),
                   finished_at = ${new Date()}
              from open o
              join committing c on c.rid = o.rid
              join bumped on bumped.target_rid = o.target_rid and bumped.branch = o.branch
             where t.rid = o.rid
         returning t.*`.execute(this.trx);

        // A transaction that didn't commit: requireOpen throws why, and the whole database transaction rolls back.
        const committedRids = new Set(rows.map((row) => row.rid));

        for (const { rid, targetRid } of transactions)
            if (!committedRids.has(rid))
                await this.requireOpen(targetRid, rid);

        return rows.map(CatalogDB.Transaction.toCommitted);
    }



    // The resource list is inside the payload, so the repository checks liveness in one query.
    @Transactional()
    @Repository.Operation()
    public async getLatestMany(
        principal:   Principal,
        targetRids: Resource.Rid[],
        branch:      Foundations.Branch,
    ): Promise<Record<Resource.Rid, Transaction | null>> {
        const latest: Record<Resource.Rid, Transaction | null> = {};

        if (targetRids.length === 0)
            return latest;

        const live = await liveResources(this.trx, targetRids);

        if (targetRids.some((rid) => !live.has(rid)))
            throw new NotFoundException('Not found');

        const rows = await this.trx
            .selectFrom('catalog.transaction')
            .distinctOn('target_rid')
            .selectAll()
            .where('target_rid', 'in', targetRids)
            .where('branch', '=', branch)
            .where('status', '=', 'committed')
            .orderBy('target_rid')
            .orderBy('sequence', 'desc')
            .execute();

        for (const targetRid of targetRids)
            latest[targetRid] = null;

        for (const row of rows)
            latest[row.target_rid] = CatalogDB.Transaction.toDomain(row);

        return latest;
    }



    // One extra row tells the caller whether another page follows.
    @Transactional()
    @Repository.Operation()
    public async getHistory(
        principal:  Principal,
        targetRid:  Resource.Rid,
        branch:     Foundations.Branch,
        offset:     number,
        limit:      number,
    ): Promise<Transaction.HistoryEntry[]> {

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
            .where('t.target_rid', '=', targetRid)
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



    @Transactional()
    @Repository.Operation()
    public async getCommittingMany(
        principal:    Principal,
        transactions: Transaction.Address[],
    ): Promise<Transaction.Pending[]> {

        if (transactions.length === 0)
            return [];

        const rows = await this.trx
            .selectFrom('catalog.transaction')
            .selectAll()
            .where((eb) => eb.or(transactions.map((transaction) => eb.and([
                eb('rid', '=', transaction.rid),
                eb('target_rid', '=', transaction.targetRid),
            ]))))
            .where('status', '=', 'open')
            .execute();

        const changes = await this.trx
            .selectFrom('catalog.transaction_change')
            .selectAll()
            .where('transaction_rid', '=', sql<Transaction.Rid>`any(${rows.map(row => row.rid)}::text[])`)
            .where('op', '=', 'add')
            .orderBy('logical_path')
            .execute();

        const files: Record<Transaction.Rid, Storage.File[]> = {};

        for (const row of rows)
            files[row.rid] = [];

        for (const change of changes)
            files[change.transaction_rid].push(CatalogDB.TransactionChange.toFile(change));

        return rows.map(row => ({
            transaction: CatalogDB.Transaction.toDomain(row),
            files:       files[row.rid],
        }));
    }



    // A writer must be able to abort even after its target was trashed.
    @Transactional()
    @Repository.Operation()
    public async abortMany(
        principal:    Principal,
        transactions: Transaction.Address[],
    ): Promise<void> {

        if (transactions.length === 0)
            return;

        await this.trx
            .updateTable('catalog.transaction')
            .set({
                status:      'aborted',
                finished_at: new Date(),
            })
            .where((eb) => eb.or(transactions.map((transaction) => eb.and([
                eb('rid', '=', transaction.rid),
                eb('target_rid', '=', transaction.targetRid),
            ]))))
            .where('status', '=', 'open')
            .execute();
    }



    // Replay from the last snapshot so a replacement at a logical path wins over older files.
    @Transactional()
    @Repository.Operation()
    public async getVersionFiles(
        principal:  Principal,
        targetRid:  Resource.Rid,
        branch:     Foundations.Branch,
        sequence?:  Transaction.Sequence,
    ): Promise<Catalog.Version> {

        const tip = await this.trx
            .selectFrom('catalog.head')
            .select('last_sequence')
            .where('target_rid', '=', targetRid)
            .where('branch', '=', branch)
            .executeTakeFirst();

        // Only commits advance the head, so the version numbers on a branch have no gaps.
        if (!tip || (sequence !== undefined && sequence > tip.last_sequence))
            throw new NotFoundException('Version not found');

        const head = sequence ?? tip.last_sequence;

        if (head === 0) {
            return {
                branch,
                sequence: head,
                files:    [],
            };
        }

        const committed = this.trx
            .selectFrom('catalog.transaction')
            .where('target_rid', '=', targetRid)
            .where('branch', '=', branch)
            .where('status', '=', 'committed')
            .where('sequence', '<=', head);

        const snapshot = await committed
            .select((eb) => eb.fn.max('sequence').as('sequence'))
            .where('type', '=', 'snapshot')
            .executeTakeFirst();

        const from = snapshot?.sequence ?? Transaction.Sequence.parse(1);

        const changes = await this.trx
            .selectFrom('catalog.transaction as t')
            .innerJoin('catalog.transaction_change as c', 'c.transaction_rid', 't.rid')
            .selectAll('c')
            .where('t.target_rid', '=', targetRid)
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
                transactionRid: change.transaction_rid,
                logicalPath:    change.logical_path,
            });
        }

        return {
            branch,
            sequence: head,
            files:    [...byPath.values()],
        };
    }



    // ── Housekeeping ─────────────────────────────────────────────────────────────────────────────────────────────────

    // Aborts transactions left open longer than `hours`, and lapsed ones; returns their RIDs.
    @Transactional()
    @Repository.Operation({ accepts: ['service'] })
    public async abortStale(principal: Principal.Service, hours: number): Promise<Transaction.Rid[]> {
        const rows = await this.trx
            .updateTable('catalog.transaction')
            .set({
                status:      'aborted',
                finished_at: new Date(),
            })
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
    ): Promise<Pick<CatalogDB.Transaction.Row, 'rid' | 'target_rid'>[]> {
        return this.trx
            .selectFrom('catalog.transaction')
            .select(['rid', 'target_rid'])
            .where('status', '=', 'aborted')
            .where('finished_at', '>', sql<Date>`now() - make_interval(days => ${days})`)
            .execute();
    }



    private async requireOpen(targetRid: Resource.Rid, rid: Transaction.Rid): Promise<CatalogDB.Transaction.Row> {
        const row = await this.trx
            .selectFrom('catalog.transaction')
            .selectAll()
            .select(sql<boolean>`coalesce(expires_at < now(), false)`.as('lapsed'))
            .where('rid', '=', rid)
            .where('target_rid', '=', targetRid)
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



    // Leased transactions their writers stopped renewing, aborted: the targets are free again.
    private async abortLapsed(targetRids: Resource.Rid[], branch: Foundations.Branch): Promise<void> {

        await this.trx
            .updateTable('catalog.transaction')
            .set({
                status:      'aborted',
                finished_at: new Date(),
            })
            .where('target_rid', 'in', targetRids)
            .where('branch', '=', branch)
            .where('status', '=', 'open')
            .where('expires_at', '<', sql<Date>`now()`)
            .execute();
    }
}
