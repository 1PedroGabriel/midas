# Changelog

All notable changes to Midas are listed here. Versions follow [semantic versioning](https://semver.org/).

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
- Each selection carries `file:line:column` for JSX, TSX and HTML, component names from React, Vue and Svelte dev builds, the DOM path, classes and computed styles.

### Projects

- Serves plain HTML folders and supported projects itself, with a draft copy under `.midas-drafts/` that the agent applies in one reviewed, conflict-checked batch. Drafts resume across sessions.
- Runs as a local proxy in front of any other dev server, with hot reload kept and edits going to the project directly.

### Install

- `npx -y midas-ui` configures every detected agent; `install`, `update`, `doctor` and `uninstall` take agent names and `--project`.
- `serve` runs in place when its dependencies resolve, so `npx -y midas-ui serve` entries start quickly.
- Entries written by `claude mcp add`, `codex mcp add`, Cursor install links or generic JSON are recognized. `doctor` explains each finding with the command that fixes it and warns about duplicate plugin and user entries.
- Installer runtimes no config uses are deleted after 7 days.
- Plugin manifests for Claude Code, Codex, Cursor and Antigravity, and MCP Registry metadata (`io.github.1PedroGabriel/midas`).
