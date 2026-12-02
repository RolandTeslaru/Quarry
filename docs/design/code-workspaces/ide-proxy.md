# The IDE proxy

The browser never talks to a session's pod directly. The **IDE proxy** (`applications/code-workspace/microservice/src/services/ide-session/ide-proxy.ts`, `IDEProxyModule`, which only the server imports) is a plain HTTP server inside the server process, on its own port, `CODE_WORKSPACE_IDE_PROXY_PORT` (4103), and forwards each session's traffic to the session's address: its environ's NodePort ([sessions.md](sessions.md), [kubes.md](../kubes.md)).

It has a port of its own, not the API's, for two reasons: Nest's WebSocket adapter destroys every upgrade that isn't for its own paths (`/socket`), so VS Code's WebSockets couldn't pass through the API's server; and a session served from another origin than Quarry's page can't reach into the page, nor the page into it. In production a reverse proxy would route a host to it.

## The URL

```
http://127.0.0.1:4103/s/<secret>/?tkn=<secret>
        IDE proxy     └── path ──┘ └─ VS Code's connection token ─┘
```

- `/s/<secret>/` — VS Code runs with `--server-base-path /s/<secret>`, so it serves everything (pages, assets, WebSockets) under that path. The IDE proxy forwards paths **unchanged**.
- `?tkn=<secret>` — VS Code's own check (`--connection-token`). The first request sets a cookie and redirects; after that the cookie carries it.

So the **secret is a capability**: whoever has the URL reaches that IDE, and it's handed out only by `POST /api/code-workspaces/:rid/session`, after Gatekeeper's `read` check. The IDE proxy itself checks no Quarry login — it can't: an iframe can't send a Bearer header.

## A request

```mermaid
flowchart TD
    R["Request on :4103"] --> P{"path matches<br/>^/s/([0-9a-f]{48})(/|$)?"}
    P -- no --> N["404"]
    P -- yes --> T["SessionManager.touchBySecret(secret)<br/>• Session.Secret.safeParse<br/>• bySecret lookup<br/>• running? (port set)<br/>• lastActivityAt = now"]
    T -- "unknown or stopped" --> E["404 'No such session, or it has stopped'"]
    T -- "port" --> U{"WebSocket upgrade?"}
    U -- no --> H["proxyRequest: http.request to 127.0.0.1:port,<br/>same method, path, headers,<br/>stream body both ways,<br/>upstream error → 502"]
    U -- yes --> W["proxyUpgrade: net.connect to 127.0.0.1:port,<br/>replay request line + raw headers + head,<br/>then pipe socket ⇄ upstream,<br/>each browser frame → touch (activity)"]
```

```mermaid
sequenceDiagram
    participant B as Browser (iframe)
    participant G as IDE proxy :4103
    participant M as IDESessionService
    participant V as VS Code (the session's pod, its NodePort)

    B->>G: GET /s/{secret}/?tkn={secret}
    G->>M: getAddress(secret), which also touches it
    M-->>G: { host, port }
    G->>V: GET /s/{secret}/?tkn=…
    V-->>G: 302 + Set-Cookie (token)
    G-->>B: 302
    B->>G: GET /s/{secret}/ (cookie) → workbench HTML, JS, CSS
    G->>V: (forwarded, unchanged)
    B->>G: Upgrade: websocket /s/{secret}/… (cookie)
    G->>M: getAddress (touch)
    G->>V: TCP connect, replay the upgrade request
    V-->>B: 101 Switching Protocols (through the pipe)
    loop editing
        B-->>V: frames (each one counts as activity)
        V-->>B: frames
    end
```

## Notes

- **No body parsing**: the IDE proxy is a plain `http.Server`, not the Nest app, so request bodies stream through untouched. Only `/s/<secret>/…` exists on it.
- **Finding a session from its path alone**: the secret is signed by the server (`IDESession.readSecret`), so the proxy reads whose session it is, finds its environ by key, and caches its address. Each request opens a fresh connection (`agent: false`), so a restarted pod is never reached through a stale one.
- **Host and Origin are forwarded as sent.** VS Code sees the browser's own origin (`127.0.0.1:4103`) — the iframe is cross-origin to Quarry's page (`127.0.0.1:5173`), which is why the page can't reach into the editor (see [extension.md](extension.md)).
- **An asleep session's URL answers 502** ("The session is asleep or restarting"), and its cached address is forgotten. The page's Reconnect re-runs the open (waking it) and reloads the iframe with the returned URL — the same URL, since a session's secret never changes.
- **Any server can proxy any session**: nothing about a session is in a process's memory but the cached address, which any server can look up again from Kubernetes.
