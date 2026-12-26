# Architecture

Midas is a stdio MCP server plus a browser overlay. The agent's own conversation does the work: no extra model process, API key or hosted service.

```
agent ──stdio MCP──▶ src/server.js ──▶ preview host (one origin on 127.0.0.1)
                         │                 ├─ managed dev server   (any dev/start/command in a draft + proxy)
                         │                 ├─ static file server   (plain folder with index.html/.htm, with a draft)
                         │                 └─ reverse proxy        (external running dev server, draftless)
                         └── Queue ◀──POST /__midas / GET /__midas/events── overlay (src/overlay.js)
```

## Modules

| File | Role |
| --- | --- |
| `cli.js` | Package entry. `serve` imports `src/server.js` in place when the dependencies resolve (npx, global install, checkout). A bare copy, such as a plugin clone, and the installer commands use a runtime: `~/.midas/runtime/<hash>`, a copy of the runtime files with production dependencies installed from the lockfile, scripts disabled. |
| `src/setup.js` | Installer: merges the MCP entry and the skill into each agent's user (or `--project`) configuration, `doctor`, `update`, `uninstall`, and runtime cleanup. Refuses symlinks and foreign entries, writes atomically. |
| `src/server.js` | MCP server: instructions, tools, one session, one host and one queue. |
| `src/host.js` | Static server and reverse proxy. Validates `Host` and `Origin` on HTTP, SSE, and WebSocket upgrades, serves `/__midas/overlay.js` (GET/HEAD) and `/__midas/events` (authenticated SSE emitting `css`/`page` rev bumps), injects the overlay into full HTML documents, forwards WebSocket upgrades (HMR), suppresses fallback rev reloads when HMR is active, allows `/.well-known/` while hiding dotfiles, and debounces file-watch `rev` bumps. |
| `src/runner.js` | Stack-agnostic dev server launcher: detects package manager from lockfile (or runs an explicit `command`), spawns inside the draft directory on a loopback port with safe Windows handling, parses local URLs from ANSI-stripped output, aborts cleanly, and kills the full process tree on close. |
| `src/instrument.js` | Adds `data-midas-source="file:line:col"` to static HTML/HTM elements in the preview only, skipping comments and raw-text elements (`<title>`, `<xmp>`, `<noscript>`, `<script>`, `<style>`, `<textarea>`). |
| `src/queue.js` | Validates browser messages with Zod (including per-record key limits on `styles` and `variables`), tracks live agent listening state (`waiting`/`busy`/`idle`), and holds up to 100 jobs. |
| `src/review.js` | Review page for the draft on its own loopback port and unguessable path. Requires its exact `Host` and `Origin`, refuses framing, and arms the button only after the tab has been visible for a moment. |
| `src/early.js` | Classic script injected at the start of `<head>`. Records errors until the inspector loads. |
| `src/wait.js` | Longest wait each client allows. |
| `src/diagnostics.js` | Collects up to 50 distinct problems from the page, HTTP responses and the dev server, and delivers each one to the agent once. Drops URL query strings. |
| `src/draft.js` | Working copy under `.midas-drafts/` (ignoring build/cache dirs including `.astro` and `.angular`) with a PID-aware lockfile, persisted baselines, atomic writes, bounded unified `diff()`, reviewed, conflict-checked batch apply, and `snapshot()`/`restore()` for cancelled requests. Cached hashes serve only the panel's file count; review, apply and close read every file. |
| `src/gaze-math.js` | Pure zero-dep ESM (shared by Node and browser): 27-feature head-invariant iris/pose extractor, blink rejection, `OneEuroFilter` smoothing, and `GazeCalibrator` (weighted Ridge Regression with VOR head-movement samples, pose-diverse eviction, 5-fold CV error, and coverage metrics). |
| `src/gaze-models.js` | On-demand downloader and local cache for official MediaPipe Face Landmarker assets (`~/.midas/models/gaze/`), strict asset allowlist, and atomic global profile persistence (`profile.json`). |
| `src/vision.js` | Self-contained CSP-nonce Vision adaptation & live test studio (`/__midas/vision`) with auto model download, 2-phase free-head-movement training, and live gaze + voice arena. |
| `src/vision-cli.js` | Standalone CLI entry (`midas-ui vision`) that downloads models if missing and opens the Vision studio without needing an app server. |
| `src/transcribe.js` | Zero-dep local offline Whisper CLI bridge (`whisper-cli`, `whisper-cpp`, `whisper`, or `faster_whisper`) for `/__midas/transcribe` fallback. |
| `src/inspector/` | Overlay source, bundled into `src/overlay.js` by `npm run inspector`. |

## Installer and runtimes

Agent configs need a path that survives npx cache pruning, so `install` writes `node <runtime>/src/server.js` and copies the skill next to the config. Entries written by other tools also count as Midas: `npx -y midas-ui serve` (and `npm exec`), and `node <midas-ui>/cli.js serve`. `doctor` reports each form, warns when the npx form has no skill, and warns when a Claude Code `midas` plugin and a user entry both start the server. Anything else under the `midas` key is foreign and is never overwritten.

