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

It adds the `midas` MCP server and the `/midas` skill to your user configuration, keeps your other settings, and in Codex pre-approves every Midas tool except applying a draft. Check the result with `npx -y midas-ui doctor`.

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
| Claude Code, Antigravity | `/midas`, or ask "Open Midas" |
| Codex | Choose `$midas` from skills, or ask "Open Midas" |
| Cursor | Pick `midas` in the slash menu, or ask "Open Midas" |

The agent opens your app in a browser tab with the Midas panel, then waits for requests. Select an element and ask, for example, "Increase padding to 24px for this card only". With nothing selected, a request applies to the whole page. Keep the agent session running while you design, and ask it to close Midas when you are done.

## How it works

Midas is a local MCP server plus a browser overlay. It shows your app on a `127.0.0.1` address with the panel injected:

- **Static HTML folders:** Midas serves the folder itself. The agent edits a draft copy; you apply it when ready.
- **Any dev server (proxied):** start your usual dev server (React, Vue, Svelte, Next.js, Astro, Vite, Rails, Django, Laravel, etc.), Midas sits in front of it, hot reload keeps working, and edits go to your project directly.

Each selection carries what the agent needs to find the code: `file:line:column` for static HTML elements, source locations and component names from React, Vue and Svelte dev builds, plus DOM path, classes and computed styles. The agent long-polls for requests, so there is no extra model process. Details in [ARCHITECTURE.md](ARCHITECTURE.md).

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
| Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z | Undo / redo previewed CSS (with focus on the page) |
| Ctrl/Cmd+Enter | Send the request (from the panel) |
| Esc | Cancel a crop, or clear the selection (with focus on the page) |
| Arrow keys on the grip | Move the panel (Shift for bigger steps); double-click the header to reset |

On macOS, Alt is the Option key. Give repeated items a unique `data-record-id` so a selection follows them when a list reorders.

## Drafts and safety

- **Drafts.** When Midas serves a static HTML folder, the agent edits a working copy in `.midas-drafts/` (ignored by git). The panel shows "N files changed in the draft · ask your agent to apply". Say **apply** in chat: the agent reviews the changed files and writes them in one batch, which your agent client asks you to approve. A file changed outside the draft blocks the apply instead of being overwritten. Unapplied drafts resume in the next session.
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

**What if my agent stops listening?** Each wait lasts up to 25 seconds and the agent repeats it. If a request sits unclaimed for 15 seconds, the panel says so. Ask the agent in the same conversation to resume Midas: queued requests are still there. Cancelling a request in the panel does not revert files.

**`/midas` is missing.** The one-line `mcp add` and JSON setups do not install the skill. Run `npx -y midas-ui install <agent>`, or just ask the agent to open Midas.

**Something is off.** Run `npx -y midas-ui doctor` and include its output in a [bug report](https://github.com/1PedroGabriel/midas/issues/new?template=bug_report.yml). Set `DEBUG=midas` for stack traces.

## Contributing

`tests/fixture/` is a small React app for trying the panel: run `npm ci`, start its dev server with `npm run dev`, and ask your agent to open Midas pointing at that local URL. See [CONTRIBUTING.md](CONTRIBUTING.md) for the test suites and the release process.

## License

[MIT](LICENSE)
