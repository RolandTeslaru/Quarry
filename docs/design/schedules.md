# Schedules

**Status:** designed and built 2026-11-28: the model, the API, both triggers and the reload. Not built: any UI, and syncs' move (§8). Supersedes the "schedule model" open question in [transforms.md](transforms.md) §9 and
the sync cron in [data-connection.md](data-connection.md).

A **schedule** starts a Forge build on its own: at set times, or when a dataset is updated or built. It's a **resource**,
and it's **Forge's**: Forge stores it, fires it, and the build it starts is an ordinary build. A schedule firing never
publishes a recipe; it runs the current ones ([forge.md](forge.md)).

## 1. Examples

Three schedules in one project:

| Schedule | Trigger | Target | Options |
| --- | --- | --- | --- |
| **Refresh tools** | every 6 hours: `0 */6 * * *` | `tools`, the output of a sync | forced: Forge can't see the source change |
| **Weekly report** | every Monday at 09:00, Europe/Bucharest: `0 9 * * 1` | `weekly_report` and everything upstream of it | stale only |
| **Clean on arrival** | when `tools` is updated | `tools_clean` | stale only |

Refresh tools fires at 00:00, 06:00, 12:00 and 18:00 and starts a build of `tools`, which runs the sync. Its new version is
a Catalog commit, so **Clean on arrival** fires and builds `tools_clean` from it. On Monday at 09:00 **Weekly report**
builds whatever is stale between the raw datasets and `weekly_report`; if nothing is stale, it builds nothing.

## 2. Terms

| Term | Meaning |
| --- | --- |
| **Schedule** | The resource: a trigger, a target, build options and an owner. |
| **Trigger** | When it fires: a **time trigger** (cron) or an **event trigger** (datasets updated or built). |
| **Target** | What it builds: a Forge build target, as `POST /api/forge/builds` takes it. |
| **Firing** | One time the trigger matched. A firing starts a build, or fails and says why. |
| **Owner** | Who the builds run as. The creator, to start with. |

## 3. The model

```ts
Forge.Schedule = {
    rid:          ri.forge.main.schedule.<uuid>     // a library resource, type 'schedule'
    trigger:      Trigger
    target:       Forge.Build.Target                 // manual | upstream | connecting, as a build's
    forceBuild:      boolean                         // build fresh outputs too
    failureStrategy: Forge.Build.FailureStrategy     // { onJobFailure, jobRetryCount }, as a build's
    ownerRid:     User.Rid                           // its builds run as them
    paused:       boolean
    lastFiring:   { at, outcome: 'started' | 'failed', buildRid | null, message | null } | null
}

Trigger =
    | { type: 'time',  cron: string, timeZone: string }                          // five-field cron, an IANA zone
    | { type: 'event', event: 'dataset-updated' | 'dataset-built', datasetRids: Dataset.Rid[] }
```

The name, description and folder are the Library's, as for every resource. Schedules run on `main` only for now.

### Time triggers

A five-field cron in a time zone, so "every day at 03:00" stays 03:00 across daylight saving. The UI offers presets that
write the cron; the cron is what's stored:

| Preset | Cron |
| --- | --- |
| Every N hours | `0 */N * * *` |
| Every day at 03:00 | `0 3 * * *` |
| Every Monday at 09:00 | `0 9 * * 1` |
| Weekdays at 07:30 | `30 7 * * 1-5` |
| The 1st of the month at 00:00 | `0 0 1 * *` |
| Custom | any five-field cron |

A firing missed while the server was down isn't run afterwards, the way cron behaves.

### Event triggers

| Event | Fires when | From |
| --- | --- | --- |
| `dataset-updated` | a dataset has a new version on main, whoever wrote it: a build, a sync, an upload | Catalog's `DatasetUpdated` |
| `dataset-built` | a job writing the dataset succeeded, **with or without new data** | Forge's `JobSucceeded` |

With several datasets it fires when **any** of them matches. "All of them since the last firing" is later (§9).

## 4. Resource and permissions

- **A library resource**, type `schedule`, made in a folder like any other. Its own row is `forge.schedule` (§6),
  created with `@EnsureResource('schedule')` in the same transaction.
- **Creating or changing one** needs `write` on its folder, as for any resource. It also needs the access a build of its
  target needs, `write` on every target resource, and `read` on every trigger dataset.
- **Its builds run as its owner.** A firing acts as `Principal.onBehalfOf(owner, 'schedule:<rid>')`, so Gatekeeper checks
  the owner as for a build they started themselves. The build's `createdBy` is the owner, and its new `scheduleRid` says
  which schedule started it. An owner who loses `write` on a target stops it working: the firing fails and says so.
- **Object types and link types can't be targets** ([ontology-indexer.md](ontology-indexer.md) §5): saving refuses them.
  Indexing follows from the datasets' commits, so a user's schedule targets the backing dataset. Holocron's own
  schedules are §9. Forge doesn't refuse an object type as a *build* target today either; the same check belongs there.

## 5. Firing

