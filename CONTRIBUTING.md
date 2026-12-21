# Contributing

## Layout

| Path | Contents |
| --- | --- |
| `cli.js` | Package and plugin entry: prepares the runtime, then serves or installs |
| `src/` | Runtime modules, see [ARCHITECTURE.md](ARCHITECTURE.md) |
| `src/inspector/` | Browser overlay source; `npm run inspector` bundles it into `src/overlay.js` |
| `skills/open-designer/` | Agent skill installed next to the MCP entry |
| `tests/unit.js` | Fast checks without a browser (`node:test`) |
| `tests/browser.js` | End-to-end MCP and overlay suite against `tests/fixture/` |
| `tests/integration.js`, `tests/download.js` | Installer and URL install in isolated profiles |
| `scripts/` | Overlay build, packaging and manifest version sync |
| Root manifests | `plugin.json`, `mcp*.json`, `.claude-plugin/`, `.cursor-plugin/`, `.agents/` are read by each agent's plugin system and must stay at the root |

## Workflow

Use Node 22.13+ and `npm ci`. Install Chromium with `npx playwright install chromium` on Linux and macOS, or use Edge on Windows.

- `npm run design` opens the fixture with the inspector.
- `npm run test:unit` for quick checks, `npm test` for unit plus browser.
- `npm run test:integration`, `npm run build`, `npm run bundle`, then `npm run test:download` before a release. The integration test needs npm registry access.
- `npx prettier --check src tests scripts cli.js` must pass. `src/overlay.js` is generated: edit `src/inspector/` and commit the rebuilt file so GitHub installs stay in sync.

Keep browser input untrusted. Never start another model process or embed credentials. Add tests for changed behavior. Do not include personal paths, application data or local credentials in reports.

## Releasing

1. `npm version <patch|minor|major>` bumps `package.json`, syncs the plugin manifests and tags `vX.Y.Z`.
2. `git push --follow-tags`. The release workflow runs the full check matrix, publishes `release/open-designer.tgz` to npm and attaches the ZIP and tarball to a GitHub release. It needs the `NPM_TOKEN` secret.
3. Publish only the bundled tarball: it carries the lockfile as `runtime-lock.json`, which the installer needs. A plain `npm publish` from the root is blocked.
