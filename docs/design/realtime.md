# Live updates

Quarry uses a WebSocket at `/socket` for browser updates. Domain services publish events through
[RealtimeService](../../platform/kernel/services/Realtime/realtime.service.ts) on Redis pub/sub.
Use [durable events](durable-queues.md) for work that needs delivery and acknowledgement.

## 1. Events and channels

| Channel | Event | Who can subscribe |
| --- | --- | --- |
| [Code workspace](../../libraries/shared/domain/CodeWorkspace/Event.ts) | `code-workspace:check-run:updated` | Members with read access to that workspace |
| [Forge build](../../libraries/shared/domain/Forge/Event.ts) | `forge:job:updated` | Members who can read the build through Forge |
| [Object type](../../libraries/shared/domain/Holocron/Event.ts) | `holocron:pipeline:updated` | Members with read access to the object type |

The gateway also recognizes a member's own personal channel. Use the domain's channel helpers to
construct and parse channel names. Sync execution uses the Forge build and job model.

## 2. Server

The [gateway](../../platform/server/src/services/Realtime/realtime.gateway.ts) verifies the session token
at connection time. For each subscription it parses the channel and checks the relevant resource,
build or user. A refused subscription returns a `forbidden` event. Messages are relayed to sockets
subscribed to that channel. Unsubscribing and disconnecting release subscriptions.

## 3. Browser

[RealtimeSDK](../../platform/frontend/src/SDKs/RealtimeSDK/sdk.ts) follows the auth session, tracks
listeners per channel and resubscribes on reconnect. An event tells an open screen what changed.
Pub/sub does not replay changes missed offline. Use the corresponding API to load current state.
For example, the [Forge actions](../../platform/frontend/src/SDKs/ForgeSDK/actions/build.ts) combine a
build read with its job events.
