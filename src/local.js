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

export const loopbackNames = ["localhost", "127.0.0.1", "[::1]"];
export const bare = (u) => u.hostname.replace(/^\[|\]$/g, "");

// A TCP connect is enough: an HTTP probe could time out on a dev server's first compile.
export function reachable(u) {
  return new Promise((ok) => {
    const s = net.connect({
      port: u.port || 80,
      host: bare(u),
      autoSelectFamilyAttemptTimeout: 50,
    });
    const done = (up) => {
      s.destroy();
      ok(up);
    };
    s.setTimeout(3000);
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
    s.once("timeout", () => done(false));
  });
}

export async function waitForUpstream(u, maxMs = 1800) {
  if (await reachable(u)) return true;
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    if (await reachable(u)) return true;
  }
  return false;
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
