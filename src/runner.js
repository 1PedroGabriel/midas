import http from "node:http";
import net from "node:net";
import { existsSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { delimiter, dirname, join, resolve } from "node:path";
import { loopback, reachable } from "./local.js";

const keeper = join(import.meta.dirname, "keeper.js");

export function hasDevScript(pkg) {
  const scripts = pkg?.scripts;
  if (!scripts || typeof scripts !== "object") return null;
  for (const name of ["dev", "start", "start:dev", "serve"])
    if (scripts[name]) return name;
  return null;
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
function servesPage(url, timeoutMs = 0, signal) {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((ok) => {
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      ok(v);
    };
    const req = http
      .get(
        url,
        {
          headers: { Accept: "text/html" },
          agent: false,
          autoSelectFamilyAttemptTimeout: 50,
          ...(timeoutMs > 0 && { timeout: timeoutMs }),
        },
        (r) => {
          r.destroy();
          finish(
            r.statusCode < 400 &&
              (r.statusCode >= 300 ||
                /text\/html/i.test(r.headers["content-type"] || "")),
          );
        },
      )
      .on("error", () => finish(false));
    const onAbort = () => {
      req.destroy();
      finish(false);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    if (timeoutMs > 0)
      req.on("timeout", () => {
        req.destroy();
        finish(false);
      });
  });
}

// Fast parallel probe for an already-running local web server.
// Resolves as soon as the highest-priority responding port is determined and aborts slower probes.
export async function probeLocalWebServer(
  ports = [3000, 5173, 5174, 8000, 8080, 3001, 4000, 4200, 4321, 8081],
) {
  if (!ports.length) return null;
  const ac = new AbortController();
  const state = ports.map(() => undefined); // undefined = pending, null = miss, URL = hit
  return new Promise((resolve) => {
    let done = false;
    const finish = (winner) => {
      if (done) return;
      done = true;
      ac.abort();
      resolve(winner);
    };
    const check = () => {
      for (let i = 0; i < state.length; i++) {
        if (state[i] === undefined) return; // higher-priority port still in flight
        if (state[i]) return finish(state[i]);
      }
      finish(null);
    };
    ports.forEach((port, i) => {
      const url = new URL("http://127.0.0.1:" + port);
      servesPage(url, 350, ac.signal).then((up) => {
        state[i] = up ? url : null;
        if (!done) check();
      });
    });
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
        killer.once("close", () => {
          if (child.exitCode !== null || child.signalCode !== null) finish();
          else {
            const afterKill = setTimeout(finish, 250);
            afterKill.unref?.();
          }
        });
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
  // Detached: Windows would otherwise kill the keeper together with Midas.
  const run = (file, args = [], childEnv = env) => {
    const child = spawn(
      process.execPath,
      [keeper, JSON.stringify({ file, args, shell: !args.length })],
      { cwd: draftRoot, env: childEnv, detached: true, windowsHide: true },
    );
    child.stdin.on("error", () => {});
    return child;
  };
  if (command) return run(command);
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
    const rawCmd = pkg?.scripts?.[scriptName];
    if (
      typeof rawCmd === "string" &&
      rawCmd.trim() &&
      !pkg.scripts["pre" + scriptName] &&
      !pkg.scripts["post" + scriptName] &&
      !/npm_(?:package|lifecycle)_/i.test(rawCmd)
    ) {
      // Bypass npm-cli.js cold boot (~500-900ms) by running the script directly with .bin on PATH.
      const pathKey = Object.keys(env).find((k) => /^path$/i.test(k)) || "PATH";
      const bins = [
        join(draftRoot, "node_modules", ".bin"),
        join(projectRoot, "node_modules", ".bin"),
      ];
      const nextEnv = {
        ...env,
        [pathKey]: [...bins, env[pathKey] || ""]
          .filter(Boolean)
          .join(delimiter),
      };
      return run(rawCmd, [], nextEnv);
    }
    const npmCli = findNpmCli();
    if (npmCli) return run(process.execPath, [npmCli, "run", scriptName]);
    if (process.platform === "win32") return run("npm.cmd run " + scriptName);
    return run("npm", ["run", scriptName]);
  }
  if (process.platform === "win32") return run(pm + ".cmd run " + scriptName);
  return run(pm, ["run", scriptName]);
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
        reprobe = false,
        firstUp = 0;
      const probeAbort = new AbortController();
      const done = (fn, val) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poller);
        probeAbort.abort();
        signal?.removeEventListener("abort", onAbort);
        // Stop regex-scanning every dev server log chunk once startup has settled.
        child.stdout?.off("data", onData);
        child.stderr?.off("data", onData);
        child.stdout?.on("data", append);
        child.stderr?.on("data", append);
        candidates.clear();
        fn(val);
      };
      // The output may also name an API or a proxy target, and an API may take PORT first.
      const candidates = new Map();
      const probe = async () => {
        if (settled) return;
        if (probing) {
          reprobe = true;
          return;
        }
        probing = true;
        try {
          await Promise.all(
            [...candidates.values()].map(async (c) => {
              if (
                c.up ||
                !(await reachable(c.url, { signal: probeAbort.signal }))
              )
                return;
              c.up = true;
              firstUp ||= Date.now();
              servesPage(c.url, 0, probeAbort.signal).then((page) => {
                c.page = page;
                if (page) done(resolveReady, c.url);
              });
            }),
          );
        } finally {
          probing = false;
          if (reprobe && !settled) {
            reprobe = false;
            probe();
          }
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
      const poller = setInterval(probe, 40);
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
