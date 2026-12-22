# Architecture

Midas is a stdio MCP server plus a browser overlay. The agent's own conversation does the work: no extra model process, API key or hosted service.

```
agent ──stdio MCP──▶ src/server.js ──▶ preview host (one origin on 127.0.0.1)
                         │                 ├─ managed dev server   (detected toolchain, e.g. Vite)
                         │                 ├─ static file server   (plain folder with index.html)
                         │                 └─ reverse proxy        (any running dev server)
                         └── Queue ◀──POST /__midas── overlay (src/overlay.js)
```

## Modules

| File | Role |
| --- | --- |
| `cli.js` | Package entry. Copies the runtime into `~/.midas/runtime/<hash>`, installs production dependencies from the lockfile with scripts disabled, then runs `serve` or the installer. |
| `src/setup.js` | Merges MCP entries and the skill into each agent's user (or `--project`) configuration. Refuses symlinks and foreign entries, writes atomically. |
| `src/server.js` | MCP tools. Picks the mode, owns one session, one host and one queue. |
| `src/host.js` | Static server and reverse proxy. Injects `/__midas/overlay.js` into HTML, forwards WebSocket upgrades (HMR), and bumps `X-Midas-Rev` on file changes in static mode. |
| `src/vite.js` | Managed mode for Vite apps: the plugin and dev server. Other stacks use the proxy, so no framework is required. |
| `src/instrument.js` | Adds `data-midas-source="file:line:col"` (and `data-midas-component` for JSX) to native JSX/TSX and static HTML elements. |
| `src/queue.js` | Validates browser messages with Zod and holds up to 100 jobs. |
| `src/draft.js` | Working copy under `.midas-drafts/` with reviewed, conflict-checked batch apply. |
| `src/inspector/` | Overlay source, bundled into `src/overlay.js` by `npm run inspector`. |

## Modes

`open_design` chooses in this order:

1. **proxy** when a `url` is passed. Only loopback `http` URLs are accepted. Edits go to the project directly because the dev server serves the originals; there is no draft.
2. **managed** (implemented for Vite today) when the project declares Vite (dependency or `vite.config.*`) and it resolves from the project. A copy hoisted by a monorepo root alone does not count.
3. **static** when the folder has `index.html` and its `package.json` has no `dev` or `start` script.

Otherwise the agent starts the project's dev server and retries with its URL.

## Element identity

Build-time attributes are the primary source, the same approach as Onlook (`data-oid`) and TanStack's source inspector (`data-tsd-source`). Without them (proxy mode), the overlay reads dev metadata: Svelte `__svelte_meta`, React 18 `_debugSource`, React 19 `_debugStack` (compiled coordinates, prefixed with `~`), and Vue `__file`. Repeated items are tracked by an app-provided `data-record-id` when present, otherwise by DOM path, which reordering can change.

## Request flow

The URL fragment carries a 256-bit token. The overlay moves it to tab session storage and strips it from the address bar. `POST /__midas` requires loopback host, exact origin, bearer token, JSON content type, a 128 KiB limit and the Zod schema. The browser can only queue requests and read their status; it cannot run commands.

The agent long-polls `wait_for_request` in calls of up to 25 seconds, below common client tool timeouts. It reports with `send_feedback` and `finish_request`. A queued request nobody claims for 15 seconds shows a hint in the panel. This is the portable pattern; MCP elicitation and tasks are not yet supported widely enough to replace it.

## Boundaries

- One project per server process. Clients that pool MCP processes must keep one design conversation per process.
- Same-origin page scripts can read the session token. Use trusted apps only.
- A page CSP that only allows nonce scripts blocks the overlay in proxy mode.
- Static mode does not copy `node_modules` into the draft.
- Rectangles are clipped against scroll ancestors and refreshed every frame. Arbitrary clip paths, cross-origin frames, closed shadow roots and virtualized rows that leave the DOM are not guaranteed.
- CSS previews are inline and temporary; an app rerender may replace them.
