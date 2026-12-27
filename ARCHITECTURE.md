# Architecture

Midas is a stdio MCP server plus a browser overlay. The agent's own conversation does the work: no extra model process, API key or hosted service.

```
agent ──stdio MCP──▶ src/server.js ──▶ preview host (one origin on 127.0.0.1)
                         │                 ├─ managed dev server   (any dev/start/command in a draft + proxy)
                         │                 ├─ static file server   (plain folder with index.html/.htm, with a draft)
                         │                 └─ reverse proxy        (external running dev server; midas/preview-* branch on git roots)
                         └── Queue ◀──POST /__midas / GET /__midas/events── overlay (src/overlay.js)
```

## Modules

| File | Role |
| --- | --- |
| `cli.js` | Package entry. `serve` imports `src/server.js` in place when the dependencies resolve (npx, global install, checkout). A bare copy, such as a plugin clone, and the installer commands use a runtime: `~/.midas/runtime/<hash>`, a copy of the runtime files with production dependencies installed from the lockfile, scripts disabled. |
| `src/setup.js` | Installer: merges the MCP entry and the skill into each agent's user (or `--project`) configuration, `doctor`, `update`, `uninstall`, and runtime cleanup. Refuses symlinks and foreign entries, writes atomically. |
| `src/server.js` | MCP server: instructions, tools, single-frontend monorepo auto-detect, live port auto-attach, `undoStack`, `recovering` state, one session, one host and one queue. |
| `src/host.js` | Static server and reverse proxy. Validates `Host` and `Origin` on HTTP, SSE, and WebSocket upgrades, serves pre-gzipped `/__midas/overlay.js` and scripts (`ETag`/`304`), `/__midas/events` (authenticated SSE emitting `css`/`page` rev bumps), adapts CSP headers (propagating script nonces) and cookies, injects the overlay into full HTML documents, passively sniffs RFC 6455 HMR WebSocket frames (`createHmrSniffer`), falls back cleanly via `ensureFresh` when HMR is silent, waits for restarting upstreams (`waitForUpstream`), ignores dot-directories/temp files in `fs.watch`, and debounces file-watch `rev` bumps. |
| `src/runner.js` | Stack-agnostic dev server launcher: detects PM and `dev`/`start`/`start:dev`/`serve` scripts (or runs an explicit `command`), bypasses `npm-cli.js` cold boot when safe, probes already-running local ports in parallel (`probeLocalWebServer`), polls readiness at 40ms, parses local URLs from ANSI-stripped output, aborts cleanly, and kills the full process tree on close. |
| `src/instrument.js` | Adds `data-midas-source="file:line:col"` to static HTML/HTM elements in the preview only, skipping comments and raw-text elements (`<title>`, `<xmp>`, `<noscript>`, `<script>`, `<style>`, `<textarea>`). |
| `src/queue.js` | Validates browser messages with Zod (including optional `selection.region`, `undo` action, and per-record key limits on `styles` and `variables`), tracks live agent listening state (`waiting`/`busy`/`idle`), `undoId`, and `recovering`, and holds up to 100 jobs. |
| `src/review.js` | Review page for the draft or temporary branch on its own loopback port and unguessable path. Requires its exact `Host` and `Origin`, refuses framing, and arms the button only after the tab has been visible for a moment. |
| `src/early.js` | Classic script injected at the start of `<head>`. Records errors until the inspector loads. |
| `src/wait.js` | Longest wait each client allows. |
| `src/diagnostics.js` | Collects up to 50 distinct problems from the page, HTTP responses and the dev server, and delivers each one to the agent once. Drops URL query strings. |
| `src/draft.js` | Working copy under `.midas-drafts/` (ignoring build/cache dirs including `.astro` and `.angular`) with parallel async copy (`createDraftAsync`), background trash cleanup, a PID-aware lockfile, persisted baselines, atomic writes, bounded unified `diff()`, reviewed conflict-checked batch apply, and `snapshot()`/`restore()` for cancelled/undone requests. |
| `src/branch.js` | Temporary git branch isolation (`midas/preview-*`) for proxy mode on git repo roots: keeps the original branch untouched until incorporation or apply, and preserves unapplied edits on close while restoring the original branch. |
| `src/gaze-math.js` | Pure zero-dep ESM (shared by Node and browser): 20-feature v6 extractor (corner-anchored vertical reference, quadratic-only pupil terms, neural `eyeLook*` blendshapes, post-anti-glare eye-patch centroid, `width²` eye weighting, row/col matrix auto-detect, blink rejection), normalized `OneEuroFilter` smoothing, and **2-stage decoupled `GazeCalibrator`** (Stage 1: VOR head-cancellation matrix `dp ≈ C·dh` strictly from fixation head-movement samples; Stage 2: 14-dim **strictly pupil-only** Huber-IRLS Ridge Regression with **Prior-Regularized Ridge transfer learning** `W_glasses = W_clean + ΔW`, dual `bare`/`glasses` profiles, and distracted-click rejection). |
| `src/gaze-preprocess.js` | Automatic eyeglasses anti-glare preprocessing, eye-ROI contrast normalization, and glare-masked eye-patch pupil centroid / gradient extraction prior to and alongside landmark detection. |
| `src/gaze-models.js` | On-demand downloader and local cache for official MediaPipe Face Landmarker assets (`~/.midas/models/gaze/`), strict asset allowlist, and atomic global profile persistence (`profile.json`). |
| `src/vision.js` | Self-contained CSP-nonce Vision adaptation & live test studio (`/__midas/vision`) with auto model download, ~15s continuous free-head-movement training, optional **Pro paired bare → glasses (~25s)** transfer-learning flow, and live gaze + voice arena. |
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

