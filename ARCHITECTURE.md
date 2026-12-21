# Architecture

A skill asks the active client to start a stdio MCP server. Each server owns one preview host and one in-memory queue. The host is Vite (project has Vite), a static file server over a draft copy (index.html, with HTML source positions and reload on change) or a loopback reverse proxy in front of a running dev server (overlay injected into HTML, WebSocket upgrades forwarded, no draft). The tool refuses a second project until close_design. Clients that pool MCP processes must keep only one active design conversation per process. The protocol has no portable conversation identity. No CLI agent is spawned.

1. open_design loads the trusted project's Vite through Node and starts local HTTP on 127.0.0.1 with an available port. Project configuration and plugins run with the agent's permissions. HTTPS, middleware mode and separate HMR hosts or ports are unsupported.
2. index.js uses the TypeScript parser before JSX transforms in design serve mode. Native tags get relative source positions and a nearby component name when identifiable. The inspector identifies repeated elements by their DOM ancestry and sibling position. Reordering can change that path. Verify stable keys before editing.
3. overlay.js renders in a shadow root. A fragment capability is removed from the URL and retained in tab session storage. Same-origin project scripts can access it. Use only trusted apps. POST /__open_designer checks loopback host, exact origin, bearer token, JSON content type, 128 KiB limit and Zod schema. The browser cannot run commands. Avoid sensitive values in prompts and class names.
4. The inspector sends select, submit, poll and cancel. Request UUIDs deduplicate retries. Up to 100 jobs remain in memory. get_selection reads the latest snapshot. wait_for_request claims one queued item, get_pending_requests reports status, send_feedback and finish_request update the browser. Cancellation prevents further feedback. Browser reload recovers jobs while the server lives. Process restart clears state.
5. cli.js prepares a versioned user cache from the lockfile with lifecycle scripts disabled. setup.js merges MCP entries and skills into the selected user profiles by default. Only --project targets workspace settings. Vite is resolved from the application at open_design time. The project needs no permanent Vite configuration changes.

## Boundaries

The inspector uses viewport rectangles clipped against scroll ancestors and refreshed on animation frames. Rotations have axis-aligned bounds. Arbitrary clip paths, stacked native top-layer elements, cross-origin frames, closed shadow roots and virtualized elements removed from the DOM are not guaranteed. CSS previews are inline and temporary. Shared edits cover currently mounted elements. An application rerender may replace them.

No background notification extension is required. The client owns tool approvals, idle limits and turn scheduling. Claude Channels has client-specific activation requirements. The portable flow uses bounded waits on every client.

## References

- [Codex packaging](https://developers.openai.com/plugins/build/plugins)
- [Claude plugins](https://code.claude.com/docs/en/plugins-reference) and [Channels](https://code.claude.com/docs/en/channels)
- [Cursor plugins](https://cursor.com/docs/plugins) and [MCP](https://cursor.com/docs/mcp)
- [Antigravity plugins](https://antigravity.google/docs/build-plugins/) and [workspace MCP](https://antigravity.google/docs/mcp/?tab=cli)
