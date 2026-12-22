import net from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { loopback, reachable } from "./host.js";

export function hasDevScript(pkg) {
  return pkg?.scripts?.dev ? "dev" : pkg?.scripts?.start ? "start" : null;
}

export function detectPackageManager(root) {
  if (existsSync(resolve(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(resolve(root, "yarn.lock"))) return "yarn";
  if (
    existsSync(resolve(root, "bun.lockb")) ||
    existsSync(resolve(root, "bun.lock"))
  )
    return "bun";
  return "npm";
}

export function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
}

export function parseLocalUrl(text) {
  const clean = stripAnsi(text);
  const re = /http:\/\/(localhost|127\.0\.0\.1|\[::1\]):(\d{1,5})\b/gi;
  for (const m of clean.matchAll(re)) {
    const port = Number(m[2]);
    if (port < 1 || port > 65535) continue;
    try {
      return loopback("http://" + m[1].toLowerCase() + ":" + port);
    } catch {}
  }
  return null;
}

function freePort() {
  return new Promise((ok, fail) => {
    const s = net.createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close((err) => (err ? fail(err) : ok(port)));
    });
  });
}

function findNpmCli() {
  const dir = dirname(process.execPath);
  for (const candidate of [
    resolve(dir, "node_modules", "npm", "bin", "npm-cli.js"),
    resolve(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function killTree(child) {
  return new Promise((done) => {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null)
      return done();
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout?.destroy();
      child.stderr?.destroy();
      done();
    };
    const timer = setTimeout(finish, 3000);
    timer.unref?.();
    child.once("close", finish);
    if (process.platform === "win32") {
      try {
        const killer = spawn(
          "taskkill",
          ["/t", "/f", "/pid", String(child.pid)],
          { stdio: "ignore", windowsHide: true },
        );
        killer.on("error", () => {
          try {
            child.kill();
          } catch {}
        });
        killer.once("close", finish);
      } catch {
        try {
          child.kill();
        } catch {}
        finish();
      }
      return;
    }
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {}
    }
    const hard = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }, 1500);
    hard.unref?.();
    child.once("close", () => clearTimeout(hard));
  });
}

function spawnCommand(projectRoot, draftRoot, { command, script }, env) {
  const opts = {
    cwd: draftRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  };
  if (command) return spawn(command, { ...opts, shell: true });
  let pkg = {};
  try {
    pkg = JSON.parse(
      readFileSync(resolve(projectRoot, "package.json"), "utf8"),
    );
  } catch {}
  const scriptName = script || hasDevScript(pkg);
  if (!scriptName || !/^[a-zA-Z0-9:_-]+$/.test(scriptName))
    throw Error("No valid dev or start script found in " + projectRoot);
  const pm = detectPackageManager(projectRoot);
  if (pm === "npm") {
    const npmCli = findNpmCli();
    if (npmCli)
      return spawn(process.execPath, [npmCli, "run", scriptName], opts);
    if (process.platform === "win32")
      return spawn("npm.cmd run " + scriptName, { ...opts, shell: true });
    return spawn("npm", ["run", scriptName], opts);
  }
  if (process.platform === "win32")
    return spawn(pm + ".cmd run " + scriptName, { ...opts, shell: true });
  return spawn(pm, ["run", scriptName], opts);
}

// Starts any local dev server inside draftRoot, waits for a reachable loopback URL, and kills the full tree on close.
export async function startDevServer(
  projectRoot,
  draftRoot,
  { command, script, signal, timeoutMs = 30000 } = {},
) {
  if (signal?.aborted) throw Error("Design mode was closed while opening.");
  const port = await freePort();
  if (signal?.aborted) throw Error("Design mode was closed while opening.");
  const env = {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    BROWSER: "none",
    FORCE_COLOR: "0",
  };
  const child = spawnCommand(projectRoot, draftRoot, { command, script }, env);
  let closing;
  const close = () => (closing ??= killTree(child));
  let tail = "";
  const append = (chunk) => {
    tail = (tail + chunk.toString("utf8")).slice(-4096);
  };
  const formatTail = () => {
    const clean = stripAnsi(tail).trim();
    return clean ? "\n" + clean.slice(-1500) : "";
  };
  try {
    const url = await new Promise((resolveReady, rejectReady) => {
      let settled = false,
        probing = false;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poller);
        signal?.removeEventListener("abort", onAbort);
        fn(val);
      };
      const tryUrl = async (candidate) => {
        if (settled || !candidate) return;
        if (await reachable(candidate)) done(resolveReady, candidate);
      };
      const onData = (chunk) => {
        append(chunk);
        const found = parseLocalUrl(tail.slice(-1024));
        if (found) tryUrl(found);
      };
      const onAbort = () =>
        done(rejectReady, Error("Design mode was closed while opening."));
      child.stdout?.on("data", onData);
      child.stderr?.on("data", onData);
      child.once("error", (err) =>
        done(
          rejectReady,
          Error("Failed to start dev server: " + err.message + formatTail()),
        ),
      );
      child.once("exit", (code, sig) =>
        done(
          rejectReady,
          Error(
            "Dev server exited before listening (" +
              (sig ? "signal " + sig : "code " + code) +
              ")." +
              formatTail(),
          ),
        ),
      );
      signal?.addEventListener("abort", onAbort, { once: true });
      const fallback = new URL("http://127.0.0.1:" + port);
      const poller = setInterval(async () => {
        if (probing || settled) return;
        probing = true;
        try {
          if (await reachable(fallback)) done(resolveReady, fallback);
        } finally {
          probing = false;
        }
      }, 250);
      poller.unref?.();
      const timer = setTimeout(
        () =>
          done(
            rejectReady,
            Error(
              "Dev server did not become reachable within " +
                Math.round(timeoutMs / 1000) +
                "s." +
                formatTail(),
            ),
          ),
        timeoutMs,
      );
      timer.unref?.();
    });
    return { url, close };
  } catch (e) {
    await close();
    throw e;
  }
}
