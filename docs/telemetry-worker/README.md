# Midas Telemetry Worker (Cloudflare Workers + D1)

Minimal, zero-IP, aggregated-only collector for Midas opt-in telemetry.

- Stores only `(day, event, version, count)` in D1 (no IPs, headers, user agents, or persistent IDs).
- `observability.enabled = false` in `wrangler.toml` so Worker logs stay disabled.

## Deploy

```sh
cd docs/telemetry-worker
npx wrangler login
npx wrangler d1 create midas-telemetry
```

Copy the printed `database_id` into `wrangler.toml`, then apply the schema, create your read token, and deploy:

```sh
npx wrangler d1 execute midas-telemetry --remote --file=schema.sql
npx wrangler secret put STATS_TOKEN
npx wrangler deploy
```

Set `DEFAULT_TELEMETRY_ENDPOINT` in `src/telemetry.js` to:

```text
https://<your-worker-url>/v1/event
```

## Query stats

```sh
curl -H "Authorization: Bearer <STATS_TOKEN>" https://<your-worker-url>/stats
```
