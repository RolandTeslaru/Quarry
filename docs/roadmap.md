# Roadmap

What's being built, what's next, and what's deliberately out. Updated 2026-11-28. Each item links to the design doc
that holds its detail; tick it off here when it lands.

## Just built (2026-11-27 → 28)

- [x] Lineage: an object type keeps its backing dataset → object type edge; Forge declares lineage into datasets only
  ([lineage.md](design/lineage.md) §3)
- [x] An action's edits applied to every object type's live generation in one transaction
- [x] `Forge.Build.FailureStrategy`: `{ onJobFailure, jobRetryCount }`
- [x] Forge schedules: time and event triggers, timers reloaded on boot and reconnect, the Forge app's schedule UI
  ([schedules.md](design/schedules.md))
- [x] `@Sweep`: `Foundations.Sweep`, `SweepService`; the outbox, check-run and transaction sweeps in the server
  ([jobs.md](design/jobs.md) §4)
- [x] Job retries, and the silent-jobs sweep for dead ForgeAgents ([forge.md](design/forge.md) §4)
- [x] Audit records stored in the server; the system worker removed
- [x] `generations.test.ts` on the new `applyEdits`; docs for all of the above

## Next

- [ ] **Holocron cleans up a failed generation job.** Its `JobFailed` listener aborts the type's open generation (and
  its loader login), so a dead runtime, failed by the silent-jobs sweep, no longer blocks the next indexation.
- [ ] **Holocron's 6-hour indexation.** Decide how it fires: the drain as a Forge job, so an indexation is a plain
  build and a schedule can start it (recommended); a schedule that notifies Holocron; or Holocron's own timer. Owned
  by Holocron's account, in its folder; skips a run when the edit queue is empty ([schedules.md](design/schedules.md) §9).
- [ ] **Syncs onto schedules.** The sync dialog's Schedule step creates a Forge schedule (forced, on the sync's
  dataset); drop `data_connection.sync.schedule` (not additive: needs a word for the shared dev database) and
  `SyncRepository.listScheduled` ([schedules.md](design/schedules.md) §8).
- [ ] **Rename the job status `scheduled` → `queued`** (and `scheduled_at` → `queued_at`), so "schedule" only means
  schedules. Not additive on the dev database.
- [ ] **Link indexing in Holocron.** Index link types; lookup indexes on foreign-key columns
  ([ontology-indexer.md](design/ontology-indexer.md)).

## Open bugs and gaps

- [ ] Forge: an `upstream` target nothing builds answers 500, not 409 (`where rid in ()`; skipped in `build-targets`).
- [ ] No test of an action across two object types where one apply fails and neither lands.
- [ ] Ontology Studio can't edit an object type: the save route exists, no UI calls it.
- [ ] A sweep deleted from the code leaves its BullMQ scheduler in Redis.
- [ ] Holocron records nothing about which edit sequence a generation holds (only the `edits-<upTo>.parquet` name).
- [ ] Docs: Data Connection's sync-run era (`data-connection.md`, `database.md`'s `sync_run`, `realtime.md`,
  `testing.md`) is stale since syncs moved onto Forge.

## Later

- [ ] Dev restarts: ts-node type-checks ~26k lines on every save; transpile-only (SWC) in dev.
- [ ] Schedules: several triggers with AND / OR, more events, project-scoped schedules, ownership transfer, the
  Scheduler app ([schedules.md](design/schedules.md) §9).
- [ ] An action log, and undo.
- [ ] Branching beyond datasets and code ([global-branching.md](design/global-branching.md)).
- [ ] A second server: an advisory lock per sweep.
- [ ] Function-backed actions (a Kinetics runtime for user code in actions).
- [ ] Markings: mandatory controls travelling along lineage ([gatekeeper.md](design/gatekeeper.md) §9).

## Out of scope

- Pipeline Builder: not being built.
- The graph index (ProximaDB): left out of Quarry for now.
