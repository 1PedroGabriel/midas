# Open Designer

[Português](README.pt-BR.md) · [Architecture](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.md)

Visual design mode for any local web app. Select elements in the browser, preview CSS, and send a scoped request to the coding agent conversation that opened the page. Works with Claude Code, Codex, Cursor and Antigravity. No model API key, hosted service or app changes.

- **Vite projects** and **folders with `index.html`** open directly, with exact file, line and column for JSX/TSX and HTML.
- **Any other stack** (Next, Astro, Webpack, Rails, Django…): the agent starts your dev server and Open Designer runs a local proxy in front of it, with HMR. React, Vue and Svelte dev builds report file and component.
- With nothing selected, a request targets the whole page.

Requires Node 22.13+, npm, an MCP-capable agent and a trusted local project.

## Install

Run once, from any directory. It configures every detected agent in your user profile:

    npx -y open-designer

Append `install claude` (or `codex`, `cursor`, `agy`) to target one agent. Restart the agent and approve the server when prompted.

Without npm registry access, install from GitHub instead:

    npx -y --allow-remote=root https://github.com/1PedroGabriel/open-designer/archive/HEAD.tar.gz

You can also ask your agent to install it by following [INSTALL.md](INSTALL.md). From a checkout or extracted ZIP, run `node cli.js`.

For maintenance, replace `install` with `doctor`, `update` or `uninstall`, followed by the same agent names. `install --project` writes workspace configuration instead of user configuration. Cached runtimes under `~/.open-designer/runtime` may remain after removal.

## Use

| Client | Start | Native plugin alternative |
| --- | --- | --- |
| Claude Code | `/open-designer` | `/plugin marketplace add 1PedroGabriel/open-designer`, then `/plugin install open-designer@designer-tools` |
| Codex | Choose `$open-designer` from skills | `codex plugin marketplace add 1PedroGabriel/open-designer`, then `codex plugin add open-designer@designer-tools` |
| Cursor | Pick open-designer in the slash menu | Cursor manifest included |
| Antigravity CLI | `/open-designer` | `agy plugin install https://github.com/1PedroGabriel/open-designer` |

Use one installation method per agent. Ask “Use Open Designer on this project and keep waiting for edits”. The browser opens on the same machine. Select a card and ask “Increase padding to 24px for this card only.” Keep the agent running and ask it to close design mode when finished.

Shift-click adds or removes elements. Alt+N navigates, Alt+I inspects, Alt+R crops, Esc clears, Ctrl/Cmd+Z undoes and Ctrl/Cmd+Enter submits. Drag the panel header to move it; double-click resets it. A unique `data-record-id` lets the inspector follow repeated items when their position changes.

**Drafts.** In Vite and static mode, edits accumulate in a working copy under `.open-designer-drafts/`. Say **apply** in chat to review and write one batch. Conflicting originals and deletions block application. Closing keeps unapplied drafts. In proxy mode the dev server serves your files, so edits go to the project directly.

**Waiting.** Each MCP wait lasts up to 25 seconds and the skill repeats it until you stop. If the agent stops calling, ask it to resume in the same conversation. Cancellation is cooperative and does not revert files.

## Development

`tests/fixture/` is a small React and TypeScript app used by the browser tests. Run `npm ci`, then `npm run design` to preview the inspector on it. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
