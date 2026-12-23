import http from "node:http";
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

// Every local address in the output, in the order printed.
export function localUrls(text) {
  const re =
    /http:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{1,5})\b/gi;
  return [...stripAnsi(text).matchAll(re)]
    .filter((m) => m[2] >= 1 && m[2] <= 65535)
    .map((m) => {
      const name = m[1].toLowerCase();
      return loopback(
        "http://" +
          (name === "0.0.0.0" || name === "[::]" ? "localhost" : name) +
          ":" +
          m[2],
      );
    });
}

// True when the address serves a page, false when it is an API or fails.
function servesPage(url) {
  return new Promise((ok) => {
    http
      .get(
        url,
        {
          headers: { Accept: "text/html" },
          agent: false,
          autoSelectFamilyAttemptTimeout: 50,
        },
        (r) => {
          r.destroy();
          ok(
            r.statusCode < 400 &&
              (r.statusCode >= 300 ||
                /text\/html/i.test(r.headers["content-type"] || "")),
          );
        },
      )
      .on("error", () => ok(false));
  });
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
  let tail = "",
    exitCode;
  child.once("exit", (code, sig) => (exitCode = code ?? sig));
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
        probing = false,
        firstUp = 0;
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poller);
        signal?.removeEventListener("abort", onAbort);
        fn(val);
      };
      // The output may also name an API or a proxy target, and an API may take PORT first.
      const candidates = new Map();
      const probe = async () => {
        if (probing || settled) return;
        probing = true;
        try {
          await Promise.all(
            [...candidates.values()].map(async (c) => {
              if (c.up || !(await reachable(c.url))) return;
              c.up = true;
              firstUp ||= Date.now();
              servesPage(c.url).then((page) => {
                c.page = page;
                if (page) done(resolveReady, c.url);
              });
            }),
          );
        } finally {
          probing = false;
        }
        // No page yet: a slow first compile beats an address that already said no.
        if (firstUp && Date.now() - firstUp > 3000) {
          const up = [...candidates.values()].filter((c) => c.up);
          const best = up.findLast((c) => c.page === undefined) ?? up.at(-1);
          done(resolveReady, best.url);
        }
      };
      const consider = (url) => {
        if (!settled && !candidates.has(url.origin)) {
          candidates.set(url.origin, { url, up: false, page: undefined });
          probe();
        }
      };
      const onData = (chunk) => {
        append(chunk);
        for (const url of localUrls(tail)) consider(url);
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
      consider(new URL("http://127.0.0.1:" + port));
      const poller = setInterval(probe, 80);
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
    return {
      url,
      close,
      running: () => exitCode === undefined,
      output: () => stripAnsi(tail).trim().slice(-1500),
      onExit: (f) => {
        if (exitCode !== undefined) f(exitCode);
        else child.once("exit", (code, sig) => closing || f(code ?? sig));
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
