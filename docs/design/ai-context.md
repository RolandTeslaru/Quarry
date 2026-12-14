# Finding your way around Quarry

Use the [documentation index](../README.md) to find a topic and the [architecture overview](../../ARCHITECTURE.md)
for the runtime. Check the assigned checkout and its changes before relying on examples from a different branch.

- For a screen, start at the [app registry](../../platform/frontend/src/routes/shell.layout/components/apps.ts)
  and follow its routes into the owning [SDK](../../platform/frontend/src/SDKs).
- For a request, follow the [domain contract](../../libraries/shared/domain) to the controller, service
  and repository. [Server registration](../../platform/server/src/main-server.module.ts) determines which
  modules actually run.
- For storage, read the [migration order](../../platform/kernel/db/migrator.ts) and all subsequent SQL
  changes to the table. The first migration can use names that later migrations move or rename.
- For background work, find the publisher, the queue or event registration and the processor. A schema
  or a form field alone does not establish that work is scheduled.
- Use [reference implementations](../engineering/reference-implementations.md) and the
  [repository guidelines](../../AGENTS.md) when changing code. Check [test isolation](testing.md#isolation)
  before working with integration suites.

The [roadmap](../roadmap.md) records limits and open questions. Verification results belong to the
revision and environment where the checks ran.