Every install records the config files it wrote in `~/.midas/installs.json`. After each install, update or uninstall, runtimes that no known config references are deleted, except the one running and any built in the last 7 days (an agent may still be running it). An unreadable registry or config blocks deletion for that run.

## MCP surface

The server sends `instructions` that describe the loop, so agents without the skill can drive it. Tools have titles and annotations (`readOnlyHint` for reads, `destructiveHint` only on `apply_design`, `openWorldHint: false`).

| Tool | Purpose |
| --- | --- |
| `open_design` | Accepts `{ project, url?, command?, browser?, vision? }` and returns `{ status, url, visionUrl?, draft, resumed?, next }`. `draft` is the folder to edit (absent in external proxy or standalone vision mode); `resumed` lists files changed by an earlier session; `next` tells the agent what to do. |
| `wait_for_request` | Blocks until a request arrives, for as long as the client allows (30 minutes in Claude Code and in installed Codex and Antigravity, 25 seconds in unknown clients); returns a claimed request, `idle` or `closed`. |
| `send_feedback`, `finish_request` | Progress note and final status shown in the panel. |
| `get_selection`, `get_pending_requests` | Current selection and request list, to resume after an interruption. |
| `get_diagnostics` | Problems collected so far, with dev server state and output. |
| `review_design`, `apply_design` | List draft changes with a revision and bounded unified `diff`, then write them in one batch. |
| `close_design` | Stop the preview; an unapplied draft stays on disk and resumes. |

Errors are returned as tool errors whose text names the next action, for example "Close current project first ... Call close_design, then open_design again."

## Modes

`open_design` chooses between three stack-agnostic modes:

1. **proxy** when an external `url` is passed (cannot be combined with `command`). Only loopback `http` URLs that answer are accepted. Edits go to the project directly because the running dev server serves the originals; there is no draft (use git to review or revert).
2. **managed** when `command` is passed or `package.json` has a `dev` or `start` script. Midas creates a draft in `.midas-drafts/`, launches the dev command inside it via `src/runner.js`, and proxies it with native HMR preserved (falling back to SSE/hot-CSS reloads when no HMR WebSocket is active).
3. **static** when the folder has `index.html` or `index.htm` and no `dev` or `start` script.

Otherwise the error asks the agent to pass `command` or start the project's dev server and retry with its URL.

## Element identity

In static mode, `instrumentHtml()` adds `data-midas-source="file:line:col"` to HTML elements in the preview only. In proxy mode, the overlay reads dev metadata directly from the running app: Svelte `__svelte_meta`, React 18 `_debugSource`, React 19 `_debugStack` (compiled coordinates, prefixed with `~`), and Vue `__file`. Repeated items are tracked by an app-provided `data-record-id` when present, otherwise by DOM path, which reordering can change.

## Request flow

The URL fragment carries a 256-bit token. The overlay moves it to tab session storage and strips it from the address bar. `POST /__midas` requires loopback host, exact origin, bearer token (compared with `timingSafeEqual`), JSON content type, a 128 KiB limit, and the Zod schema (returning JSON `{ error }` bodies on 400/429 rejections). Proxied HTTP requests and WebSocket upgrades validate `Host` (must match `127.0.0.1:<port>`) and `Origin` (foreign origins rejected on state-changing HTTP methods and all WebSocket upgrades). The browser can only queue and cancel requests and read their status; it cannot run commands.

The agent blocks in `wait_for_request`, so it keeps listening without a model call per round. The installer raises the tool timeout of Codex and Antigravity to an hour, and progress notifications every 20 seconds show the call is alive. It reports with `send_feedback` and `finish_request`. A queued request nobody claims for 15 seconds shows a hint in the panel. `send_feedback` is optional for quick edits. This is the portable pattern; MCP elicitation and tasks are not yet supported widely enough to replace it.

When a request is claimed, the server snapshots the edited draft files. If the user cancels it, the next `send_feedback` or `finish_request` for that request copies the undone files to `.midas-drafts/cancelled/`, restores the snapshot and returns an error listing what was restored and what the agent must revert itself. Nothing is restored without a draft or when another request was already active at claim time.

The overlay holds previewed CSS inline until the request finishes. Previews of several requests stack, and inline CSS the app wrote meanwhile is kept. Unsent CSS is saved in the tab's session storage and survives reloads.

Requests carry runtime context, so the agent can fix causes outside the selected element. The host records failed responses it proxies, the runner keeps the dev server's recent output and exit code, and the overlay reports uncaught errors, `console.error` and failed calls to other origins with its next message. `wait_for_request` and `finish_request` attach what is new as `context`.

## Boundaries

- Page errors thrown before the overlay loads are not collected; the dev server output and failed responses still are.

- One project per server process. Clients that pool MCP processes must keep one design conversation per process.
- Same-origin page scripts can read the session token. Use trusted apps only.
- A page CSP that only allows nonce scripts blocks the overlay in proxy mode.
- Static mode does not copy `node_modules` into the draft.
- Rectangles are clipped against scroll ancestors and refreshed every frame. Arbitrary clip paths, cross-origin frames, closed shadow roots and virtualized rows that leave the DOM are not guaranteed.
- CSS previews are inline and temporary; an app rerender may replace them.
