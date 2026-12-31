# Telemetry

Midas is **private by default**. Anonymous telemetry is **opt-in**, transparent, open source, and sends no personal data, project data, or persistent identifiers.

## What is sent (only if you opt in)

Exactly two events, sent as a minimal JSON POST:

```json
{ "event": "session_started", "version": "0.5.0" }
```

```json
{ "event": "request_sent", "version": "0.5.0" }
```

| Event | Purpose |
| --- | --- |
| `session_started` | Know when Midas is opened |
| `request_sent` | Know when a visual edit request is sent to an agent |
| `version` | Track release adoption |

## What is never collected

- Source code, HTML, CSS, or diffs
- Prompts, messages, or feedback text
- URLs, routes, hostnames, or project names
- Screenshots
- Usernames, emails, or directory paths
- Persistent device or user identifiers
- IP addresses (the collector stores only UTC day + event + version + count; Worker observability logs are disabled)

## Default & consent

- **Off by default.** On first open (only when a telemetry endpoint is configured), the browser panel shows a discrete, non-blocking prompt: **Allow anonymous statistics** / **No thanks**.
- Your choice is saved locally in `~/.midas/telemetry.json` (`{ "enabled": true|false }`).
- Network errors are ignored silently and never block or affect Midas.

## Controls

CLI:

```sh
npx -y midas-ui telemetry status   # show current setting
npx -y midas-ui telemetry on       # opt in
npx -y midas-ui telemetry off      # opt out
```

Environment variables (take precedence over `~/.midas/telemetry.json`):

- `DO_NOT_TRACK=1` — disables telemetry and hides the prompt.
- `MIDAS_TELEMETRY=0` (or `false` / `off` / `no`) — disables telemetry and hides the prompt.
- `MIDAS_TELEMETRY=1` (or `true` / `on` / `yes`) — enables telemetry.
- `MIDAS_TELEMETRY_ENDPOINT` — overrides the collector URL (`https://`, or loopback `http://127.0.0.1` / `http://localhost` for local testing).

## Open-source collector

The reference Cloudflare Worker collector lives in [docs/telemetry-worker/](docs/telemetry-worker/).
