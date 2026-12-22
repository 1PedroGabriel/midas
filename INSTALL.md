# Install Midas for the current agent

Use this guide when a user asks you to install Midas. Keep their application directory unchanged.

1. Check that Node.js 22.13 or later and npm are available.
2. From a temporary working directory, run the command below. Replace CLIENT with the current agent: `claude`, `codex`, `cursor` or `agy` (Antigravity). Omit `install CLIENT` only if the user wants every detected agent.

       npx -y midas-ui install CLIENT

   It writes the `midas` MCP entry and the `midas` skill to the user's configuration. To fetch the package from GitHub instead of npm, use the archive URL below (npm registry access or a populated npm cache is still required for dependencies; prefer a reviewed tag or commit over `HEAD`):

       npx -y --allow-remote=root https://github.com/1PedroGabriel/midas/archive/HEAD.tar.gz install CLIENT

3. Verify with `npx -y midas-ui doctor CLIENT`. `ok` and `WARN` lines pass; report each `FAIL` line with the fix it prints. Do not delete or rewrite an existing `midas` entry yourself: the installer replaces entries that already run Midas (`npx -y midas-ui serve`, `node <midas-ui>/cli.js serve` or an older install) and refuses foreign ones with the exact remedy. Preserve the user's settings and approval policies.
4. If the Midas MCP tools are already available, open the trusted web project when requested. Otherwise tell the user to restart the agent and ask it to open Midas.

Other forms the user may prefer. They add only the MCP server, so `/midas` stays unavailable until step 2 runs; the server's instructions still tell you how to operate it:

- Claude Code: `claude mcp add midas --scope user -- npx -y midas-ui serve`
- Codex: `codex mcp add midas -- npx -y midas-ui serve`
- Any MCP client: `{ "mcpServers": { "midas": { "command": "npx", "args": ["-y", "midas-ui", "serve"] } } }`

Use one method per agent. If `doctor` reports that a Claude Code plugin and a user entry both start Midas, ask the user which to keep.

`install --project` writes workspace configuration in the current folder instead. From a local checkout or extracted ZIP, use `node cli.js install CLIENT` and `node cli.js doctor CLIENT`. To remove, run `uninstall CLIENT`.
