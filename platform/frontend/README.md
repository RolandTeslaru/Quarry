# Quarry frontend

The React application hosts Quarry's apps in one shell. See the [frontend guide](../../docs/design/frontend.md)
for routing, state and resource ownership.

## Development

For the first run, follow [local setup](../../README.md#run-locally). From the repository root,
`npm run dev` starts the NestJS server and Vite together. With the API and infrastructure already
running, `npm run dev:frontend` starts Vite alone. Open [localhost:5173](http://localhost:5173) or
the frontend URL from worktree setup.

The [Vite configuration](vite.config.ts) loads the root environment and uses `APP_URL` for the
frontend port. Development and preview share these proxies.

| Browser path | Target |
| --- | --- |
| `/api` | `QUARRY_SERVER_URL` |
| `/socket` | WebSocket connection to `QUARRY_SERVER_URL` |
| `/auth-api` | `GOTRUE_URL` with the prefix removed |

`/auth` is a frontend route. Signing in requires GoTrue and workspace access through the server.
The [playground](src/features/playground/README.md) is available at `/playground` without signing in.

## Source layout

- [main.tsx](src/main.tsx) starts auth, realtime and the router.
- [routes.config.ts](src/routes.config.ts) mounts [app routes](src/apps) under the [shell](src/routes).
  The router plugin generates the route tree.
- [AppKit](src/AppKit) composes pages. [Feature SDKs](src/SDKs) own state, actions, queries and dialogs.
- [standard-ui](../../libraries/standard-ui) supplies shared components, themes and SDK infrastructure.
- [Shared domain contracts](../../libraries/shared/domain) define the API used by both browser and server.

## Checks and production bundle

Run these commands from the repository root.

```sh
npm run typecheck --workspace=platform/frontend
npm run build --workspace=platform/frontend
npm run preview --workspace=platform/frontend
```

Serve `platform/frontend/dist` with an SPA fallback to `index.html`. Provide the API, WebSocket and
authentication routes above. Keep server secrets out of the browser bundle.
