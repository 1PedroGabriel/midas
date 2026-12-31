# Changelog

All notable changes to Midas are listed here. Versions follow [semantic versioning](https://semver.org/).

## 0.5.0

### Added

- **Opt-in anonymous telemetry (`src/telemetry.js`, `cli.js`, `TELEMETRY.md`):** strictly off by default; shows a discrete, non-blocking first-open consent prompt in the browser panel (EN/PT-BR), sends only `{ event, version }` (`session_started` and `request_sent`), honors `DO_NOT_TRACK=1` and `MIDAS_TELEMETRY=0`, adds `npx -y midas-ui telemetry [status|on|off]`, and includes the open-source zero-IP Cloudflare Worker + D1 collector in `docs/telemetry-worker/`.
- **Close Midas button in the browser panel (`src/inspector/panel.html`, `src/queue.js`, `src/server.js`):** end design mode directly from the browser header and wake `wait_for_request` with `{ status: "closed" }` without returning to chat.

### Changed

- **Deterministic per-project preview port (`src/host.js`, `src/server.js`):** binds `127.0.0.1` to a stable port per project (`45000–49999` with ephemeral fallback) so `localStorage`, cookies, and API CORS origins persist across sessions.
- **Route & query URLs in `open_design` (`src/local.js`, `src/server.js`):** `url` now accepts local paths and query strings (e.g. `http://localhost:3000/dashboard?tab=1`) and opens directly at that route while proxying the root origin.

## 0.4.5

### Changed

- **Standalone skill setup (`skills/midas/SKILL.md`):** standardized English discovery metadata, added an automatic MCP server setup fallback (`npx -y midas-ui install <client>` + `doctor`) for standalone skill distributions, removed internal fixture note, and tightened local safety/consent wording.

### Fixed

- **MCP security & capability accuracy (`cli.js`, `src/server.js`):** replaced runtime string concatenation in the Windows `npm.cmd` fallback with a static command literal, removed the contradictory `destructiveHint: false` default from `open_design`, and clarified `get_diagnostics` description so it is not misclassified as an external network/page-fetch tool (raising MCP Trust Checker score to **94/100 · Grade A**).
- **Windows/macOS doctor runtime path (`cli.js`, `src/static.js`):** aligned `realpathSync` with Node ESM resolution for Windows 8.3 short paths and macOS symlinks.

## 0.4.3

### Changed

- **Server, proxy, HMR & git performance:** eliminated O(N²) buffering/rescanning in `injectStream` (`src/inject.js`) and `createHmrSniffer` (`src/hmr.js`), added a lightweight `status()` endpoint for the 2s review-page busy poll (avoiding redundant full-tree SHA-256 scans and discarded 1 MiB diffs), generated pure add/delete diffs in-process without spawning `git`, made `branch.diff()` lazy, switched `branch.apply()` to fast-forward `git update-ref` without double working-tree checkouts, seeded `statCache` on draft creation, made Whisper detection/transcription fully async (`src/transcribe.js`), added `ETag`/`304` to `src/static.js`, and deduplicated watcher/runner/setup work.
- **Browser inspector fluidity:** filtered `MutationObserver` in `src/inspector/picker.js` to modal/popover mutations with cleanup on close, split `paint()` into batched read/write passes with per-frame ancestor clip caching, rAF-throttled panel drag (disabling `backdrop-filter` while moving) and Crop box drawing, pruned Crop traversal top-down with a 40-item cutoff, fast-pathed `toHex("none")`, skipped hidden `#tweaks` updates, reduced background-tab polling to 5s, and stopped forced layouts on no-op poll renders.
- **MCP token & diagnostic efficiency:** cut `skills/midas/SKILL.md` in half and trimmed duplicated `instructions`/tool descriptions in `src/server.js`, pruned default CSS/duplicate `width`/`height`/`--tw-*`/zero-offset `scroll` from selection payloads (fixing sibling deduplication), preserved `:line:col` on query-string URLs in `src/diagnostics.js`, deduplicated unchanged `devServer.output`, filtered favicon/manifest/robots 404 noise, restricted `watchBreakage` wakeups to severe errors, capped `get_pending_requests` history, and added `MIDAS_WAIT_SECONDS` override.

## 0.4.2

### Added

- MCP Registry metadata in `server.json`: `websiteUrl` and `icons` (512×512 gold cursor emblem) plus the compact MCPRush badge in the READMEs.

### Fixed

- Upgraded `vite` dev dependency from `7.3.6` to `7.3.8`, clearing all 6 Dependabot advisories (`0 vulnerabilities` in `npm audit` and `runtime-lock.json`).
- Stabilized a trailing post-Undo reload race in `tests/browser.js` on macOS.

## 0.4.1

### Added

- **Class-based `Scope: All matching` (`shared`)** (`src/inspector/main.js`): when elements do not share a single dev source coordinate (such as static HTML, server-rendered templates, or separate JSX lines sharing a CSS class), **All matching** now automatically falls back to matching elements with the same tag and class list for live CSS preview and scoping.
- Repository authorship metadata across `package.json`, `LICENSE`, plugin manifests, and `.github/CODEOWNERS`.

### Changed

- **Midas Gold & Obsidian identity** (`src/inspector/panel.css`, `src/inspector/panel.html`, `src/review-page.js`): unified the browser overlay and diff review page with the gold-and-obsidian palette and cursor emblem from `.claude-plugin/icon.png`, including a golden post-edit `.flash`.
- Simplified [README.md](README.md) and [README.pt-BR.md](README.pt-BR.md) around purpose, quickstart, and concrete examples, backed by three distinct animated GIF demos (`demo.gif`, `styles-demo.gif`, `crop-demo.gif`) recorded on a full SaaS dashboard (`scripts/demo-app/`).

## 0.4.0

### Added

- The skill also starts when you ask for help with design, and package listings say what Midas is: a visual UI design editor.
- Voice dictation (`#mic`) and push-to-talk (`Alt+V`) with a **1.2s review window** (`Esc` cancels before sending) and optional local offline Whisper CLI fallback (`src/transcribe.js` / `/__midas/transcribe`).
- **1-click Undo** per finished edit (`undoStack` + `undo` action on `/__midas`), green post-edit element flash (`.flash`), visible auto-recovery banner (`#recovering`) when a page breaks right after an edit, and **empty-space region selection** (`selection.region`) in Crop mode (`Alt+R`).

### Changed

- Zero-friction, parallelized `/midas` startup (`src/server.js`, `src/draft.js`, `src/runner.js`, `skills/midas/SKILL.md`): `open_design` runs first, auto-attaches already-running local web servers (`probeLocalWebServer`), auto-detects single frontend subfolders in common monorepos (`web`, `frontend`, `client`, `app`, `apps/web`, `packages/web`), supports `start:dev`/`serve` scripts, bypasses `npm-cli.js` cold boot when safe, runs `createHost`/`createReview` in parallel, skips per-file `realpathNative` unless case-colliding, moves stale drafts to background async trash, and launches parallel fast-model micro-subagents when services are stopped.
- Cleaner minimalist inspector UI with progressive disclosure (`Styles` collapsed by default, `340px`/`420px` panel widths, borderless activity feed, hover-reveal grip, and subtle composer mic control).

### Fixed

- The dev server no longer stays running, holding its port and the draft folder, when the agent or Midas is killed.
- The reload guard no longer blocks what the user asked for: sending, cancelling and **Undo** reset it, and a request that finishes while reloads are paused shows its result. Two quick requests and an Undo used to leave the old page on screen.
- Eliminated phantom random reloads: `shouldIgnoreWatch` now ignores runtime/cache/generated/temp files and `bootstrap/cache` at any depth plus empty watch filenames, `flushWatch` verifies file `mtimeMs` and SHA-256 content changes before emitting reloads, and the browser reload circuit-breaker (`#reloadGuard`) pauses after 2+ reloads in 12s.
- Passive RFC 6455 HMR WebSocket frame sniffing (`createHmrSniffer`), `ensureFresh` fallback reload when HMR stays silent, `waitForUpstream` readiness wait before reloading restarting servers, and always-sent `X-Midas-Rev` baseline.
- Windows `EBUSY` race in `killTree()` by waiting for the child process exit after `taskkill`.

## 0.3.0

### Added

- Temporary git branch isolation (`midas/preview-*`) in proxy mode for git repo roots: original branches stay untouched until the user incorporates changes from the panel (**Review and incorporate**) or via `apply_design`. Unapplied edits stay saved on the temporary branch on close while restoring the original branch untouched.
- **Discard changes** button on the review page (with backups saved in `.midas-drafts/cancelled/`) and `discardedByUser` reporting.
- Requests carry runtime context: page and console errors, failed HTTP requests, and dev server state and output. `get_diagnostics` returns it at any time.
- **Review and apply** in the panel opens the diff in a new tab, where the user applies the draft without going back to the chat.
- The agent keeps listening for up to 30 minutes per call in Claude Code, Codex and Antigravity instead of 25 seconds, so it no longer gives up between requests.
- `open_design` returns the real project folder and the secret files the draft does not have.

### Changed

- Fast-path `/midas` startup instructions: reach `open_design` immediately without upfront codebase audits or long blind polling loops.
- Parallel single-pass async draft creation/resume (`createDraftAsync`), single-process git status/diff in temporary branch mode, pre-gzipped minified `overlay.js` with `ETag`/`304`, adaptive `requestAnimationFrame` in the inspector, and AABB/geometry fast paths across picker and preview.
- The skill no longer limits the agent to visual edits. It can fix backend, service and configuration problems with its usual tools.
- Results and questions go to the panel, so the user does not have to switch to the chat.
- `apply_design` also removes files deleted in the draft, and queued requests no longer block it.
- A wait returns early when the page breaks right after an edit, and hands back a request whose result was lost.
- Unfinished requests come back when the project is opened again.
- An answer without edits no longer reloads the page.

### Fixed

- Auto-reload now works reliably in external proxy mode (watches project files while ignoring runtime/cache folders, bumps rev on `finish_request`, forces reload on server-rendered template edits even under partial HMR, and falls back to full reload when an edited CSS file does not match any same-origin `<link>`).
- Proxy cookie rewriting converts `SameSite=None` to `SameSite=Lax` when `Secure` is stripped over local HTTP, and decompresses gzip/br/deflate HTML asynchronously.
- Cancelling a request undoes its edits even if the agent never reports back, so they cannot be applied.
- Letter case differences, interrupted sessions and files that git stopped listing are no longer taken for deletions. A failed apply restores every file.
- Generated files that git ignores no longer block apply. Case-only renames and swaps between a file and a folder can be applied.
- `close_design` no longer locks the project when a terminal is open in the draft.
- The dev server shown is the one that serves the page, not an API or a proxy target.
- A bad request or an unreadable file no longer stops Midas. Responses cut by the dev server end instead of hanging.
- Forms work under `Referrer-Policy: no-referrer`, event streams open at once, redirects between `localhost` and `127.0.0.1` stay in Midas, and pages in other encodings keep their accents.
- Live reload keeps working in apps with their own WebSocket, and logs, databases or data files written by the app no longer reload the page.
- Pages that stream show their first part at once.
- Each version undone by a cancel is kept, not only the last one.
- Panel keys and clicks no longer reach the app. Several tabs or iframes no longer block its requests.
- Text being typed, Browse mode and unsent CSS survive a reload.
- `update` keeps comments, longer timeouts and your own keys in the Midas entry, honors `CLAUDE_CONFIG_DIR`, and can be repeated after a failure.

To go back to 0.2.0, run `npx -y midas-ui uninstall` with this version first.

## 0.2.0

### Added

- Managed drafts for any dev server: Midas runs the `dev`/`start` script, or a `command` you pass, inside the draft.
- `review_design` returns a unified diff, and the panel has a button that copies the apply prompt.
- Live updates without HMR: CSS edits are swapped in place and other edits reload the page.
- Previewed CSS stays on the page until its request finishes, and unsent CSS survives a page reload.
- Cancelling a request the agent already started restores the draft. The undone versions are copied to `.midas-drafts/cancelled/`.

### Changed

- `send_feedback` is optional for quick single-file edits, so a request takes fewer agent calls.

### Fixed

- The panel no longer reports an idle agent while it is working.

## 0.1.0

First public release.

### Browser panel

- Select elements in your running app: hover and click, Shift+click to add, Alt+click for the exact element, crop a region, or select the focused element from the keyboard (Alt+S). Alt+↑ and Alt+↓ walk to the parent and first child.
- Preview CSS live (colors, typography, spacing, appearance and layout) for one item or all matching items, with grouped undo and redo and a before and after toggle. Previewed changes travel with the request as chips.
- Send requests for the selection or the whole page. They queue while the agent works, show progress notes and a final status with time, and can be cancelled. Finished requests can be cleared.
- A status dot shows the connection, a hint appears when the agent is not listening, and the panel shows how many files are changed in the draft.
- English and Portuguese (from the browser language), light and dark themes, and a panel you can move, widen and collapse.

### Agents

- MCP server with instructions, tool titles and annotations, and errors that name the next step. Works with Claude Code, Codex, Cursor and Antigravity, and any client that runs stdio MCP servers.
- `/midas` skill with the wait loop, where to edit and how to apply.
- Each selection carries `file:line:column` for static HTML, source locations and component names from React, Vue and Svelte dev builds, the DOM path, classes and computed styles.

### Projects

- Serves plain HTML folders directly, with a draft copy under `.midas-drafts/` that the agent applies in one reviewed, conflict-checked batch. Drafts resume across sessions.
- Runs as a local proxy in front of any dev server, with hot reload kept and edits going to the project directly.

### Install

- `npx -y midas-ui` configures every detected agent; `install`, `update`, `doctor` and `uninstall` take agent names and `--project`.
- `serve` runs in place when its dependencies resolve, so `npx -y midas-ui serve` entries start quickly.
- Entries written by `claude mcp add`, `codex mcp add`, Cursor install links or generic JSON are recognized. `doctor` explains each finding with the command that fixes it and warns about duplicate Claude Code plugin and user entries.
- Installer runtimes no config uses are deleted after 7 days.
- Plugin manifests for Claude Code, Codex, Cursor and Antigravity, and MCP Registry metadata (`io.github.1PedroGabriel/midas`).
