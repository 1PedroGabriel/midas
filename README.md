# Midas

Point at any element of your running app and your coding agent makes the change.

[Português](README.pt-BR.md) · [Architecture](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

Visual design mode for any local web app. Select elements in the browser, preview CSS, and send a scoped request to the coding agent conversation that opened the page. Works with Claude Code, Codex, Cursor and Antigravity. No model API key, hosted service or app changes.

- **Any web stack:** React, Vue, Svelte, Angular, Next, Nuxt, Astro, Remix, plain HTML, Rails, Django, Laravel… If your app has a dev server, Midas runs in front of it with hot reload intact; plain HTML folders need nothing at all.
- **Points at the code:** each selection carries the source file and component when the app exposes them (JSX/TSX and HTML get exact line and column), plus the DOM path, classes and computed styles, so the agent edits the right place.
- **Whole page or one element:** with nothing selected, a request targets the whole page.

Requires Node 22.13+, npm, an MCP-capable agent and a trusted local project.

## Install

Run once, from any directory. It configures every detected agent in your user profile:

    npx -y midas-ui

Append `install claude` (or `codex`, `cursor`, `agy`) to target one agent. Restart the agent and approve the server when prompted.

Without npm registry access, install from GitHub instead:

    npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz

You can also ask your agent to install it by following [INSTALL.md](INSTALL.md). From a checkout or extracted ZIP, run `node cli.js`.

For maintenance, replace `install` with `doctor`, `update` or `uninstall`, followed by the same agent names. `install --project` writes workspace configuration instead of user configuration. Cached runtimes under `~/.midas/runtime` may remain after removal.

## Use

| Client | Start | Native plugin alternative |
| --- | --- | --- |
| Claude Code | `/midas` | `/plugin marketplace add 1PedroGabriel/midas`, then `/plugin install midas@midas` |
| Codex | Choose `$midas` from skills | `codex plugin marketplace add 1PedroGabriel/midas`, then `codex plugin add midas@midas` |
| Cursor | Pick midas in the slash menu | Cursor manifest included |
| Antigravity CLI | `/midas` | `agy plugin install https://github.com/1PedroGabriel/midas` |

Use one installation method per agent. Ask “Use Midas on this project and keep waiting for edits”. The browser opens on the same machine. Select a card and ask “Increase padding to 24px for this card only.” Keep the agent running and ask it to close design mode when finished.

Shift-click adds or removes elements. Alt+N navigates, Alt+I inspects, Alt+R crops, Esc clears, Ctrl/Cmd+Z undoes and Ctrl/Cmd+Enter submits. Drag the panel header to move it; double-click resets it. A unique `data-record-id` lets the inspector follow repeated items when their position changes.

**Drafts.** When Midas serves the app itself, edits accumulate in a working copy under `.midas-drafts/`. Say **apply** in chat to review and write one batch. Conflicting originals and deletions block application, and unapplied drafts resume in the next session. When your own dev server serves the app, edits go to the project directly.

**Waiting.** Each MCP wait lasts up to 25 seconds and the skill repeats it until you stop. If the agent stops calling, ask it to resume in the same conversation. Cancellation is cooperative and does not revert files.

## Development

`tests/fixture/` is a small React and TypeScript app used by the browser tests. Run `npm ci`, then `npm run design` to preview the inspector on it. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
