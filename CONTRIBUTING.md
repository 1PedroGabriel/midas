# Contributing

## Layout

| Path | Contents |
| --- | --- |
| `cli.js` | Package and plugin entry: serves in place, or prepares a runtime and runs the installer |
| `src/` | Runtime modules, see [ARCHITECTURE.md](ARCHITECTURE.md) |
| `src/inspector/` | Browser overlay source; `npm run inspector` bundles it into `src/overlay.js` |
| `skills/midas/` | Agent skill installed next to the MCP entry |
| `tests/unit/` | Fast checks without a browser (`node:test`), one file per area, run in parallel |
| `tests/browser.js` | End-to-end MCP and overlay suite against `tests/fixture/` |
| `tests/integration.js`, `tests/download.js` | Installer, runtime cleanup and URL install in isolated profiles |
| `scripts/` | Overlay build, packaging, manifest version sync and the README demo recorder |
| `docs/media/` | README demo GIF and screenshot (not shipped in the npm package) |
| `server.json` | MCP Registry metadata (`io.github.1PedroGabriel/midas`) |
| Root manifests | `plugin.json`, `mcp*.json`, `.claude-plugin/`, `.cursor-plugin/`, `.agents/` are read by each agent's plugin system and must stay at the root |

## Workflow

Use Node 22.13+ and `npm ci`. Install Chromium with `npx playwright install chromium` on Linux and macOS, or use Edge on Windows.

- `npm run dev` starts the fixture dev server (then open Midas pointing at its local URL).
- `npm run test:unit` for quick checks, `npm test` for unit plus browser.
- `npm run test:integration`, `npm run build`, `npm run bundle`, then `npm run test:download` before a release. The integration test needs npm registry access.
- `npx prettier --check src tests scripts cli.js` must pass. `src/overlay.js` is generated: edit `src/inspector/` and commit the rebuilt file so GitHub installs stay in sync.
- `npm run demo` re-records `docs/media/demo.gif`, `styles-demo.gif`, and `crop-and-queue.png` from `scripts/demo-app/` after visible panel changes.

Tests that run the installer set `HOME`, `USERPROFILE` and `CODEX_HOME` to a temporary folder and assert it, because cleanup deletes runtimes. Keep that for any new installer test.

Keep browser input untrusted. Never start another model process or embed credentials. Add tests for changed behavior. Do not include personal paths, application data or local credentials in reports. Report security issues privately, see [SECURITY.md](SECURITY.md).

## Releasing

npm publishes only `release/midas-ui.tgz`, built by `npm run bundle`: it carries the lockfile as `runtime-lock.json`, which the runtime install needs. A plain `npm publish` from the root is blocked.

1. Add the release notes to [CHANGELOG.md](CHANGELOG.md).
2. `npm version <patch|minor|major>` bumps `package.json`, runs `scripts/sync-version.js` to copy the version into the plugin manifests and `server.json`, and tags `vX.Y.Z`. `node scripts/sync-version.js --check` verifies them.
3. `git push --follow-tags`. The release workflow runs the full check matrix, then:
   - publishes `release/midas-ui.tgz` to npm with trusted publishing (GitHub OIDC, no token; provenance is automatic for a public repository),
   - creates a GitHub release with the ZIP and the tarball,
   - publishes `server.json` to the MCP Registry with `mcp-publisher` (GitHub OIDC login).

The first version is published by hand, because npm only accepts a trusted publisher for a package that exists:

    npm run bundle
    npm publish ./release/midas-ui.tgz --access public

Then, on npmjs.com, add a trusted publisher for the package: GitHub Actions, repository `1PedroGabriel/midas`, workflow `release.yml`. Publish the first `server.json` by hand too (`mcp-publisher login github`, then `mcp-publisher publish`), or let the first tagged release do it.
