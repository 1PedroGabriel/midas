# Contributing

Edit `inspector/` for browser behavior, styles and markup. Run `npm run inspector` to regenerate `overlay.js`; `npm test`, `npm run design` and `npm run bundle` do this automatically. Commit the generated file so GitHub installs stay in sync.

`tests/fixture/` is the React and TypeScript app used by the browser suite. `tests/` also holds the integration and installation suites. The release ZIP and npm package omit `tests/`.

Use Node 22.13+ and `npm ci`. Install Chromium with `npx playwright install chromium` on Linux and macOS, or use Edge on Windows. Run `npm test`, `npm run test:integration`, `npm run build` and `npm run bundle`, then `npm run test:download` to exercise URL installation in an isolated user profile. The integration test installs a separate Vite project and needs npm registry access.

Keep browser input untrusted. Never start another model process or embed credentials. Add tests for changed behavior. Do not include personal paths, application data or local credentials in reports.

## Releasing

1. Bump `version` in `package.json`, `plugin.json`, `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` and `.cursor-plugin/plugin.json`.
2. Push a tag `vX.Y.Z`. The release workflow tests, bundles, publishes `release/open-designer.tgz` to npm and attaches the ZIP and tarball to a GitHub release.
3. Publish only the bundled tarball. It carries the lockfile as `runtime-lock.json`, which the installer needs; a plain `npm publish` from the root is blocked.
