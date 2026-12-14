# Schedules

A schedule is a Library resource that starts [Forge builds](forge.md). It stores a trigger, target,
owner, pause state, build options and last firing. A firing attempts to start a build. The jobs in that
build can finish later.

## 1. Set up a schedule

Open **Forge → Schedules**. Choose a time or dataset trigger, the datasets to build, whether to
include upstream work, and the destination project or folder. The
[editor](../../platform/frontend/src/SDKs/ForgeSDK/dialogs/schedule-dialogs.tsx) also exposes retries,
failure behavior and **Build even if up to date**. Use **Run** to request a firing immediately.

## 2. Targets

The editor offers direct targets and upstream builds. The [contract](../../libraries/shared/domain/Forge/Schedule.ts)
also represents connecting builds. Schedules use the currently published recipes. The trigger datasets
select when the schedule runs. The target datasets select what it builds.

## 3. Triggers

[Time presets](../../platform/frontend/src/SDKs/ForgeSDK/ui/scheduleTriggers.ts) produce cron expressions.
A time trigger stores the cron pattern and time zone. The server maintains a BullMQ scheduler per active
time trigger, keyed by schedule RID, and reloads timers on startup and Redis reconnect.

| Dataset event | What triggers it on `main` |
| --- | --- |
| `dataset-updated` | Datasets commits a version, including a manual file upload |
| `dataset-built` | A Forge job producing the watched dataset succeeds |

[ScheduleService](../../applications/forge/microservice/src/services/schedule/schedule.service.ts) deduplicates
matches within one event and skips the schedule that started the originating build. This is not a
general cycle detector across multiple schedules.

## 4. Resource and permissions

The definition requires write access to targets and read access to watched datasets. It rejects a
watched dataset that is also a target. Object and link types cannot be schedule targets.
Time and event triggers delegate to the owner. Running manually uses the caller.

## 5. Firing

A firing that starts a build records `started` and its RID, including when nothing is stale and the
build succeeds without jobs. A failure to start records `failed` with a message. The build attempt
uses a [savepoint](service-transactions.md) so a conflict can roll back the attempt and still leave a
record of the failed firing. A failed job after startup is a build outcome.

## 6. Storage

[Forge migrations](../../platform/server/migrations/forge) define `forge.schedule` and
`forge.build.schedule_rid`. The last firing belongs to the schedule. The full build history is
queried from the builds that reference it.

## 7. API

[Schedule routes](../../applications/forge/microservice/src/services/schedule/controllers/http.controller.ts)
live at `/api/forge/schedules`. Use GET and POST on the collection, GET and PUT on `/:rid` and POST
on `/:rid/pause`, `/:rid/resume` or `/:rid/run`. Library handles moving, trashing and restoring.

## 8. Syncs

To refresh an external source, target the sync's output dataset and enable **Build even if up to date**.
Forge cannot detect external changes by comparing Quarry dataset versions. The
[sync creation path](../../applications/data-connection/microservice/src/services/sync/sync.service.ts)
stores its own schedule field but does not register a timer. Create a Forge schedule explicitly.
