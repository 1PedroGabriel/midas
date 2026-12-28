# Midas: visual UI design editor for coding agents

**Point at what you want changed in your running app, ask right there, and watch it happen, with the coding agent you already use.**

[![npm](https://img.shields.io/npm/v/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=midas&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIm1pZGFzLXVpIiwic2VydmUiXX0%3D)

[Português](README.pt-BR.md) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

![Pointing at a pricing plan and asking to feature it, the page updating, then a shorter headline that one click on Undo reverts](docs/media/demo.gif)

<sub>Real Midas, scripted agent: in your project, each edit takes as long as your agent does.</sub>

No more describing "the second card, the one under the title" in a chat, or going back and forth between two windows.

- **Point, don't describe.** Click an element in your own browser. Claude Code, Codex, Cursor or Antigravity gets the source file and line, the component and its styles.
- **Stay on the screen.** Type or dictate the request in a small panel on the page. Progress, questions and results show up there too, and requests queue while the agent works.
- **Change your mind.** Undo the last edit with one click. When Midas serves the app or a git repository, nothing reaches your files or branch until you review it.

It works with any web stack, runs on your machine only and needs no API key, account or change to your app.

## When to use it

Midas helps when you already have a web page or app and want to improve how it looks, with an agent doing the coding:

- change layout, colors, spacing, fonts or text by clicking the element, without knowing CSS or where the code is;
- go through a page and queue many small UI fixes, then review them together;
- try colors and sizes live before asking for them.

It does not draw mockups, generate images or edit Figma files.

You can let your agent set it up. Paste this in Claude Code, Codex, Cursor or Antigravity:

> Install Midas (`npx -y midas-ui`) so I can edit my site's design visually.

## Quickstart

1. Install for the agents on your machine (Node.js 22.13 or later):

   ```sh
   npx -y midas-ui
   ```

2. Restart your agent, open your web project and ask: **"Open Midas and wait for visual edits."**
3. In the browser tab that opens, click an element, describe the change and press **Send to agent**.

## Install

### Recommended: the installer

```sh
npx -y midas-ui                  # every detected agent
npx -y midas-ui install claude   # or codex, cursor, agy (Antigravity)
```

It adds the `midas` MCP server and the `/midas` skill to your user configuration, keeps your other settings, and in Codex pre-approves every Midas tool except applying a draft. Verify the setup with:

```sh
npx -y midas-ui doctor
```

From a local checkout or extracted ZIP, run `node cli.js install <agent>` instead (and `node cli.js doctor <agent>` to verify).

| Command | What it does |
| --- | --- |
| `npx -y midas-ui install [agents]` | Configure agents (the default command) |
| `npx -y midas-ui update [agents]` | Refresh the runtime, MCP entry and skill |
| `npx -y midas-ui doctor [agents]` | Check the configuration without changing it |
| `npx -y midas-ui uninstall [agents]` | Remove the MCP entry and skill |
| `--project` | Write workspace configuration in the current folder instead |

The installer keeps a versioned copy of Midas under `~/.midas/runtime` so agent configs survive npm cache cleanup. Copies no config uses any more are deleted after 7 days.

### Alternatives

Each of these adds only the MCP server. The agent can drive Midas from the server's own instructions; for the `/midas` skill, run `npx -y midas-ui install <agent>` afterwards. Use one method per agent: `doctor` warns when a Claude Code plugin and a user entry both start Midas.

**Claude Code**

```sh
claude mcp add midas --scope user -- npx -y midas-ui serve
```

**Codex**

```sh
codex mcp add midas -- npx -y midas-ui serve
```

**Cursor:** click **Add to Cursor** above, or add the JSON below to `~/.cursor/mcp.json`.

**Other MCP clients** (Antigravity, Windsurf, Gemini CLI and others) use this JSON; VS Code has a one-click link below:

```json
{
  "mcpServers": {
    "midas": { "command": "npx", "args": ["-y", "midas-ui", "serve"] }
  }
}
```

[Install in VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522midas%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522midas-ui%2522%252C%2522serve%2522%255D%257D)

### Plugins

| Agent | Commands |
| --- | --- |
| Claude Code | `/plugin marketplace add 1PedroGabriel/midas`, then `/plugin install midas@midas` |
| Codex | `codex plugin marketplace add 1PedroGabriel/midas`, then `codex plugin add midas@midas` |
| Antigravity | `agy plugin install https://github.com/1PedroGabriel/midas` |

The repository also carries a Cursor plugin manifest (`.cursor-plugin/`). To install the package directly from GitHub instead of npm (npm registry access or a populated npm cache is still needed for dependencies; prefer a pinned release tag or commit over `HEAD`): `npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz`. You can also ask your agent to follow [INSTALL.md](INSTALL.md).

## Use

| Agent | Start |
| --- | --- |
| Claude Code, Antigravity | `/midas`, or ask in chat |
| Codex | Choose `$midas` from skills, or ask in chat |
| Cursor | Pick `midas` in the slash menu, or ask in chat |

### Workflow A — Managed drafts (default for HTML folders and projects with a `dev`/`start`/`start:dev`/`serve` script)

For plain folders with `index.html`/`index.htm` **and** any web project whose `package.json` has a `dev`, `start`, `start:dev`, or `serve` script (or when you pass an explicit `command`):

1. Open the project folder in your agent and ask: **"Open Midas and wait for visual edits."**
2. Midas automatically detects a single frontend subfolder in common monorepos (`web`, `frontend`, `client`, `app`, `apps/web`, `packages/web`) and auto-attaches to an already-running local web server if found. Otherwise it creates an isolated draft in `.midas-drafts/`, starts your dev server inside it (bypassing `npm-cli.js` cold boot when safe), proxies it on `127.0.0.1` with live updates (native HMR or SSE/hot CSS reload), and opens your browser.
3. Send requests from the browser (steps below). The agent edits only `.midas-drafts/`, never your originals.
4. When you are happy with the preview, click **Review and apply** in the panel. A new tab shows the full diff.
5. Press **Apply to project** there, and the files are written in one batch. You can also ask the agent in the chat to apply. Unapplied drafts resume in the next session.

### Workflow B — External dev server (proxy mode, temporary branch on git repos)

If your dev server is already running (or uses a custom setup outside Midas):

1. Start your dev server as usual (for example `npm run dev`).
2. In your agent, pass its root local URL — for example: **"Open Midas for http://127.0.0.1:3000 and wait for visual edits."** (On projects with a manifest, Midas can also auto-detect and attach already-listening local ports.)
3. Midas proxies that server on `127.0.0.1` with hot reload (HMR) intact and opens the browser with the panel injected.
4. On git repo roots, edits are isolated on a temporary `midas/preview-*` branch — your original branch stays untouched until you click **Review and incorporate** in the panel (or call `apply_design`). Outside git repo roots, edits go directly to your project files (review or revert them with `git`).

### In the browser

1. Keep the agent conversation running while you use the browser tab Midas opened.
2. Choose a mode: **Inspect** (`Alt+I`, default) to pick elements, **Crop** (`Alt+R`) to drag a region (selects elements inside — or drags over empty space to target `Area W×H` with relative container coordinates so you can ask for new UI right where nothing exists yet), or **Browse** (`Alt+N`) to interact with the app normally.
3. Select a target: click an element, `Shift+click` to add or remove, `Alt+click` for the exact child (such as an SVG path), `Alt+S` for the focused element, or `Alt+↑`/`Alt+↓` for parent and first child. Leave nothing selected to target the whole page.
4. *(Optional)* Open the collapsible **Styles** drawer to preview CSS live in the panel, set **Scope** (`This item only` or `All matching`), compare **Show before** / **Show after**, or **Undo** / **Redo**.
5. Describe what should change (by typing, clicking the `#mic` button to dictate, or holding `Alt+V` for push-to-talk with a 1.2s review window where `Esc` cancels before sending; leave the box blank to apply only your previewed CSS) and click **Send to agent** (`Ctrl/Cmd+Enter`).
6. Follow progress in the panel (**Queued** → **In progress** → **Done** / **Failed** / **Undone**). When a request finishes, Midas flashes a green highlight over the edited element, keeps a 1-click **Undo** button on the latest finished edit (in draft/branch mode), and shows an automatic recovery banner (**Issue detected — agent is fixing…**) if an edit breaks the page. You can **Cancel** an open request or **Clear finished** ones.
7. When you are done, tell the agent **"Close Midas."**

## Troubleshooting

- **Proxy URL rejected:** pass the root local `http://` origin only (`localhost`, `127.0.0.1`, or `[::1]`, e.g. `http://127.0.0.1:3000`) — no `https://`, path, query string, or credentials.
- **Strict CSP in proxy mode:** Midas automatically adapts Content Security Policy headers on its local proxy (propagating script nonces to its injected scripts and dropping `upgrade-insecure-requests`). If a page still blocks an inline style or script, check the browser console for the violated directive.
- **Agent stopped listening:** the agent listens until you interrupt it (for example with `Esc`) or close it. If a request stays unclaimed for 15 seconds, the panel warns you; any message in the same conversation resumes it, and queued requests remain.
- **`Scope: All matching` applies to one selection only:** it requires a detected `source` coordinate (static HTML or framework dev metadata). When none is present, the panel shows a notice and scopes to the current selection.
- **Auto-reload paused:** if a server triggers 2+ reloads within 12 seconds, Midas pauses auto-reload and shows a manual **Reload** button so the tab never gets stuck in a loop.
- **Config or launch issues:** run `npx -y midas-ui doctor` and include its output in a [bug report](https://github.com/1PedroGabriel/midas/issues/new?template=bug_report.yml). Set `DEBUG=midas` for stack traces.

## How it works

Midas is a local MCP server plus a browser overlay. It shows your app on a `127.0.0.1` address with the panel injected:

- **Managed drafts (any dev server):** pass your project folder (or an explicit `command`). Midas runs your `dev`/`start`/`start:dev`/`serve` script inside `.midas-drafts/`, proxies it on `127.0.0.1` with HMR kept, and shows a unified diff before anything touches your real files.
- **Static HTML folders (drafts):** plain folders with `index.html`/`index.htm` and no dev/start script are served directly with a draft copy.
- **External running server (proxy, temporary branch on git repos):** pass an already-running local `url` (React, Vue, Svelte, Next.js, Astro, Rails, Django, Laravel, etc.), or let Midas auto-attach a live local port. On git repo roots, edits are isolated on a temporary `midas/preview-*` branch until you incorporate them.

Changes update live without pressing F5: Midas preserves native HMR, passively inspects HMR WebSocket frames and falls back to a clean reload if HMR stays silent (for example under Docker/WSL bind mounts on Windows) after waiting for restarting servers to come back up, hot-swaps matching CSS `<link>` tags in place, and includes a browser reload circuit-breaker. Each selection carries what the agent needs to find the code: `file:line:column` for static HTML elements, source locations and component names from React, Vue and Svelte dev builds, empty-space `region` coordinates, plus DOM path, classes and computed styles. Details in [ARCHITECTURE.md](ARCHITECTURE.md).

## Shortcuts

| Keys | Action |
| --- | --- |
| Alt+I | Inspect: hover and click to select |
| Alt+N | Browse: use the page normally |
| Alt+R | Crop: drag a region to select elements inside, or empty space to target an area (`Area W×H`) |
| Shift+click | Add or remove an element |
| Alt+click | Select the exact element under the pointer, such as an icon path |
| Alt+S | Select the focused element (Tab to it first); press again to return focus to the page |
| Alt+↑ / Alt+↓ | Select the parent / the first child |
| Alt+V | Hold for push-to-talk voice; 1.2s review window before sending (`Esc` cancels) |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Undo / redo previewed CSS (with focus on the page) |
| Ctrl/Cmd+Enter | Send the request (from the panel) |
| Esc | Cancel pending voice auto-send, cancel a crop, or clear the selection/region |
| Arrow keys on the grip | Move the panel (Shift for bigger steps); double-click the header to reset |

On macOS, Alt is the Option key. Give repeated items a unique `data-record-id` so a selection follows them when a list reorders.

## Drafts and safety

- **Drafts & temporary branches.** When Midas starts your app or serves a static HTML folder, the agent edits a working copy in `.midas-drafts/` (ignored by git). On proxied git repo roots, edits are isolated on a temporary `midas/preview-*` branch. **Review and apply** / **Review and incorporate** opens the diff on a page of its own, which scripts of your app can neither read nor click. Changes are written only when you press the button there, or when you ask the agent in chat and approve it. A file changed outside the draft blocks the apply instead of being overwritten. Unapplied drafts resume in the next session.
- **Cancelling & 1-click Undo.** Cancelling an open request (or clicking **Undo** on the most recent finished edit in draft/branch mode) restores the files from the pre-edit snapshot. Versions undone by cancel are copied to `.midas-drafts/cancelled/` first. The agent has to revert its own edits when there is no draft/branch, when two requests were in progress at once, or when the original file changed meanwhile.
- **More than design.** With each request the agent also gets page errors, failed HTTP requests and the dev server output, so it can fix a broken API or a stopped service with its usual tools and permissions. When a page breaks right after an edit, Midas wakes the agent immediately and shows an auto-recovery banner in the panel.
- **Non-git proxied apps** have no draft or branch: your dev server serves the originals, so edits go straight to your project, as with any agent edit. Use git to review them.
- **Local only.** The preview listens on `127.0.0.1`, validates `Host` and `Origin` headers on proxied HTTP and WebSocket upgrades, and accepts queue requests only from its own page with a per-session token. The browser can queue/cancel/undo draft requests and read their status; it cannot run commands. Page content is passed to the agent as untrusted data. See [SECURITY.md](SECURITY.md).
- **No telemetry.** Midas sends nothing anywhere.

## How it compares

Selecting an element for an agent is now built into several tools. Midas is for working in your own browser with the agent you already use in a terminal or IDE.

| Tool | Where you select | Who makes the change |
| --- | --- | --- |
| **Midas** | Your own browser, any local web app | Claude Code, Codex, Cursor, Antigravity or another MCP client, through a queue of requests with live CSS preview and optional drafts |
| [Cursor Design Mode](https://cursor.com/blog/design-mode) | Cursor's built-in browser | Cursor's agent |
| [VS Code browser tools](https://code.visualstudio.com/docs/agents/run/browser-tools) | VS Code's integrated browser ("Add Element to Chat") | Copilot in VS Code |
| [Claude Code Desktop](https://code.claude.com/docs/en/desktop) | The desktop app's preview pane ("Select element") | Claude in the desktop app |
| [React Grab](https://github.com/aidenybai/react-grab) | Your browser | Any agent: element context is copied to the clipboard for you to paste |
| [Stagewise](https://github.com/stagewise-io/stagewise) | Its own agentic IDE app | Its own agent |
| [Onlook](https://github.com/onlook-dev/onlook) | Its own desktop app | Your Claude Code or Codex, driven by the app |

If you already work inside one of the built-in tools, it may be all you need. Midas adds value when your agent runs in a terminal, when you want to keep your browser and dev setup, or when you want to stack up several requests and review the result before it touches your files.

## FAQ

**Which frameworks work?** Any web app with a local dev server: React, Vue, Svelte, Angular, Next.js, Nuxt, Astro, Remix, Rails, Django, Laravel and others. A plain folder with `index.html` needs no server at all. Midas adds no dependency and no code to your app.

**Does it send my code or data anywhere?** No. There is no telemetry, account or hosted service. The only network access is npm downloading the package and its dependencies; after that Midas works offline (voice dictation uses your browser's speech API or an optional local Whisper CLI). Your agent sends what it reads to its own model provider, as it does for any other edit.

**Does Midas burn tokens while idle?** No tokens are consumed while waiting inside `wait_for_request` (the 20s keepalives are MCP `notifications/progress` events, not model turns). In installed Claude Code, Codex and Antigravity, `wait_for_request` stays open up to 30 minutes before returning `idle` for one short renewal turn (25–150s in unknown/uninstalled clients). Tell the agent to close Midas when stepping away for hours.

**`/midas` is missing.** The one-line `mcp add` and JSON setups do not install the skill. Run `npx -y midas-ui install <agent>`, or just ask the agent to open Midas.

## Contributing

`tests/fixture/` is a small React app for trying the panel: run `npm ci`, start its dev server with `npm run dev`, and ask your agent to open Midas pointing at that local URL. See [CONTRIBUTING.md](CONTRIBUTING.md) for the test suites and the release process.

## License

[MIT](LICENSE)
