import net from "node:net";
import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";

export function loopback(url) {
  const u = new URL(url);
  if (u.protocol !== "http:" || !loopbackNames.includes(u.hostname))
    throw Error(
      "Pass a local http dev server URL (localhost, 127.0.0.1 or [::1])",
    );
  if (u.pathname !== "/" || u.search || u.hash || u.username || u.password)
    throw Error(
      "Pass the root of a local http dev server URL (for example http://127.0.0.1:3000)",
    );
  return u;
}

export function parseLocalTarget(url) {
  const u = new URL(url);
  if (u.protocol !== "http:" || !loopbackNames.includes(u.hostname))
    throw Error(
      "Pass a local http dev server URL (localhost, 127.0.0.1 or [::1])",
    );
  if (u.username || u.password)
    throw Error(
      "Pass the root of a local http dev server URL (for example http://127.0.0.1:3000)",
    );
  return {
    upstream: new URL(u.origin + "/"),
    startPath: u.pathname + u.search,
  };
}

export const loopbackNames = ["localhost", "127.0.0.1", "[::1]"];
export const bare = (u) => u.hostname.replace(/^\[|\]$/g, "");

// A TCP connect is enough: an HTTP probe could time out on a dev server's first compile.
export function reachable(u, { timeoutMs = 3000, signal } = {}) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((ok) => {
    let settled = false;
    const s = net.connect({
      port: u.port || 80,
      host: bare(u),
      autoSelectFamilyAttemptTimeout: 50,
    });
    const done = (up) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      s.destroy();
      ok(up);
    };
    const onAbort = () => done(false);
    signal?.addEventListener("abort", onAbort, { once: true });
    s.setTimeout(timeoutMs);
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
    s.once("timeout", () => done(false));
  });
}

export async function waitForUpstream(u, maxMs = 1800) {
  const deadline = Date.now() + maxMs;
  if (await reachable(u, { timeoutMs: Math.min(3000, maxMs) })) return true;
  while (Date.now() < deadline) {
    await new Promise((r) => {
      const t = setTimeout(r, 120);
      t.unref?.();
    });
    const left = deadline - Date.now();
    if (left <= 0) break;
    if (await reachable(u, { timeoutMs: Math.max(100, left) })) return true;
  }
  return false;
}

export function tokenMatcher(token) {
  const expected = Buffer.from("Bearer " + token);
  return (header) => {
    if (typeof header !== "string") return false;
    const a = Buffer.from(header);
    return a.length === expected.length && timingSafeEqual(a, expected);
  };
}

export function sameToken(header, token) {
  if (typeof header !== "string") return false;
  const a = Buffer.from(header);
  const b = Buffer.from("Bearer " + token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function openBrowser(url) {
  const [cmd, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", '""', url]]
      : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  spawn(cmd, args, {
    detached: true,
    stdio: "ignore",
    windowsVerbatimArguments: process.platform === "win32",
  })
    .on("error", () => {})
    .unref();
}
