# Jobs & Queues

The [server](../../platform/server/src/main-server.module.ts) hosts BullMQ processors. The
processors for builds and checks start [Kubernetes jobs](kubes.md) for individual attempts.

---

## 1. Principles

- **Postgres is the source of truth; BullMQ only delivers and times.** What a job is, and how it went, lives in its
  domain's tables (`forge.job`, `code_workspace.check_run`, `forge.schedule`, `durable.outbox`). Schedule timers can be reconstructed from PostgreSQL. The outbox retains unacknowledged messages.
- **One queue per kind of job**, named `<service>.<job>` (dots, never colons: BullMQ uses colons in Redis keys). A
  sweep's queue is `<service>.sweep.<name>` (§4).
- **Each service owns its queues** like it owns its tables: declared in its shared domain, exported as
  `<Service>.Queue` (and `<Service>.Sweep`) next to `<Service>.API`, with `Foundations.Queue.define` (name, job
  schema, result schema, options). Contracts live in `@quarry/shared`; the BullMQ runtime is the kernel's.
- **Jobs are validated on both ends.** The producer builds a typed payload; the processor parses `job.data` with the
  same zod schema, since Redis data is untyped and a deploy can leave old-shaped jobs in a queue.
- **Jobs are idempotent and deduplicated**; delivery is at-least-once.
- **Work crosses from Postgres to Redis only through a durable queue's outbox** ([durable-queues.md](durable-queues.md)),
  never enqueued inside a database transaction in the hope that both commit. Timers are the exception: a tick isn't
  written in any transaction, so there's nothing to hold in the outbox.

---

## 2. Queue definitions

### The contract — `shared/domain/Foundations/Queue.ts`

Pure zod and types, no BullMQ dependency:

```ts
export namespace Queue {
    /** A queue's identity — Redis keys, processor routing and producers hang off it. */
    export const Name = z.string().regex(/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/).brand("Foundations.Queue.Name")

    export interface Options { attempts?, backoff?, removeOnComplete?, removeOnFail? }   // BullMQ-compatible subset

    export interface Definition<J extends z.ZodType, R extends z.ZodType> {
        readonly name: Name;  readonly job: J;  readonly result: R;  readonly options?: Options
    }

    /** Throws at module load on a malformed name. */
    export const define = (definition: { name: string; job; result; options? }) => Definition

    export type JobOf<Q>, InputOf<Q>, ResultOf<Q>
}
```

`Name` is validated and branded because a mismatched name is a silent failure: jobs land on a queue no processor
listens to. `<service>.<job>`, kebab-case, exactly one dot. A sweep's name has its own pattern (§4).

### The runtime — `platform/kernel/infra/queue.ts`

```ts
/** The only way the server enqueues. */
@Injectable()
export class QueueManager {
    add<Q>(queue: Q, job: InputOf<Q>, options?: JobsOptions): Promise<Job>;
    request<Q>(queue: Q, job: InputOf<Q>, timeoutMs: number): Promise<ResultOf<Q>>;     // request/reply
    upsertScheduler<Q>(queue: Q, schedulerId: string, repeat, job: InputOf<Q>): Promise<void>;
    removeScheduler(queue, schedulerId): Promise<void>;
    schedulerIds(queue): Promise<string[]>;
    onReady(listener): void;                     // the queues' Redis connection ready: on connecting, and after a reconnect
}
```

Consumers are `@Processor` classes on `JobProcessor` (`libraries/shared/server/queue.ts`), which parses `job.data`
before `handle` sees it and the result before BullMQ stores it. The server's processors connect through `KernelModule`'s
`BullModule.forRoot`.

### A service's queues — `shared/domain/Forge/queue.ts`

Each queue is a namespace with `Job`, `Result` and its `Definition`:

```ts
export namespace Queue {                                    // → Forge.Queue

    /** Run one attempt of one job. The BullMQ job id is `<rid>_<attempt>`, so a repeated send is ignored. */
    export namespace RunJob {
        export const Job    = z.object({ jobRid: JobD.Rid, attempt: z.number().int().positive() })
        export const Result = z.object({ status: z.enum(["succeeded", "failed", "skipped"]) })

        export const Definition = Foundations.Queue.define({
            name:    "forge.run-job",
            job:     Job,
            result:  Result,
            options: { removeOnComplete: 1000, removeOnFail: 1000 },
        })
    }

    export namespace FireSchedule { Job, Result, Definition }   // a time schedule's tick
}
```

**Contract vs policy.** `shared` holds what both sides must agree on: name, payload, result, default options, the
dedup key. Tuning that only the consumer cares about stays next to the code that uses it: `SILENT_MINUTES` in
`ForgeService`, `STALE_OPEN_HOURS` in `CatalogService`. A sweep's interval is part of its definition (§4), since the
sweep is produced and consumed by the same server.

---

## 3. All queues

