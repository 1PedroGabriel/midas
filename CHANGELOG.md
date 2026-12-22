# Changelog

All notable changes to Midas are listed here. Versions follow [semantic versioning](https://semver.org/).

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
