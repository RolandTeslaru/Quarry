# Frontend architecture

The [React entry point](../../platform/frontend/src/main.tsx) initializes authentication, realtime and
TanStack Router. The [frontend README](../../platform/frontend/README.md) covers running Vite and
proxying requests.

## 1. Shell and apps

[Route configuration](../../platform/frontend/src/routes.config.ts) scans `src/apps/<app>/routes`
and mounts each directory under its folder name inside the shared shell. The root, authentication
and playground routes live in `src/routes`. The Vite plugin generates the route tree.

The [app registry](../../platform/frontend/src/routes/shell.layout/components/apps.ts) imports definitions.
Each definition describes its label, glyph, destination, supported resource types and optional creation
actions. Discovery of a route and inclusion in the app launcher are separate. A layout route renders
`App.Root` once. Pages fill the relevant [AppKit](../../platform/frontend/src/AppKit) regions.

For example, the [dataset definition](../../platform/frontend/src/apps/datasets/definition.ts) maps
dataset RIDs to the resource route. Library can navigate there without importing the viewer itself.

## 2. SDKs and request state

[SDKManager](../../libraries/standard-ui/src/SDKs/SDKManager.ts) registers classes and resolves shared
instances. A feature SDK assembles action groups, queries, selectors, dialogs and a typed store as needed.
[BaseSDK](../../platform/frontend/src/SDKs/core/BaseSDK.ts) combines store selection with TanStack Query.
Keep shared entities in the domain SDK and parameterized, screen-specific reads in the query cache.

The [dataset open action](../../platform/frontend/src/SDKs/DatasetsSDK/actions/dataset.ts) stores the
resource by RID and seeds its metadata and version queries. A row preview belongs to the requested
version and stays in the query cache. [Session cleanup](../../platform/frontend/src/SDKs/cleanup.ts)
cancels outstanding requests and resets resolved SDKs when authentication ends.

## 3. Opening a resource

Entering the [dataset route](../../platform/frontend/src/apps/datasets/routes/$rid.tsx) calls the owning
SDK's `open` action with the application ID. This returns page data and records the [visit](audit.md).
A preload fetches metadata without recording an open. Search state such as a selected media version
belongs in the [route](../../platform/frontend/src/apps/mediasets/routes/$rid.tsx).

## 4. Creating a resource

The [Library creation menu](../../platform/frontend/src/SDKs/LibrarySDK/ui/LibraryExplorer/View/create-button.tsx)
collects each app's `creates` entries and passes the current folder RID to the selected action.
The owning SDK opens a dialog through [DialogSDK](../../libraries/standard-ui/src/SDKs/DialogSDK).
The dialog owns form submission and pending state. Domain actions handle writes and relevant invalidations.

## 5. Where to look

- [Dataset Viewer](../../platform/frontend/src/apps/datasets/components) for a versioned resource with
  schema editing and transaction history.
- [Mediaset Viewer](../../platform/frontend/src/apps/mediasets/components) for query parameters,
  selection, item preview and batch uploads.
- [Lineage Explorer](../../platform/frontend/src/SDKs/LineageExplorerSDK) for an editable graph document
  backed by a saved resource.
- [Forge](../../platform/frontend/src/apps/forge) for build details, live job updates and schedules.
- [Typography](typography.md) and [standard-ui](../../libraries/standard-ui/README.md) for shared presentation.

An app registration can precede its working feature. In particular, Object Explorer and Constellation
have resource routes, while interactive object filtering and traversal remain incomplete.
