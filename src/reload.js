import fs from "node:fs";
import { createHash } from "node:crypto";
import { basename, extname, resolve } from "node:path";
import { waitForUpstream } from "./local.js";

const ignoredWatchDirs = new Set([
  ".git",
  ".midas-drafts",
  "node_modules",
  "vendor",
  ".vite",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".turbo",
  ".parcel-cache",
  ".cache",
  ".astro",
  ".angular",
  "__pycache__",
  ".venv",
  "venv",
  "dist",
  "coverage",
  "build",
  "out",
  "storage",
  "sessions",
  "tmp",
  "temp",
  "logs",
  "var",
]);
const ignoredWatchFileNames = new Set([
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
  "composer.lock",
  "cargo.lock",
  "poetry.lock",
  ".ds_store",
  "thumbs.db",
]);
// Server-rendered template/backend files that JS HMR bundlers do not hot-reload.
export const isServerTemplate = (file) =>
  /\.(php|erb|py|rb|go|rs|java|cs|twig|jinja2?|hbs|ejs|pug|liquid|cshtml|razor|jsp)$/i.test(
    String(file || ""),
  );
const shouldIgnoreWatch = (filename) => {
  if (!filename) return true;
  const parts = String(filename).split(/[\\/]/).filter(Boolean);
  if (!parts.length) return true;
  if (parts.slice(0, -1).some((p) => p.startsWith(".") && p !== ".well-known"))
    return true;
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "bootstrap" && parts[i + 1] === "cache") return true;
  }
  const base = parts.at(-1);
  if (ignoredWatchFileNames.has(base.toLowerCase())) return true;
  // Written by the running app or tooling: reloading for them causes phantom loops.
  if (
    /\.(log|db|sqlite3?|tmp|pid|lock|cache|tsbuildinfo|swp|swo|pyc|pyo|bak|orig|sql|map)$|\.(?:d\.ts)$|\.gen\.[^.]+$|-(wal|shm|journal)$|\.hot-update\.(?:js|mjs|json)$|\.timestamp-\d+/i.test(
      base,
    ) ||
    base.endsWith("~")
  )
    return true;
  return parts.some((p) => ignoredWatchDirs.has(p));
};