**Time.** One BullMQ job scheduler per schedule that isn't paused: id = the schedule's RID, its cron and time zone, on a
plain queue, `forge.fire-schedule`. Timers don't need a durable queue ([durable-queues.md](durable-queues.md)). Saving,
pausing, resuming and trashing a schedule upsert or remove its scheduler after the commit.

Postgres is the truth; Redis only holds the timers, and it runs without persistence. So the server **reloads** them from
`forge.schedule`: it upserts every active time schedule (the same id again changes nothing) and removes every scheduler
id it doesn't know. It reloads **on boot** and **whenever its Redis connection comes back** (ioredis's `ready` after a
reconnect), so a Redis restart under a running server loses its schedules only until the reconnect. A firing due while
Redis was down isn't run afterwards.

**Events.** Two durable event listeners in Forge: `Forge.EventListener.ScheduleDatasetUpdated` takes Catalog's
`DatasetUpdated`, and `ScheduleJobSucceeded` Forge's own `JobSucceeded`, whose job's recipe names the datasets it wrote.
Each looks up the active schedules with that event on those datasets (a GIN index on the trigger's `datasetRids`) and
fires each one once. It acks once handled, like Holocron's listeners.

**A firing**, for either kind:

1. Load the schedule. A paused one has no timer and isn't looked up for events.
2. Start a build as its owner (`Principal.delegate(owner, 'schedule:<rid>')`): `initializeBuild` with its target and
   options, and `scheduleRid` set. **Run now** starts it as the caller instead.
3. Record the outcome on `lastFiring`:

| Outcome | When |
| --- | --- |
| `started` | the build was created; `buildRid` points at it. With nothing stale it has no jobs and succeeds at once |
| `failed` | the build wasn't started, with Forge's message: "Already being built: …" while a build holds its outputs, a lost permission, a target with no recipe |

A failed firing isn't queued: the next one tries again.

A trashed schedule's timer stays in Redis until the next reload; its firings fail with a 404, logged, and record
nothing.

**Loops.** A schedule triggered by `tools` that also builds `tools` would fire itself forever. Saving refuses an event
trigger on a dataset the target names. When firing, an event caused by a build the schedule itself started (the
build's `scheduleRid`) is ignored. A cycle through two schedules isn't caught yet.

## 6. Storage

In `forge/` (new migration):

| Table | Columns |
| --- | --- |
| `forge.schedule` | `rid` (→ `library.resource`), `trigger` jsonb, `target` jsonb, `force_build`, `failure_strategy` jsonb, `owner_rid` (→ `identity.user`), `paused`, `last_firing` jsonb. GIN indexes on `trigger -> 'datasetRids'` and `target -> 'resourceRids'`, for the listeners and the list by resource |
| `forge.build.schedule_rid` | new, nullable: the schedule that started the build |

A schedule's history is its builds (`forge.build where schedule_rid = …`), plus its last firing for one that failed.

## 7. API

| Route | What |
| --- | --- |
| `POST /api/forge/schedules` | create: `{ parentRid, name, description, trigger, target, forceBuild, failureStrategy }` |
| `GET /api/forge/schedules?resourceRid=` | the schedules the caller can see, or those targeting or triggered by a resource |
| `GET /api/forge/schedules/:rid` | one, with its last firing |
| `PUT /api/forge/schedules/:rid` | replace its trigger, target and options |
| `POST /api/forge/schedules/:rid/pause` · `/resume` | pause or resume |
| `POST /api/forge/schedules/:rid/run` | fire it now, as the caller |
| `GET /api/forge/builds?scheduleRid=` | its builds |

Trashing, restoring and moving are the Library's, like any resource.

## 8. Syncs

A sync's `schedule` column goes. Nothing has read it since syncs moved onto Forge, so a cron set there never runs today.

- The sync dialog's **Schedule** step creates a Forge schedule: a time trigger, target `manual` on the sync's dataset,
  `forceBuild: true`. It's created in the sync's folder and named after the sync.
- The sync panel shows the schedules targeting its dataset, and its run history is that dataset's builds, as now.
- Dropping the column isn't additive, and the dev database is shared, so it needs a word before it's run.
- `SyncRepository.listScheduled` and the stale "sync schedule reconcile" in the system worker's descriptions go with it.

## 9. Later

- **Several triggers, AND / OR:** "every day at 03:00, and only if `tools` was updated since the last firing".
- **More events:** a schedule succeeded; a recipe changed (Forge's `RecipeChanged`).
- **Project-scoped schedules**, run as a service account instead of a person, and **transferring ownership**.
- **Branches** other than main.
- **Holocron's schedules:** each object type's 6-hour indexation, owned by Holocron's account. It targets the object type
  and builds nothing upstream. An indexation drains the edit queue before it builds, so it fires through Holocron
  (`startIndexation`), not through a plain build.
- **The Scheduler app:** every schedule you can see, its next firing, its history. The first UI is the sync dialog and a
  Schedules section on the dataset page.

## 10. Open questions

- **Who owns a schedule** whose creator leaves: it stops, or passes to someone.
- **Notifications** on a failed firing or a failed build.
- **Catching up** after downtime: run a missed firing once on boot, or never.
