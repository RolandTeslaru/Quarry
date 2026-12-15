---
name: quarry-build-automation
description: Plan or trigger a Quarry Forge build, set up recurring or event-driven schedules, and verify whether the requested work ran.
---

# Choose the build boundary

Find the output RIDs. A workspace, source or recipe RID identifies a producer. Forge targets the
resources that producer writes. Check the recipe for additional outputs before running a build.

- `manual` targets only the named outputs with their inputs as they are.
- `upstream` includes upstream dependencies.
- `connecting` selects the paths between specified input datasets and target outputs.

For example, to refresh one external sync explicitly, call `quarry_forge_start_build` with

```json
{
    "target": {
        "type": "manual",
        "resourceRids": ["<sync output RID>"]
    },
    "forceBuild": true
}
```

By default Forge skips fresh outputs. Force a build only when recomputation is intended.
Inspect the returned build RID with `quarry_forge_get_build`. Check jobs, attempts and output
versions before reporting a refresh. Submission alone is insufficient.

## Automate only when requested

Check `quarry_forge_list_schedules` for existing triggers on the output. A new schedule is active
and runs as its creator. Confirm the intended time zone for a time trigger. For example, a daily
06:30 UTC trigger uses `{"type":"time","cron":"30 6 * * *","timeZone":"UTC"}`.

For an event trigger, distinguish a new dataset version from a successful job that may produce no
new version. Avoid a trigger that fires on its own output. Read an existing schedule before editing
and retain the target, trigger, force setting and failure strategy unless the user changes them.

A manual schedule run uses the caller's permissions. Its success cannot verify that a future
automatic firing will succeed as the schedule's creator.