// Tells the browser when to reload: watches files, counts revisions and streams them over SSE.
// With a live HMR socket it stays quiet unless that socket misses an edit.
export function createReloader({ upstream, watchRoot, hmrGraceMs, onChange }) {
  let rev = 0,
    revTimer,
    watcher,
    closed = false,
    hmrSockets = 0,
    sawUpgrade = false,
    lastHmrUpdateAt = 0,
    lastWatchAt = 0,
    hmrFallbackTimer = null,
    hmrFallbackTargetAt = 0,
    lastEmitKind = null,
    lastEmitFiles = null,
    lastEmitAt = 0,
    sinceFinish = null;
  const pendingWatch = new Set();
  const sseClients = new Set();
  const startedAt = Date.now();
  const seenFiles = new Map();
  const suppressReload = () =>
    Boolean(upstream && (hmrSockets > 0 || sawUpgrade));
  const cancelHmrFallback = () => {
    clearTimeout(hmrFallbackTimer);
    hmrFallbackTimer = null;
  };
  const scheduleHmrFallback = (sinceMs, graceMs = hmrGraceMs) => {
    if (!suppressReload()) return;
    const targetAt = Math.max(
      sinceMs || 0,
      lastWatchAt ? lastWatchAt - 150 : 0,
    );
    if (hmrSockets > 0 && lastHmrUpdateAt >= targetAt) {
      cancelHmrFallback();
      return;
    }
    hmrFallbackTargetAt = Math.max(hmrFallbackTargetAt, targetAt);
    clearTimeout(hmrFallbackTimer);
    const delay = hmrSockets > 0 ? graceMs : Math.min(graceMs, 250);
    hmrFallbackTimer = setTimeout(async () => {
      hmrFallbackTimer = null;
      const target = hmrFallbackTargetAt;
      hmrFallbackTargetAt = 0;
      if (upstream) await waitForUpstream(upstream, 1800);
      if (closed) return;
      if (hmrSockets > 0 && lastHmrUpdateAt >= target) return;
      emitRev("page", undefined, true);
    }, delay);
    hmrFallbackTimer.unref?.();
  };
  const emitRev = (kind, files, force = false) => {
    onChange();
    if (!force && suppressReload()) return;
    rev++;
    lastEmitKind = kind;
    lastEmitFiles = files?.length ? files : null;
    lastEmitAt = Date.now();
    const payload =
      "data: " +
      JSON.stringify({ rev, kind, ...(files?.length && { files }) }) +
      "\n\n";
    for (const client of sseClients) {
      try {
        client.write(payload);
      } catch {
        sseClients.delete(client);
      }
    }
  };
  const flushWatch = () => {
    clearTimeout(revTimer);
    revTimer = null;
    if (!pendingWatch.size) return false;
    const suppressed = suppressReload();
    // Saving a file also reports its folder, untouched metadata touches, or identical rewrites.
    const names = [...pendingWatch].filter((name) => {
      if (!name) return false;
      // When HMR is active, skip hashing/reading non-template files since emitRev would suppress them anyway.
      if (suppressed && !isServerTemplate(name)) return false;
      try {
        const abs = resolve(watchRoot, name);
        const st = fs.statSync(abs, { throwIfNoEntry: false });
        if (!st?.isFile()) return false;
        if (st.mtimeMs < startedAt - 1000) return false;
        const prev = seenFiles.get(abs);
        if (prev && prev.mtimeMs === st.mtimeMs && prev.size === st.size)
          return false;
        const sig =
          st.size <= 262144
            ? createHash("sha256").update(fs.readFileSync(abs)).digest("hex")
            : st.mtimeMs + ":" + st.size;
        if (prev?.sig === sig) {
          prev.mtimeMs = st.mtimeMs;
          prev.size = st.size;
          return false;
        }
        seenFiles.delete(abs);
        seenFiles.set(abs, { mtimeMs: st.mtimeMs, size: st.size, sig });
        if (seenFiles.size > 500)
          seenFiles.delete(seenFiles.keys().next().value);
        return true;
      } catch {
        return false;
      }
    });
    pendingWatch.clear();
    // macOS can report those alone. A real deletion shows on the reload at finish_request.
    if (!names.length) return false;
    lastWatchAt = Date.now();
    const cssOnly = names.every(
      (name) => extname(name).toLowerCase() === ".css",
    );
    const hasServerTemplate =
      !cssOnly && names.some((name) => isServerTemplate(name));
    if (sinceFinish !== "page") sinceFinish = cssOnly ? "css" : "page";
    const files = cssOnly
      ? [...new Set(names.filter(Boolean).map((n) => basename(n)))]
      : undefined;
    emitRev(cssOnly ? "css" : "page", files, hasServerTemplate);
    return true;
  };
  const ensureFresh = (sinceMs, graceMs = hmrGraceMs) => {
    if (!suppressReload()) {
      if (upstream) {
        waitForUpstream(upstream, 1800).then(() => {
          if (!closed) bumpRev();
        });
      } else {
        bumpRev();
      }
      return;
    }
    scheduleHmrFallback(sinceMs, graceMs);
  };
  const bumpRev = (kind, force = false) => {
    if (!force && suppressReload()) return;
    if (!kind) {
      const flushed = flushWatch(),
        seen = sinceFinish;
      sinceFinish = null;
      if (flushed) return;
      // Files served from disk already reached the browser; a dev server may still have been rebuilding.
      if (seen && !upstream) return;
      if (seen === "css" && Date.now() - lastEmitAt < 2000) return;
      emitRev("page", undefined, force);
      return;
    }
    clearTimeout(revTimer);
    revTimer = null;
    pendingWatch.clear();
    emitRev(kind, undefined, force);
  };
  const heartbeat = setInterval(() => {
    for (const client of sseClients) {
      try {
        client.write(": ping\n\n");
      } catch {
        sseClients.delete(client);
      }
    }
  }, 15000);
  heartbeat.unref?.();
  if (watchRoot)
    watcher = fs
      .watch(watchRoot, { recursive: true }, (_, filename) => {
        if (!filename || shouldIgnoreWatch(filename)) return;
        onChange();
        // The app may store data in these. An agent's edit to one shows at finish_request.
        if (upstream && /\.(json|jsonl|ndjson|csv|txt)$/i.test(filename ?? ""))
          return;
        lastWatchAt = Date.now();
        pendingWatch.add(String(filename));
        clearTimeout(revTimer);
        revTimer = setTimeout(flushWatch, 100);
        revTimer.unref?.();
      })
      .on("error", () => {});
  return {
    bumpRev,
    ensureFresh,
    lastWatchAt: () => lastWatchAt,
    // The poll learns of new revisions from these when the page holds no stream.
    stamp(res) {
      res.setHeader("X-Midas-Rev", String(rev));
      res.setHeader("X-Midas-Kind", lastEmitKind || "page");
      if (lastEmitFiles?.length)
        res.setHeader("X-Midas-Files", lastEmitFiles.join(","));
    },
    stream(req, res) {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders?.();
      res.write(": connected\n\n");
      // Always send baseline rev so the client initializes lastRev even when HMR is active
      // (otherwise the first forced server-template reload would be swallowed as initial rev).
      res.write("data: " + JSON.stringify({ rev, kind: "page" }) + "\n\n");
      sseClients.add(res);
      const drop = () => sseClients.delete(res);
      req.once("close", drop);
      res.once("close", drop);
    },
    hmrOpened() {
      sawUpgrade = true;
      hmrSockets++;
    },
    hmrClosed: () => hmrSockets--,
    hmrUpdated() {
      lastHmrUpdateAt = Date.now();
      if (
        hmrFallbackTimer &&
        hmrSockets > 0 &&
        lastHmrUpdateAt >= hmrFallbackTargetAt
      ) {
        cancelHmrFallback();
        hmrFallbackTargetAt = 0;
      }
    },
    close() {
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(revTimer);
      cancelHmrFallback();
      for (const client of sseClients) {
        try {
          client.end();
        } catch {}
      }
      sseClients.clear();
      watcher?.close();
    },
  };
}
