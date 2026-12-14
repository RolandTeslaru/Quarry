# Repository layout

[Architecture](../../ARCHITECTURE.md) explains how Quarry runs. This page maps responsibilities to
code. Start with the [server module](../../platform/server/src/main-server.module.ts) for backend
registration and the [app registry](../../platform/frontend/src/routes/shell.layout/components/apps.ts)
for the browser.

## 1. Shape

Quarry uses npm workspaces. [The root manifest](../../package.json) groups `platform/*`,
`applications/*/*` and `libraries/*`. The backend packages named `microservice` supply NestJS modules
to one server. They share the kernel and participate in the same workspace database transaction when
a service operation spans applications.

## 2. Repository layout

| Location | Responsibility |
| --- | --- |
| [platform/server](../../platform/server) | Boot, workspace migrations, HTTP controllers for kernel services, MCP tools and WebSocket gateway |
| [platform/kernel](../../platform/kernel) | Authentication, principal and transaction context, shared services, storage and queues |
| [platform/frontend](../../platform/frontend) | React shell, routes, application components and feature SDKs |
| [applications](../../applications) | Application modules, controllers, services, repositories and the Code Workspaces extension |
| [libraries/shared](../../libraries/shared) | Domain namespaces, RID types, Zod contracts, API clients and server utilities |
| [libraries/integrations](../../libraries/integrations) | Source configuration and credential definitions |
| [libraries/quarry-python](../../libraries/quarry-python) | Python transforms, probe protocol and Holocron generation loader |
| [libraries/standard-ui](../../libraries/standard-ui) | UI primitives, themes, icons and shared SDK infrastructure |
| [repository-templates](../../repository-templates) | Project files for workspaces, connector implementations and ontology merges |
| [images](../../images) | IDE and Python images for Kubernetes |

## 3. Services in detail

The [kernel](../../platform/kernel/kernel.module.ts) provides Identity, Library, Gatekeeper, Keychain,
Audit, Catalog and Realtime. Catalog owns resource versions. Datasets and Mediasets are separate
applications that interpret them.

An application exposes its module and facade through `src/index.ts`. Cross-application calls use that
facade. For example, [sync creation](../../applications/data-connection/microservice/src/services/sync/sync.service.ts)
calls Datasets to create the output and the source publisher calls Forge to register recipes.
Controllers parse requests, services choose transaction boundaries and repositories own SQL.

The [package boundary](../../platform/server/test/architecture/package-boundaries.test.ts) and
[repository](../../platform/server/test/architecture/repositories.test.ts) checks describe which
imports and decorators the implementation enforces.

## 4. Where every table lives

See the [database map](database.md) and [migrations](../../platform/server/migrations).
Workspace administrators can open `/architecture` to inspect the running database.
The [Architecture application](../../applications/architecture/microservice/src/services/schema-map)
queries its schema directly.

## 5. Domain models vs rows

Library resources share a stable RID, name, parent, flags and lifecycle metadata.
[Resource.Base](../../libraries/shared/domain/Library/Resource.ts) is the common contract.
Each owner maps database rows into its domain model. Paths change on rename or move.
A job, recipe or transaction can have a RID without being a Library resource.

For an end-to-end example follow [dataset versions](datasets.md) from the
[route](../../platform/frontend/src/apps/datasets/routes/$rid.tsx) through the
[SDK](../../platform/frontend/src/SDKs/DatasetsSDK), [contract](../../libraries/shared/domain/Dataset/api.ts)
and [server](../../applications/datasets/microservice/src).