1. **proxy** when an external `url` is passed (cannot be combined with `command`) or a live local server is auto-detected on a project with manifests. Only loopback `http` URLs that answer are accepted. On git repo roots, `src/branch.js` isolates edits on a temporary `midas/preview-*` branch until incorporated; outside git repo roots, edits go to the project directly.
2. **managed** when `command` is passed or `package.json` has a `dev`, `start`, `start:dev`, or `serve` script (including a single frontend subfolder auto-detected in common monorepo layouts). Midas creates a draft in `.midas-drafts/`, launches the dev command inside it via `src/runner.js`, and proxies it with native HMR preserved (falling back cleanly via `ensureFresh` when HMR stays silent or no HMR WebSocket is active).
3. **static** when the folder has `index.html` or `index.htm` and no dev/start script.

Otherwise the error asks the agent to pass `command` or start the project's dev server and retry with its URL.

## Element identity

In static mode, `instrumentHtml()` adds `data-midas-source="file:line:col"` to HTML elements in the preview only. In proxy mode, the overlay reads dev metadata directly from the running app: Svelte `__svelte_meta`, React 18 `_debugSource`, React 19 `_debugStack` (compiled coordinates, prefixed with `~`), and Vue `__file`. Repeated items are tracked by an app-provided `data-record-id` when present, otherwise by DOM path, which reordering can change.

## Request flow

The URL fragment carries a 256-bit token. The overlay moves it to tab session storage and strips it from the address bar. `POST /__midas` requires loopback host, exact origin, bearer token (compared with `timingSafeEqual`), JSON content type, a 128 KiB limit, and the Zod schema (returning JSON `{ error }` bodies on 400/429 rejections). Proxied HTTP requests and WebSocket upgrades validate `Host` (must match `127.0.0.1:<port>`) and `Origin` (foreign origins rejected on state-changing HTTP methods and all WebSocket upgrades). The browser can only queue and cancel requests and read their status; it cannot run commands.

The agent blocks in `wait_for_request`, so it keeps listening without a model call per round. The installer raises the tool timeout of Codex and Antigravity to an hour, and progress notifications every 20 seconds show the call is alive. It reports with `send_feedback` and `finish_request`. A queued request nobody claims for 15 seconds shows a hint in the panel. `send_feedback` is optional for quick edits. This is the portable pattern; MCP elicitation and tasks are not yet supported widely enough to replace it.

When a request is claimed, the server snapshots the edited draft files. If the user cancels it (or clicks **Undo** on the most recent finished edit via `undoStack`), the draft is restored from that snapshot (cancelled versions are backed up in `.midas-drafts/cancelled/` first). Nothing is restored without a draft/branch or when another request was already active at claim time.

The overlay holds previewed CSS inline until the request finishes, flashes a green highlight over the edited element when done, keeps a reload circuit-breaker (`midas:reloads` pauses auto-reload after 3+ reloads in 6s), and supports empty-space region selection (`selection.region`) in Crop mode. Unsent CSS is saved in the tab's session storage and survives reloads.

Requests carry runtime context, so the agent can fix causes outside the selected element. The host records failed responses it proxies, the runner keeps the dev server's recent output and exit code, and the overlay reports uncaught errors, `console.error` and failed calls to other origins with its next message. `wait_for_request` and `finish_request` attach what is new as `context`, and when a page breaks right after an edit the panel displays an auto-recovery banner (`recovering`).

## Boundaries

- Page errors thrown before the overlay loads are not collected; the dev server output and failed responses still are.

- One project per server process. Clients that pool MCP processes must keep one design conversation per process.
- Same-origin page scripts can read the session token. Use trusted apps only.
- Vision downloads official MediaPipe Face Landmarker model files into `~/.midas/models/gaze/` only when enabled; camera and microphone processing remain 100% local.
- Static mode does not copy `node_modules` into the draft.
- Rectangles are clipped against scroll ancestors and refreshed every frame. Arbitrary clip paths, cross-origin frames, closed shadow roots and virtualized rows that leave the DOM are not guaranteed.
- CSS previews are inline and temporary; an app rerender may replace them.