| Queue | Owner namespace | Consumer | Producer | Job id / dedup |
|---|---|---|---|---|
| `forge.run-job` | `Forge.Queue.RunJob` (durable: `Forge.DurableQueue.RunJob`) | server (`RunJobProcessor`, concurrency `FORGE_JOB_SLOTS`) | Forge, through the outbox: added with the commit that schedules a job (a root, a ready child, a retry) | `<jobRid>_<attempt>` |
| `forge.fire-schedule` | `Forge.Queue.FireSchedule` | server (`FireScheduleProcessor`) | one BullMQ job scheduler per active time schedule, id = its RID ([schedules.md](schedules.md) §5) | — |
| `code-workspace.run-check` | `CodeWorkspace.CI.Queue.RunCheck` (durable: `CodeWorkspace.CI.DurableQueue.RunCheck`) | server (`RunCheckProcessor`, concurrency `CODE_WORKSPACE_CHECK_SLOTS`) | the server, through the outbox: added when a check run is scheduled | the check run's RID |
| `audit.record` | `Audit.Queue.Record` (durable: `Audit.DurableQueue.Record`) | server (`AuditRecordProcessor`, concurrency 4) | `AuditRepository.record` / `recordOpen`, in the access's transaction | the record's: stored once |
| `holocron.recipe-changed`, `holocron.backing-dataset-updated`, `holocron.job-failed`, `holocron.build-canceled` | `Holocron.EventListener.*` | server (Holocron) | Forge's and Datasets' durable events ([durable-queues.md](durable-queues.md)) | the event's id |
| `forge.schedule-dataset-updated`, `forge.schedule-job-succeeded` | `Forge.EventListener.*` | server (`ScheduleService`) | Datasets' `DatasetUpdated`, Forge's `JobSucceeded` | the event's id |
| `forge.sweep.silent-jobs`, `catalog.sweep.transactions`, `code-workspace.sweep.check-runs`, `durable.sweep.outbox`, `holocron.sweep.edit-queues`, `library.sweep.trash`, `library.sweep.graveyard` | `<Service>.Sweep.*` | server (`SweepService`) | each sweep's job scheduler (§4) | — |

Library's two sweeps empty the trash ([purge.md](purge.md) §6): `library.sweep.trash`, daily, purges roots past their
30 days and finishes purges that never ended; `library.sweep.graveyard`, weekly, deletes the tombstones nothing refers
to any more.

---

## 4. Sweeps

A **sweep** is periodic housekeeping over a domain's own tables, such as jobs that stopped
reporting heartbeats or transactions left open. It's declared like a queue, plus how often it runs, and runs in the server.

```ts
// shared domain: Forge.Sweep
export namespace SilentJobs {
    export const Result = z.object({ retried: z.number().int(), failed: z.number().int() })

    export const Definition = Foundations.Sweep.define({
        service: "forge",
        name:    "silent-jobs",                 // → "forge.sweep.silent-jobs"
        result:  Result,
        every:   60_000,
    })
}

// the server: the method that sweeps
@Sweep(Forge.Sweep.SilentJobs.Definition)
public async sweepSilentJobs(): Promise<Forge.Sweep.SilentJobs.Result> { … }
```

- **`Foundations.Sweep`** is a queue definition with `every` and no input: every tick does the same thing. Its name is
  built as `<service>.sweep.<name>` and checked against its own pattern; it carries the queue name's brand, so
  everything else treats it as any queue.
- **`@Sweep(definition)`** (`platform/kernel/infra/sweep`) only marks the method. It takes no arguments and returns the
  definition's result, checked at compile time. A sweep uses its own service principal.
- **`SweepService`**, once per server in `KernelModule`, finds every `@Sweep` method among the providers on boot
  (Nest's `DiscoveryService`). For each it upserts a BullMQ job scheduler (id `singleton`) adding a tick every
  `every`, and starts a worker of its own at concurrency 1: sweeps run beside each other, and none runs twice at once.
  A failing run is logged and marked failed; the next tick runs anyway. Each run's result stays on its BullMQ job
  (the last 50).
- `SweepService.ping(definition)` queues an immediate tick on the same worker. When a change makes work
  available, use `afterCommit` to ping the sweep. The scheduled ticks also pick up missed wake-ups.
- **Tests** set `QUARRY_SWEEPS=off`, and call the sweep's method themselves.
- **One server.** Concurrency 1 holds within a process. A second server would need a lock per sweep (a Postgres
  advisory lock); until then, sweeps keep their updates conditional so an overlap would be harmless.
- A sweep deleted from the code leaves its scheduler in Redis until it's removed by hand.

| Sweep | Every | What |
|---|---|---|
| `forge.sweep.silent-jobs` | minute | running jobs with no heartbeat for 2 minutes: tried again while their build's `failureStrategy.jobRetryCount` allows, failed otherwise ([forge.md](forge.md)). None in the server's first 2 minutes, since heartbeats can't land while it's down |
| `catalog.sweep.transactions` | hour | transactions left open over 24 hours aborted; the files of those aborted in the last 7 days deleted from the Lake |
| `code-workspace.sweep.check-runs` | minute | check runs whose runner went silent for 35 minutes failed, and each workspace's next scheduled |
| `durable.sweep.outbox` | minute | every durable queue's unsent and stale messages sent again ([durable-queues.md](durable-queues.md)) |
| `ontology-storage.sweep.retired-generations` | 12 hours and after retirement | removes older generation tables, their search rows and loader roles ([holocron.md](holocron.md) §5) |
| `holocron.sweep.edit-queues` | 6 hours | each object type with edits still queued indexed again, so they reach its merged dataset ([holocron.md](holocron.md) §4) |

---

## 5. Conventions

- **Names** — `<service>.<job>`, kebab-case segments, defined once in the owning service's `<Service>.Queue`; sweeps
  `<service>.sweep.<name>` in `<Service>.Sweep`.
- **Payloads** — IDs and small values only; never rows or file contents. The processor reads current state from
  Postgres.
- **Timers** — BullMQ job schedulers with a fixed id: a sweep's `singleton`, a schedule's RID. Redis runs without
  persistence, so whoever owns them sets them again from Postgres (schedules on boot and on reconnect, sweeps on boot).
- **Redis prefix** — `quarry`, so a shared Redis can't collide with other apps.
- **Retention** — `removeOnComplete` / `removeOnFail` on every queue; history lives in Postgres, not Redis.
- **Graceful shutdown** — processes call `enableShutdownHooks()`; BullMQ's `close()` waits for the active job or lets
  it be re-delivered.
