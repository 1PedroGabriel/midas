# Midas

**Point at any element of your running app and your coding agent makes the change.**

[![npm](https://img.shields.io/npm/v/midas-ui)](https://www.npmjs.com/package/midas-ui)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=midas&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIm1pZGFzLXVpIiwic2VydmUiXX0%3D)

[Português](README.pt-BR.md) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

![Selecting a card, previewing a background color and sending the request; the agent reports progress, then Done, and the draft line shows one changed file](docs/media/demo.gif)

Midas gives terminal and IDE coding agents a pair of eyes in your real browser. Open your local app, click the element you mean, try CSS live in a floating panel and send the request. Claude Code, Codex, Cursor or Antigravity receives the source file and line, the component and the styles you previewed, edits the code and reports back in the panel. Requests queue while the agent works. When Midas serves the app itself, edits land in a draft that you apply in one reviewed batch. It works with any web stack, runs on your machine only and needs no API key, account or change to your app.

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
| `npx -y midas-ui vision` | Download local eye-tracking models and open the Vision adaptation & live test studio |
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
| Vision mode | `/midas vision` in your agent (or `npx -y midas-ui vision`) to adapt free-head eye tracking and test gaze + voice |

### Workflow A — Managed drafts (default for HTML folders and projects with a `dev`/`start` script)

For plain folders with `index.html`/`index.htm` **and** any web project whose `package.json` has a `dev` or `start` script (or when you pass an explicit `command`):

1. Open the project folder in your agent and ask: **"Open Midas and wait for visual edits."**
2. Midas creates an isolated draft in `.midas-drafts/`, starts your dev server inside it (or serves static HTML), proxies it on `127.0.0.1` with live updates (native HMR or SSE/hot CSS reload), and opens your browser.
3. Send requests from the browser (steps below). The agent edits only `.midas-drafts/`, never your originals.
4. When you are happy with the preview, click **Review and apply** in the panel. A new tab shows the full diff.
5. Press **Apply to project** there, and the files are written in one batch. You can also ask the agent in the chat to apply. Unapplied drafts resume in the next session.

### Workflow B — External dev server (proxy mode, no draft)

If your dev server is already running (or uses a custom setup outside Midas):

1. Start your dev server as usual (for example `npm run dev`).
2. In your agent, pass its root local URL — for example: **"Open Midas for http://127.0.0.1:3000 and wait for visual edits."**
3. Midas proxies that server on `127.0.0.1` with hot reload (HMR) intact and opens the browser with the panel injected.
4. Edits go directly to your project files (no draft copy); review or revert them with `git`.

### In the browser

1. Keep the agent conversation running while you use the browser tab Midas opened.
2. Choose a mode: **Inspect** (`Alt+I`, default) to pick elements, **Crop** (`Alt+R`) to drag a region, or **Browse** (`Alt+N`) to interact with the app normally.
3. Select a target: click an element, `Shift+click` to add or remove, `Alt+click` for the exact child (such as an SVG path), `Alt+S` for the focused element, or `Alt+↑`/`Alt+↓` for parent and first child. Leave nothing selected to target the whole page.
4. *(Optional)* Preview CSS live in the panel, set **Scope** (`This item only` or `All matching`), compare **Show before** / **Show after**, or **Undo** / **Redo**.
5. Describe what should change (or leave the box blank to apply only your previewed CSS) and click **Send to agent** (`Ctrl/Cmd+Enter`).
6. Follow progress in the panel (**Queued** → **In progress** → **Done** / **Failed**). Previewed CSS stays on the page until the request finishes. You can **Cancel** an open request (with a draft, files already written go back to how they were, see [Drafts and safety](#drafts-and-safety)) or **Clear finished** ones.
7. When you are done, tell the agent **"Close Midas."**

## Troubleshooting

- **Proxy URL rejected:** pass the root local `http://` origin only (`localhost`, `127.0.0.1`, or `[::1]`, e.g. `http://127.0.0.1:3000`) — no `https://`, path, query string, or credentials.
- **Panel missing in proxy mode:** a strict Content Security Policy (CSP) that allows only nonce scripts blocks the injected `/__midas/overlay.js`.
- **Agent stopped listening:** the agent listens until you interrupt it (for example with `Esc`) or close it. If a request stays unclaimed for 15 seconds, the panel warns you; any message in the same conversation resumes it, and queued requests remain.
- **`Scope: All matching` applies to one selection only:** it requires a detected `source` coordinate (static HTML or framework dev metadata). When none is present, the panel shows a notice and scopes to the current selection.
- **Config or launch issues:** run `npx -y midas-ui doctor` and include its output in a [bug report](https://github.com/1PedroGabriel/midas/issues/new?template=bug_report.yml). Set `DEBUG=midas` for stack traces.

## How it works

Midas is a local MCP server plus a browser overlay. It shows your app on a `127.0.0.1` address with the panel injected:

- **Managed drafts (any dev server):** pass your project folder (or an explicit `command`). Midas runs your `dev`/`start` script inside `.midas-drafts/`, proxies it on `127.0.0.1` with HMR kept, and shows a unified diff before anything touches your real files.
- **Static HTML folders (drafts):** plain folders with `index.html`/`index.htm` and no `dev`/`start` script are served directly with a draft copy.
- **External running server (proxy, no draft):** pass an already-running local `url` (React, Vue, Svelte, Next.js, Astro, Rails, Django, Laravel, etc.). Edits go directly to your project files, reviewed with `git`.

Changes update live without pressing F5: native HMR stays intact when active, and otherwise Midas streams updates over SSE (hot-swapping CSS `<link>` tags in place). Each selection carries what the agent needs to find the code: `file:line:column` for static HTML elements, source locations and component names from React, Vue and Svelte dev builds, plus DOM path, classes and computed styles. Details in [ARCHITECTURE.md](ARCHITECTURE.md).

## Shortcuts

| Keys | Action |
| --- | --- |
| Alt+I | Inspect: hover and click to select |
| Alt+N | Browse: use the page normally |
| Alt+R | Crop: drag a region to select what is inside |
| Shift+click | Add or remove an element |
| Alt+click | Select the exact element under the pointer, such as an icon path |
| Alt+S | Select the focused element (Tab to it first); press again to return focus to the page |
| Alt+↑ / Alt+↓ | Select the parent / the first child |
| Alt+V | Hold for push-to-talk voice (freezes gazed target when eye tracking is active) and send on release |
| Alt+G | Select the element under your gaze when eye tracking is active |
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Undo / redo previewed CSS (with focus on the page) |
| Ctrl/Cmd+Enter | Send the request (from the panel) |
| Esc | Cancel a crop, or clear the selection (with focus on the page) |
| Arrow keys on the grip | Move the panel (Shift for bigger steps); double-click the header to reset |

On macOS, Alt is the Option key. Give repeated items a unique `data-record-id` so a selection follows them when a list reorders.

## Drafts and safety

- **Drafts.** When Midas starts your app or serves a static HTML folder, the agent edits a working copy in `.midas-drafts/` (ignored by git). **Review and apply** in the panel opens the diff on a page of its own, which scripts of your app can neither read nor click. The files are written only when you press the button there, or when you ask the agent in chat and approve it. A file changed outside the draft blocks the apply instead of being overwritten. Unapplied drafts resume in the next session.
- **Cancelling.** Cancelling a request the agent already started restores the draft to how it was when the agent picked it up, including edits you made by hand meanwhile. The undone versions are copied to `.midas-drafts/cancelled/` first; a later cancel overwrites the copy of the same file. The agent has to revert its own edits when there is no draft, when two requests were in progress at once, or when the original file changed meanwhile.
- **More than design.** With each request the agent also gets page errors, failed HTTP requests and the dev server output, so it can fix a broken API or a stopped service with its usual tools and permissions.
- **Proxied apps** have no draft: your dev server serves the originals, so edits go straight to your project, as with any agent edit. Use git to review them.
- **Local only.** The preview listens on `127.0.0.1`, validates `Host` and `Origin` headers on proxied HTTP and WebSocket upgrades, and accepts queue requests only from its own page with a per-session token. The browser can queue requests and read their status; it cannot run commands. Page content is passed to the agent as untrusted data. See [SECURITY.md](SECURITY.md).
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

**Does it send my code or data anywhere?** No. There is no telemetry, account or hosted service. The only network access is npm downloading the package and its dependencies; after that Midas works offline. Your agent sends what it reads to its own model provider, as it does for any other edit.

**`/midas` is missing.** The one-line `mcp add` and JSON setups do not install the skill. Run `npx -y midas-ui install <agent>`, or just ask the agent to open Midas.

## Contributing

`tests/fixture/` is a small React app for trying the panel: run `npm ci`, start its dev server with `npm run dev`, and ask your agent to open Midas pointing at that local URL. See [CONTRIBUTING.md](CONTRIBUTING.md) for the test suites and the release process.

## License

[MIT](LICENSE)
