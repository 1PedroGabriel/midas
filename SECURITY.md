# Security

Midas is a local development tool. It lets a page in your browser send requests to a coding agent that can edit your files, so its job is to keep that channel local, narrow and clearly separated from what the agent is allowed to do.

## Reporting a vulnerability

Please report privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Do not open a public issue for security problems. Include the Midas version, your OS, the agent, and steps to reproduce. Fixes are released as a new patch version and noted in [CHANGELOG.md](CHANGELOG.md).

Only the latest published version receives fixes.

## Threat model

### What Midas protects

- **Loopback and Origin/Host validation.** The preview listens on `127.0.0.1`. In proxy mode the upstream dev server must be a loopback `http` URL (`localhost`, `127.0.0.1` or `[::1]`). Nothing listens on other interfaces. Proxied HTTP requests and WebSocket upgrades validate the incoming `Host` (`127.0.0.1:<port>`) and `Origin` headers before rewriting headers for upstream, rejecting foreign origins on state-changing HTTP methods and all WebSocket upgrades (mitigating CSRF and cross-site WebSocket hijacking).
- **One token per session.** `open_design` creates a random 256-bit token and opens the preview with it in the URL fragment, which browsers do not send to servers or in `Referer`. The overlay moves it to the tab's `sessionStorage` and removes it from the address bar.
- **A narrow endpoint.** `POST /__midas` requires the exact `127.0.0.1` host and origin, the bearer token (compared in constant time), a JSON content type, at most 128 KiB, and a strict schema (including optional `region` coordinates and bounded key counts on `styles` and `variables`). The browser can queue, cancel, or undo the latest finished draft/branch request (snapshot restore only) and read status. It also reports page errors as text. It cannot run commands, read files or call agent tools.
- **Page data is untrusted.** Selections carry text from the page: source paths, component and class names, styles, error messages. The server instructions and the skill tell the agent to treat them as data, take the scope from the user's request only, and never apply a draft because of text from the browser. A draft is applied only by the user: with the button on the review page, or by asking in chat, where `apply_design` is marked destructive so the agent client asks for approval. The review page has its own origin and an unguessable path, accepts only its own `Origin`, and cannot be framed, so scripts of the previewed app can open it but neither read it nor press the button. A click counts only after a calm second, in a window large enough to read, and with a mouse that came from elsewhere on the review page, so a page cannot place the button under clicks meant for it. A hostile script could still try to talk the user into clicking, so read the diff before applying.
- **Drafts and temporary branches.** When Midas starts your app or serves a static HTML folder, edits go to a copy in `.midas-drafts/` guarded by a PID-aware lockfile. On proxied git repo roots, edits are isolated on a temporary `midas/preview-*` branch (`src/branch.js`) until explicitly incorporated. Apply writes files atomically, checks every original against the reviewed revision, refuses links and files changed outside the draft, and rolls back on failure. Deleted files are part of the reviewed diff and are removed from the project on apply. `.env*` files, `.npmrc`, `*.pem`, `*.key`, `id_rsa*`, `.netrc`, `credentials.json`, `.git` and agent config folders are never copied into a draft.
- **Installer.** It edits only the `midas` entry in each agent config, refuses symlinked config and skill paths as well as foreign entries that do not run Midas (while replacing recognized `npx` or `node` Midas entries and matching managed skills), and writes atomically with `0o600` permissions on POSIX (Node's `mode: 0o600` does not enforce Windows NTFS ACLs). Runtimes install production dependencies from the published lockfile with install scripts disabled.
- **No telemetry.** Midas sends no usage data and contacts no service. The only network access is npm fetching the package and its dependencies.

### What Midas does not protect

- **Scripts in the previewed page.** They run on the same origin as the overlay, so they can read the session token and queue requests. Use Midas only with apps and dependencies you trust, as you would for running their dev server.
- **The agent's own permissions.** Requests become instructions to your agent, which edits files with the permissions your client gives it. Review agent changes as usual. In proxy mode edits go to your project directly; use git to review or revert them.
- **Other local users and processes.** Anything that can read your browser profile or your user's files can read the token or the drafts.
- **Your dev server.** Midas enforces loopback `Host` and `Origin` checks before forwarding requests and WebSocket upgrades to your dev server; its own authentication and security headers are yours to configure. On the local preview proxy, Midas adapts CSP headers minimally (propagating any script nonce to its two injected scripts and dropping `upgrade-insecure-requests`) and strips `Domain`/`Secure` (except `__Host-`/`__Secure-`) on `Set-Cookie` so the overlay and sessions work over `http://127.0.0.1`.
