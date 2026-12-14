# Gatekeeper and row-level security

[Gatekeeper](gatekeeper.md) and PostgreSQL use the same resource rank model. A policy determines which
rows a database operation can see or change. An explicit service check covers the action as a whole,
especially when its effects extend beyond those rows.

## Follow a request

1. [AuthGuard](../../platform/kernel/auth/auth.guard.ts) resolves the member. Controllers pass the current
   principal to the service.
2. [SecurityGate](../../platform/kernel/services/Gatekeeper/security-gate.ts) calls `gatekeeper.assert`
   before the method body. It takes the resource RID from the second argument. Services with multiple
   resources or a RID nested in a request call the appropriate assertion directly.
3. [Service transactions](service-transactions.md) establish the unit of work. A repository's
   [operation decorator](../../platform/kernel/db/transactional/repository.ts) checks the accepted
   principal kinds and applies the principal for liveness checks and SQL.
4. [PrincipalScope](../../platform/kernel/db/transactional/principal-scope.ts) uses transaction-local
   `role`, `app.user_rid`, `app.via` and `app.scope`. A delegate sets `via`. A scoped user carries
   the serialized scope. Two calls on the same connection must run sequentially because these settings
   belong to the transaction.
5. The policy on the table applies to the resulting SQL. An inaccessible row can disappear from a
   listing or look absent to a lookup. An explicit refusal can instead raise a permission error and
   record a [denial](audit.md).

## Which check owns what?

| Operation | Where to look |
| --- | --- |
| Listing resources and changing grants | [Library and grant policies](../../platform/server/migrations/gatekeeper/001_initial.sql) |
| Testing a connection | [ProbeService](../../applications/data-connection/microservice/src/services/probe/probe.service.ts) checks source read before contacting the system |
| Creating a sync | [SyncService](../../applications/data-connection/microservice/src/services/sync/sync.service.ts) checks source write before creating an output |
| Revealing a credential | [KeychainService](../../platform/kernel/services/Keychain/keychain.service.ts) requires write to reveal values even though use needs read |
| Building resources | [ForgeService](../../applications/forge/microservice/src/forge.service.ts) checks target visibility, output writes and the required input actions |
| Reading files in storage | [DatasetService](../../applications/datasets/microservice/src/dataset.service.ts) gates previews and samples before reading bytes |

## Trash and privileged operations

The [liveness helpers](../../platform/kernel/db/transactional/liveness.ts) cover resources in trashed
subtrees as well as directly trashed resources. Recovery and cleanup can explicitly allow trashed RIDs.
The principal still matters. For example, canceling a build checks write access to its targets even
if a target was trashed after the build began.

An operation's `accepts` option restricts the allowed principal kinds. It never grants the service role.
The named Holocron index connection uses its own database role and transaction context.
