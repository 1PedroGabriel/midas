# <img src=".claude-plugin/icon.png" width="30" height="30" alt="" align="absmiddle" /> Midas: visual UI design editor for coding agents

**The Midas touch for your running web app: click any element, say what to change, and watch your coding agent turn it into gold.**

[![npm version](https://img.shields.io/npm/v/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![npm downloads](https://img.shields.io/npm/dt/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![Midas: visual UI design editor MCP on mcprush](https://mcprush.com/badge/midas-visual-ui-design-editor-mcp/score.svg)](https://mcprush.com/to/midas-visual-ui-design-editor-mcp?ref=badge)
[![M8ven Score](https://m8ven.ai/badge/mcp/1pedrogabriel/midas)](https://m8ven.ai/mcp/1pedrogabriel/midas?s=readme)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=midas&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIm1pZGFzLXVpIiwic2VydmUiXX0%3D)

[Português](README.pt-BR.md) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

![Dragging the gold Midas panel across a SaaS dashboard, turning a single alert into a critical red banner, restyling all 4 KPI cards of the same class at once, and reverting with 1-click Undo](docs/media/demo.gif)

<sub>Real Midas, scripted agent: in your project, each edit takes as long as your agent does.</sub>

## Why Midas?

When you polish a web UI with a coding agent, half the friction is explaining *which* element you mean ("the second card, the one under the subtitle") and alt-tabbing between your browser and terminal.

Midas puts a small overlay panel directly inside your own browser tab:

- **Point, don't describe.** Click any element and your agent (Claude Code, Codex, Cursor, Antigravity or any MCP client) gets the exact source file, line, component and styles.
- **Stay on the page.** Type, dictate or tweak CSS live right there. Queue multiple edits while the agent works through them.
- **Review before it lands.** Changes stay in an isolated draft or temporary git branch until you approve the diff, with 1-click **Undo** on the last edit.

Midas is built for improving real, running web pages and apps on any stack — it does not draw mockups, generate images or edit Figma files.

## Quickstart

**1. Install once** (Node.js 22.13+):

```sh
npx -y midas-ui
```

Or ask your agent to install it for you:

> Install Midas (`npx -y midas-ui`) so I can edit my site's design visually.

**2. Open Midas from your agent**

Restart your agent, open your web project and run `/midas` (or `$midas` in Codex), or simply ask:

> **Open Midas and wait for visual edits.**

Already running a dev server? Pass its local URL instead:

> **Open Midas for http://127.0.0.1:3000 and wait for visual edits.**

**3. Point and edit**

In the browser tab Midas opens, click an element, describe what should change and press **Send** (`Ctrl/Cmd+Enter`). When finished, click **Review and apply** to inspect the diff and save, then tell the agent **"Close Midas."**

<details>
<summary>Other install methods, CLI commands and plugins</summary>

### Installer CLI

```sh
npx -y midas-ui                  # configure every detected agent
npx -y midas-ui install claude   # or codex, cursor, agy (Antigravity)
npx -y midas-ui doctor           # verify the setup without changing files
npx -y midas-ui update           # refresh runtime, MCP entry and skill
npx -y midas-ui uninstall        # remove MCP entry and skill
npx -y midas-ui --project        # write config in the current folder instead
```

From a local clone or extracted ZIP, run `node cli.js install <agent>` and `node cli.js doctor <agent>`. The installer keeps a versioned copy under `~/.midas/runtime` so configs survive npm cache cleanups (unused copies are pruned after 7 days).

### Manual MCP setup (without the `/midas` skill)

Each option below registers only the MCP server (the agent still knows how to drive Midas from server instructions; run `npx -y midas-ui install <agent>` afterwards if you also want `/midas`). Use one method per agent.

- **Claude Code:** `claude mcp add midas --scope user -- npx -y midas-ui serve`
- **Codex:** `codex mcp add midas -- npx -y midas-ui serve`
- **Cursor:** click **Add to Cursor** above or add the JSON below to `~/.cursor/mcp.json`
- **VS Code:** [Install in VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522midas%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522midas-ui%2522%252C%2522serve%2522%255D%257D)
- **Other MCP clients** (Antigravity, Windsurf, Gemini CLI, etc.):

```json
{
  "mcpServers": {
    "midas": { "command": "npx", "args": ["-y", "midas-ui", "serve"] }
  }
}
```

### Plugins & GitHub install

| Agent | Commands |
| --- | --- |
| Claude Code | `/plugin marketplace add 1PedroGabriel/midas`, then `/plugin install midas@midas` |
| Codex | `codex plugin marketplace add 1PedroGabriel/midas`, then `codex plugin add midas@midas` |
| Antigravity | `agy plugin install https://github.com/1PedroGabriel/midas` |

The repo also ships a Cursor plugin manifest (`.cursor-plugin/`). To install from GitHub instead of npm (prefer a pinned release tag over `HEAD`): `npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz`. Agents can also follow [INSTALL.md](INSTALL.md).

</details>

## Examples: what you can do with it

### 1. Drag the panel anywhere — edit one item or every matching item at once
Midas floats directly over your entire running app — grab its header to move it anywhere, click a single element in **Inspect** mode (`Alt+I`), or `Shift+click` multiple items:
- **Single element:** *"Make this a critical red banner with an Acknowledge button."*
- **All items sharing a class or component:** *"Add a gold top border to all KPI cards."*

### 2. Edit CSS live without waiting for the agent (1 item or all matching)
Open the **Styles** drawer to test colors, typography, spacing or borders directly in the browser — instant feedback, **0 agent latency**. Switch **Scope** between **This item only** and **All matching** (matches sibling component instances or elements sharing the same CSS class), toggle **Show before / Show after**, and press **Send** (even with an empty prompt) only when you're happy with the look.

![Editing a KPI card live in the Midas Styles drawer without waiting for an agent, switching Scope from This item only to All matching to update all 4 cards at once, and toggling Show before/after](docs/media/styles-demo.gif)

### 3. Add something where nothing exists yet (Crop mode)
Switch to **Crop** mode (`Alt+R`) and drag a box over empty space (Midas captures the `Area W×H` relative to its container):
- *"Add a live Peak RPS callout badge in this empty area."*
- *"Put a search bar and filter pill here matching the navbar style."*

![Dragging a Crop box over empty space inside a chart card and asking Midas to add a live Peak RPS callout badge right in that area](docs/media/crop-demo.gif)

### 4. Queue a full UI review pass
Walk through a page and submit 4–5 small fixes in a row without waiting between each one:
1. Click the hero subtitle → *"Shorten to one line."*
2. Click the mobile menu icon → *"Increase tap target to 44×44px."*
3. Click the footer links → *"Group into 3 columns on desktop."*

Requests queue automatically (**Queued** → **In progress** → **Done**). When finished, click **Review and apply** to inspect every change in one unified diff.

### 5. Dictate hands-free and let Midas catch breakages
Hold `Alt+V` (or click the mic button) to dictate a request — there is a 1.2s review window where `Esc` cancels before sending. If an edit causes a runtime error or failed HTTP request, Midas sends the page errors and server output straight to the agent and triggers automatic recovery without you copying logs.

## Key highlights

- **Any web stack, zero app changes:** Works with React, Vue, Svelte, Next.js, Astro, Rails, Django, Laravel or a plain folder with `index.html`. No dependencies or code added to your project.
- **Safe by default:** When Midas starts your app or serves static HTML, edits go to `.midas-drafts/`. On proxied git repos, edits are isolated on a temporary `midas/preview-*` branch. Nothing touches your working files until you press **Apply**.
- **Your browser, your agent:** Keep Chrome, Edge, Firefox or Arc and use whichever coding agent you already pay for.
- **100% local and private by default:** Runs only on `127.0.0.1` with session tokens and origin checks. No accounts or cloud services; anonymous telemetry is strictly opt-in and off by default ([TELEMETRY.md](TELEMETRY.md)).

## How it compares

Several editors now include built-in element pickers. Midas is for working in your own browser with the agent you already run in a terminal or IDE.

| Tool | Where you select | Who makes the change |
| --- | --- | --- |
| **Midas** | Your own browser, any local web app | Claude Code, Codex, Cursor, Antigravity or any MCP client, with request queue, live CSS preview and isolated drafts |
| [Cursor Design Mode](https://cursor.com/blog/design-mode) | Cursor's built-in browser | Cursor's agent |
| [VS Code browser tools](https://code.visualstudio.com/docs/agents/run/browser-tools) | VS Code's integrated browser | Copilot in VS Code |
| [Claude Code Desktop](https://code.claude.com/docs/en/desktop) | Desktop app's preview pane | Claude in the desktop app |
| [React Grab](https://github.com/aidenybai/react-grab) | Your browser | Any agent (copies element context to clipboard) |
| [Stagewise](https://github.com/stagewise-io/stagewise) | Its own agentic IDE | Its own agent |
| [Onlook](https://github.com/onlook-dev/onlook) | Its own desktop app | Your Claude Code or Codex, driven by the app |

If a built-in tool already fits your workflow, use it. Midas shines when your agent lives in a terminal, when you want to keep your own browser/dev setup, or when you want to queue several visual edits and review the diff before touching your files.

## Reference

<details>
<summary>Keyboard shortcuts &amp; selection tips</summary>

| Keys | Action |
| --- | --- |
| `Alt+I` | **Inspect:** hover and click to select elements (default) |
| `Alt+N` | **Browse:** interact with the page normally |
| `Alt+R` | **Crop:** drag to select elements inside, or empty space (`Area W×H`) |
| `Shift+click` | Add or remove an element from the selection |
| `Alt+click` | Select the exact child under the pointer (e.g. an SVG path) |
| `Alt+S` | Select the currently focused element (`Tab` to it first); press again to return focus |
| `Alt+↑` / `Alt+↓` | Move selection to parent / first child |
| `Alt+V` | Hold for push-to-talk voice (`Esc` cancels during the 1.2s review window) |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` | Undo / redo previewed CSS (with focus on the page) |
| `Ctrl/Cmd+Enter` | Send the request from the panel |
| `Esc` | Cancel voice send, cancel crop, or clear selection |
| Arrow keys on grip | Move the panel (`Shift` for larger steps); double-click header to reset |

On macOS, `Alt` is `Option`. Leave nothing selected to target the whole page. Give repeated list items a unique `data-record-id` so selections survive reordering.

</details>

<details>
<summary>How drafts, proxy mode and live reload work</summary>

- **Managed drafts (default):** For plain HTML folders and projects with a `dev`, `start`, `start:dev` or `serve` script (including common monorepo subfolders like `web`, `frontend`, `client`, `app`, `apps/web`, `packages/web`), Midas creates a working copy in `.midas-drafts/` (git-ignored), runs your dev server there, and proxies it on `127.0.0.1`. Changes are only written to your project when you click **Apply to project** in the diff tab (or ask the agent and approve). Unapplied drafts resume in the next session.
- **External dev server (proxy mode):** Pass an already-running local URL (or let Midas auto-attach a listening local port). On git repo roots, edits are isolated on a temporary `midas/preview-*` branch until you click **Review and incorporate**. Outside git repos, edits go directly to your project files.
- **Live updates:** Preserves native HMR, hot-swaps matching CSS `<link>` tags, falls back cleanly when HMR stays silent (e.g. Docker/WSL bind mounts), and pauses auto-reload if a server loops (2+ reloads within 12s).
- **Undo & cancel:** Cancelling an open request or clicking **Undo** on the latest finished edit restores the pre-edit snapshot (cancelled versions are backed up in `.midas-drafts/cancelled/`).
- **Security:** Listens only on `127.0.0.1`, validates `Host`/`Origin` on HTTP and WebSocket upgrades, uses per-session tokens, and treats page content as untrusted data. Full details in [ARCHITECTURE.md](ARCHITECTURE.md) and [SECURITY.md](SECURITY.md).

</details>

<details>
<summary>Troubleshooting</summary>

- **Proxy URL rejected:** Pass the root local `http://` origin only (`localhost`, `127.0.0.1` or `[::1]`, e.g. `http://127.0.0.1:3000`) — no `https://`, path, query string or credentials.
- **Agent stopped listening:** If a request stays unclaimed for 15s, the panel warns you. Send any message in the same agent conversation to resume — queued requests stay intact.
- **`Scope: All matching` only updates one item:** Requires either a shared component `source` coordinate (React/Vue/Svelte dev metadata) or a shared CSS class list on the element. Plain unclassed elements without a shared source scope to the current selection.
- **Strict CSP in proxy mode:** Midas adapts CSP headers on its local proxy (propagating script nonces and dropping `upgrade-insecure-requests`). Check the browser console if a directive still blocks an inline script/style.
- **Auto-reload paused:** Triggered when a server reloads 2+ times in 12s; use the manual **Reload** button in the panel.
- **Config or launch issues:** Run `npx -y midas-ui doctor` and attach the output to a [bug report](https://github.com/1PedroGabriel/midas/issues/new?template=bug_report.yml). Set `DEBUG=midas` for stack traces.

</details>

<details>
<summary>FAQ</summary>

**Which frameworks work?** Any web app with a local dev server (React, Vue, Svelte, Angular, Next.js, Nuxt, Astro, Remix, Rails, Django, Laravel, etc.) or a plain `index.html` folder.

**Does it send my code or data anywhere?** No. Midas is local and private by default — optional anonymous telemetry (`session_started`, `request_sent`, `version`) is strictly opt-in and off unless you enable it (see [TELEMETRY.md](TELEMETRY.md)). Voice dictation uses your browser's Speech API or an optional local Whisper CLI. Your agent sends only what it normally reads to its own model provider.

**Does Midas burn tokens while idle?** No — waiting inside `wait_for_request` consumes **0 tokens** (20s keepalives are MCP progress notifications, not model turns). Installed agents keep the wait open up to 30 minutes before a short renewal turn. Tell the agent **"Close Midas"** when stepping away for hours.

**`/midas` is missing.** One-line `mcp add` and manual JSON configs register only the MCP server. Run `npx -y midas-ui install <agent>`, or simply ask your agent to open Midas.

</details>

## Contributing

`tests/fixture/` is a small React app for trying the panel: run `npm ci`, start it with `npm run dev`, and ask your agent to open Midas at that local URL. See [CONTRIBUTING.md](CONTRIBUTING.md) for tests and the release process.

## Author & License

Created by [Pedro Gabriel](https://github.com/1PedroGabriel). Released under the [MIT License](LICENSE).
