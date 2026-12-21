# Install Open Designer for the current agent

Use this guide when a user asks you to install Open Designer from its GitHub repository. Keep their application directory unchanged.

1. Identify the repository from the user's link. For private access, use authenticated GitHub CLI in a fresh temporary directory. Run `gh repo clone 1PedroGabriel/open-designer`, then follow the local checkout instructions at the end instead of downloading the public archive. Prefer a reviewed commit in place of HEAD. Check that Node.js 22.13 or later and npm are available.
2. Run the command from a temporary working directory. Replace CLIENT with the current agent's identifier, one of `codex`, `claude`, `cursor` or `agy`. Omit `install CLIENT` only if the user wants all detected agents.

       npx -y --allow-remote=root https://github.com/1PedroGabriel/open-designer/archive/HEAD.tar.gz install CLIENT

3. Verify the installation by repeating the same command with `doctor CLIENT` instead of `install CLIENT`. Report any configuration conflict. Preserve the user's settings and approval policies.
4. If the MCP tools are already available, open the trusted web project when requested. Otherwise tell the user to restart the agent and ask it to open Open Designer. No extra agent process is needed.

For a local checkout or extracted ZIP, use `node cli.js install CLIENT` and `node cli.js doctor CLIENT` from that directory. A user who requests removal can run the corresponding `uninstall CLIENT` command.
