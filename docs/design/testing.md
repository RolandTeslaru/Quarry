# Testing Quarry

Check the [root scripts](../../package.json) and the target workspace's manifest for the current
suite list. TypeScript checks, a production build and live integration tests answer different questions.

## Running

Run from the repository root. Read [Isolation](#isolation) before running a database-backed suite.

| Scope | Command |
| --- | --- |
| Workspace typechecks | `npm run typecheck` |
| Frontend typecheck | `npm run typecheck --workspace=platform/frontend` |
| Shared domain tests | `npm run test --workspace=libraries/shared` |
| Dataset integration suite | `npm run test --workspace=applications/datasets/microservice` |
| One Forge suite | `npm run test --workspace=applications/forge/microservice -- test/forge/schedule-firing.test.ts` |
| Server and frontend bundles | `npm run build` |

The root test script selects an explicit set of workspaces. Python tests live separately in
[libraries/quarry-python](../../libraries/quarry-python) and in individual
[connector templates](../../repository-templates/data-connectors). Inspect the corresponding
`pyproject.toml` for dependency groups. A Python test exercising an in-memory connector or local
upload server does not establish that a real external system or Kubernetes job works.

## Isolation

**The integration harness recreates databases, flushes a Redis database and removes a Git directory.**
Use dedicated test resources. The [environment helper](../../platform/kernel/testing/test-env.ts)
reads connection settings from the checkout. Verify the hosts as well as the database names.
Do not run two suites concurrently against the same targets.

Set `QUARRY_TEST_*` overrides **in the shell before starting the test process**. The helpers read them
at module import, before `useTestEnv` loads the checkout's `.env` for connection URLs. Putting the
overrides only in that file can leave the defaults selected.

For example, after reserving a separate Redis database and disposable database names and Git directory
for this run, pass them directly to the command. The sample values below must be unused on your hosts.

```sh
QUARRY_TEST_DATABASE=quarry_test_2 \
QUARRY_TEST_REDIS_DATABASE=14 \
QUARRY_TEST_GIT_ROOT="$PWD/.data/test-git-2" \
QUARRY_TEST_ONTOLOGY_INDEX_DATABASE=quarry_ontology_index_test_2 \
npm run test --workspace=applications/forge/microservice -- test/forge/schedule-firing.test.ts
```

| Setting | Default | What setup does |
| --- | --- | --- |
| `QUARRY_TEST_DATABASE` | `quarry_test` | Force-drops, recreates and migrates this database |
| `QUARRY_TEST_REDIS_DATABASE` | `15` | Flushes this logical Redis database |
| `QUARRY_TEST_GIT_ROOT` | `.data/test-git` | Recursively removes the directory |
| `QUARRY_TEST_ONTOLOGY_INDEX_DATABASE` | `quarry_ontology_index_test` | Recreates the separate index database for suites using Holocron |

The database names must match the prefixes enforced by the helpers. A parallel run needs independent
values for every resource it shares. The [workspace setup](../../platform/kernel/testing/test-database.ts)
does not isolate every external system. Check the target suite's setup for object storage, Git and
cluster access. [Index setup](../../platform/kernel/testing/ontology-index-test-env.ts) uses the index
server's own migration credentials.

## Examples

- [Package boundaries](../../platform/server/test/architecture) verify imports and repository conventions.
- [Transaction callbacks](../../platform/server/test/infra/transaction.test.ts) and
  [principal switching](../../applications/datasets/microservice/test/datasets/roles.test.ts) exercise
  database behavior.
- [Forge](../../applications/forge/microservice/test/forge) covers planning, job state and schedules.
- [Code Workspaces](../../applications/code-workspace/microservice/test/code-workspace) covers Git,
  checks and publication. Inspect which calls the harness simulates before drawing conclusions about pods.
- [Dataset tests](../../applications/datasets/microservice/test/datasets) cover reads, views, file
  transactions and durable events.
