# Install Open Designer for the current agent

Use this guide when a user asks you to install Open Designer. Keep their application directory unchanged.

1. Check that Node.js 22.13 or later and npm are available.
2. From a temporary working directory, run the command below. Replace CLIENT with the current agent: `claude`, `codex`, `cursor` or `agy`. Omit `install CLIENT` only if the user wants every detected agent.

       npx -y open-designer install CLIENT

   Without npm registry access, use the GitHub archive instead. Prefer a reviewed tag or commit over HEAD:

       npx -y --allow-remote=root https://github.com/1PedroGabriel/open-designer/archive/HEAD.tar.gz install CLIENT

3. Verify by running the same command with `doctor CLIENT`. Report any configuration conflict. Preserve the user's settings and approval policies.
4. If the MCP tools are already available, open the trusted web project when requested. Otherwise tell the user to restart the agent and ask it to open Open Designer.

From a local checkout or extracted ZIP, use `node cli.js install CLIENT` and `node cli.js doctor CLIENT`. To remove, run `uninstall CLIENT`.
