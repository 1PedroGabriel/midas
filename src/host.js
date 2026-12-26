import http from "node:http";
import { Transform } from "node:stream";
import net from "node:net";
import zlib from "node:zlib";
import { promisify } from "node:util";
import fs from "node:fs";
const decoders = {
  gzip: promisify(zlib.gunzip),
  br: promisify(zlib.brotliDecompress),
  deflate: promisify(zlib.inflate),
};
import { spawn } from "node:child_process";
import { isUtf8 } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import { basename, resolve, sep, extname, relative } from "node:path";
import { instrumentHtml } from "./instrument.js";
import {
  gazeStatus,
  ensureGazeModels,
  readGazeAsset,
  readGazeProfile,
  writeGazeProfile,
  deleteGazeProfile,
} from "./gaze-models.js";
import { createTranscriber } from "./transcribe.js";
import { renderVisionPage } from "./vision.js";

const overlayPath = "/__midas/overlay.js";
const earlyPath = "/__midas/early.js";
const eventsPath = "/__midas/events";
const gazeStatusPath = "/__midas/gaze/status";
const gazeSetupPath = "/__midas/gaze/setup";
const gazeProfilePath = "/__midas/gaze/profile";
const gazeMathPath = "/__midas/gaze/math.js";
const gazePreprocessPath = "/__midas/gaze/preprocess.js";
const gazeAssetsPrefix = "/__midas/gaze/assets/";
const visionPath = "/__midas/vision";
const transcribePath = "/__midas/transcribe";
const scriptCache = new Map();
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
]);
const ignoredWatchRootDirs = new Set([
  "dist",
  "coverage",
  "build",
  "out",
  "storage",
  "tmp",
  "logs",
  "var",
]);
// Server-rendered template/backend files that JS HMR bundlers do not hot-reload.
export const isServerTemplate = (file) =>
  /\.(php|erb|py|rb|go|rs|java|cs|twig|jinja2?|hbs|ejs|pug|liquid|cshtml|razor|jsp)$/i.test(
    String(file || ""),
  );
const shouldIgnoreWatch = (filename) => {
  if (!filename) return false;
  const parts = String(filename).split(/[\\/]/).filter(Boolean);
  if (!parts.length) return true;
  if (ignoredWatchRootDirs.has(parts[0])) return true;
  if (parts[0] === "bootstrap" && parts[1] === "cache") return true;
  if (parts.slice(0, -1).some((p) => p.startsWith(".") && p !== ".well-known"))
    return true;
  const base = parts.at(-1);
  // Written by the running app: reloading for them would make it write again.
  if (
    /\.(log|db|sqlite3?|tmp|pid|lock|cache|tsbuildinfo|swp|swo|pyc|pyo|bak|orig)$|-(wal|shm|journal)$|\.hot-update\.(?:js|mjs|json)$|\.timestamp-\d+/i.test(
      base,
    ) ||
    base.endsWith("~")
  )
    return true;
  return parts.some((p) => ignoredWatchDirs.has(p));
};
function sameToken(header, token) {
  if (typeof header !== "string") return false;
  const a = Buffer.from(header);
  const b = Buffer.from("Bearer " + token);
  return a.length === b.length && timingSafeEqual(a, b);
}
const scriptTag = (src, nonce, mod) =>
  "<script" +
  (mod ? ' type="module"' : "") +
  ' src="' +
  src +
  '"' +
  (nonce ? ' nonce="' + nonce + '"' : "") +
  "></script>";
const earlyTag = (nonce) => scriptTag(earlyPath, nonce, false);
const overlayTag = (nonce) => scriptTag(overlayPath, nonce, true);
// Proxy sits on http://127.0.0.1:<port>, so cookies scoped to localhost/tunnel domains would be dropped.
function rewriteCookie(value) {
  const name = String(value).split("=", 1)[0].trim();
  const keepSecure = /^__(?:host|secure)-/i.test(name);
  let strippedSecure = false;
  const parts = String(value)
    .split(";")
    .filter((part, i) => {
      if (i === 0) return true;
      const attr = part.trim().toLowerCase();
      if (attr.startsWith("domain=")) return false;
      if (!keepSecure && attr === "secure") {
        strippedSecure = true;
        return false;
      }
      return true;
    });
  // Browsers silently reject SameSite=None cookies over plain HTTP once Secure is stripped.
  if (strippedSecure) {
    return parts
      .map((part, i) =>
        i > 0 && /^samesite\s*=\s*none$/i.test(part.trim())
          ? " SameSite=Lax"
          : part,
      )
      .join(";");
  }
  return parts.join(";");
}
// Keep the app's CSP intact while allowing Midas's own same-origin overlay on http://127.0.0.1.
function adaptCspPolicy(policy) {
  const dirs = policy
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);
  const findNonce = (re) =>
    dirs.find((d) => re.test(d))?.match(/'nonce-([A-Za-z0-9+/=_-]+)'/i)?.[1] ||
    "";
  const nonce =
    findNonce(/^script-src-elem\b/i) ||
    findNonce(/^script-src\b/i) ||
    findNonce(/^default-src\b/i);
  const allow = (dir, tokens) => {
    let out = dir.replace(/\s+'none'(?=\s|$)/gi, "");
    for (const token of tokens)
      if (!out.toLowerCase().includes(token)) out += " " + token;
    return out;
  };
  let hasScript = false,
    hasStyle = false,
    hasConnect = false,
    defaultDir = "";
  const out = [];
  for (let d of dirs) {
    if (/^upgrade-insecure-requests\b/i.test(d)) continue;
    if (/^default-src\b/i.test(d)) defaultDir = d;
    if (/^script-src(?:-elem)?\b/i.test(d)) {
      hasScript = true;
      if (!nonce) d = allow(d, ["'self'"]);
      if (/^script-src\b/i.test(d)) d = allow(d, ["'wasm-unsafe-eval'"]);
    } else if (/^connect-src\b/i.test(d)) {
      hasConnect = true;
      d = allow(d, ["'self'"]);
    } else if (/^style-src(?:-elem)?\b/i.test(d)) {
      hasStyle = true;
      d = allow(d, ["'self'", "'unsafe-inline'"]);
    }
    out.push(d);
  }
  if (defaultDir) {
    const low = defaultDir.toLowerCase();
    const base = defaultDir.replace(/^default-src\b/i, "").trim();
    if (!hasScript && !nonce && !low.includes("'self'"))
      out.push(allow("script-src " + base, ["'self'"]));
    if (!hasConnect && !low.includes("'self'"))
      out.push(allow("connect-src " + base, ["'self'"]));
    if (
      !hasStyle &&
      (!low.includes("'self'") || !low.includes("'unsafe-inline'"))
    )
      out.push(allow("style-src " + base, ["'self'", "'unsafe-inline'"]));
  }
  return { policy: out.join("; "), nonce };
}
function adaptCsp(header) {
  if (!header) return { header, nonce: "" };
  const policies = (Array.isArray(header) ? header : [header])
    .flatMap((h) => String(h).split(","))
    .map((p) => p.trim())
    .filter(Boolean)
    .map(adaptCspPolicy);
  return {
    header: policies
      .map((p) => p.policy)
      .filter(Boolean)
      .join(", "),
    nonce: policies.find((p) => p.nonce)?.nonce || "",
  };
}
const types = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
};

const docPattern =
  /<!--[\s\S]*?-->|<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>|(<!doctype\s+html\b|<(?:html|head|body)(?=[\s>/]))/gi;
export function isFullDocument(html) {
  docPattern.lastIndex = 0;
  for (const m of html.matchAll(docPattern)) if (m[2]) return true;
  return false;
}

export function inject(html, nonce = "") {
  let at = -1;
  for (const m of html.matchAll(
    /<!--[\s\S]*?-->|<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>|<\/body(?=\s*>)/gi,
  ))
    if (m[0][1] === "/") at = m.index;
  if (at < 0) at = html.length;
  const start = Math.min(headStart(html), at);
  return (
    html.slice(0, start) +
    earlyTag(nonce) +
    html.slice(start, at) +
    overlayTag(nonce) +
    html.slice(at)
  );
}
// Right after <head>, or after the doctype and <html> of a page without one.
function headStart(html) {
  let at = 0;
  for (const m of html.matchAll(docPattern)) {
    if (!m[2]) continue;
    const end = /(?:"[^"]*"|'[^']*'|[^"'>])*>/y;
    end.lastIndex = m.index;
    if (/^<body/i.test(m[2]) || !end.test(html)) break;
    at = end.lastIndex;
    if (/^<head/i.test(m[2])) break;
  }
  return at;
}
// Adds the scripts to a page while it streams, so the app's loading states still show.
// Works on latin1 text, which keeps every byte whatever the page's encoding.
function injectStream(nonce = "") {
  const early = earlyTag(nonce),
    overlay = overlayTag(nonce);
  let text = "",
    started = false;
  // What may be the page's last "</body>" is held back, but not one inside a script.
  const tailRe =
    /<(?:\/(?:b(?:o(?:d(?:y\s*(?:>\s*(?:<[^>]*>?\s*)?)?)?)?)?)?)?$/i;
  const release = () => {
    const start = Math.max(0, text.length - 512);
    const rel = text.slice(start).search(tailRe);
    const upTo = rel < 0 ? text.length : start + rel;
    const out = text.slice(0, upTo);
    text = text.slice(upTo);
    return Buffer.from(out, "latin1");
  };
  return new Transform({
    transform(chunk, _, done) {
      text += chunk.toString("latin1");
      if (!started) {
        const at = headStart(text),
          rest = text.slice(at).replace(/^(?:\s|<!--[\s\S]*?-->)+/, "");
        // Known once <head> has passed, or another tag shows that there is none.
        started =
          isFullDocument(text) &&
          (/<head(?:\s[^>]*)?>$/i.test(text.slice(0, at)) ||
            /^<(?!html|head)[a-z][^>]*>/i.test(rest));
        if (!started) return done();
        text = text.slice(0, at) + early + text.slice(at);
      }
      done(null, release());
    },
    flush(done) {
      if (!started) text = isFullDocument(text) ? inject(text, nonce) : text;
      else if (/^<\/body\s*>\s*(?:<\/html\s*>\s*)?$/i.test(text))
        text = overlay + text;
      else text += overlay;
      done(null, Buffer.from(text, "latin1"));
    },
  });
}
// Pages in another encoding pass through byte by byte.
const encodingOf = (body) => (isUtf8(body) ? "utf8" : "latin1");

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

const loopbackNames = ["localhost", "127.0.0.1", "[::1]"];
const bare = (u) => u.hostname.replace(/^\[|\]$/g, "");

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

async function waitForUpstream(u, maxMs = 1800) {
  if (await reachable(u)) return true;
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 120));
    if (await reachable(u)) return true;
  }
  return false;
}

const hmrIgnoreTypes = new Set([
  "connected",
  "ping",
  "pong",
  "heartbeat",
  "keepalive",
  "still-ok",
  "sync",
]);

function isHmrUpdatePayload(buf) {
  if (!buf?.length) return false;
  let text = buf
    .subarray(0, buf.length <= 4096 ? buf.length : 512)
    .toString("utf8")
    .trim();
  if (!text) return false;
  if (
    text === "o" ||
    text === "h" ||
    /^(?:ping|pong|heartbeat|keepalive)$/i.test(text)
  )
    return false;
  if (text.startsWith("a[")) {
    try {
      const arr = JSON.parse(text.slice(1));
      if (Array.isArray(arr) && arr.length === 1 && typeof arr[0] === "string")
        text = arr[0].trim();
    } catch {}
  }
  if (!text) return false;
  if (text.startsWith("{") && buf.length <= 4096) {
    try {
      const msg = JSON.parse(text);
      const kind = String(msg?.type || msg?.event || msg?.action || "")
        .trim()
        .toLowerCase();
      if (hmrIgnoreTypes.has(kind)) return false;
    } catch {}
  }
  return true;
}

function createHmrSniffer(onUpgrade, onUpdate) {
  let upgraded = false;
  let dead = false;
  let buf = Buffer.alloc(0);
  const consumeFrames = () => {
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (masked) {
        if (buf.length < offset + 4) return;
        offset += 4;
      }
      if (!Number.isFinite(len) || len > 8 * 1024 * 1024) {
        dead = true;
        buf = Buffer.alloc(0);
        return;
      }
      if (buf.length < offset + len) return;
      if (opcode === 0x1 || opcode === 0x2) {
        let payload = buf.subarray(offset, offset + len);
        if (masked) {
          const sampleLen = Math.min(len, 4096);
          const unmasked = Buffer.allocUnsafe(sampleLen);
          const maskOff = offset - 4;
          for (let i = 0; i < sampleLen; i++)
            unmasked[i] = payload[i] ^ buf[maskOff + (i & 3)];
          payload = unmasked;
        }
        if (isHmrUpdatePayload(payload)) onUpdate();
      }
      buf = buf.subarray(offset + len);
    }
  };
  return (chunk) => {
    if (dead || !chunk?.length) return;
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    if (!upgraded) {
      const end = buf.indexOf("\r\n\r\n");
      if (end < 0) {
        if (buf.length > 4096) {
          dead = true;
          buf = Buffer.alloc(0);
        }
        return;
      }
      const header = buf.subarray(0, end).toString("latin1");
      if (!/^HTTP\/1\.\d 101\b/.test(header)) {
        dead = true;
        buf = Buffer.alloc(0);
        return;
      }
      upgraded = true;
      buf = buf.subarray(end + 4);
      onUpgrade();
    }
    if (buf.length) consumeFrames();
  };
}

// One local origin for overlay, bridge and app: either a reverse proxy in front of any dev server or a static file server.
export async function createHost({
  queue,
  token,
  upstream,
  root,
  watchRoot = root,
  onResponse,
  hmrGraceMs = 650,
}) {
  const bridge = queue.middleware(token);
  const transcriber = createTranscriber();
  let rev = 0,
    revTimer,
    watcher,
    expectedHost,
    expectedOrigin,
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
  const htmlCache = new Map();
  const suppressReload = () =>
    Boolean(upstream && (hmrSockets > 0 || sawUpgrade));
  const cancelHmrFallback = () => {
    clearTimeout(hmrFallbackTimer);
    hmrFallbackTimer = null;
  };
  const scheduleHmrFallback = (sinceMs, graceMs = hmrGraceMs) => {
    if (!suppressReload()) return;
    const targetAt = Math.max(sinceMs || 0, lastWatchAt ? lastWatchAt - 150 : 0);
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
    htmlCache.clear();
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
    // Saving a file also reports its folder and any temp file already renamed away.
    const names = [...pendingWatch].filter((name) => {
      try {
        return !name || fs.statSync(resolve(watchRoot, name)).isFile();
      } catch {}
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
        if (shouldIgnoreWatch(filename)) return;
        htmlCache.clear();
        // The app may store data in these. An agent's edit to one shows at finish_request.
        if (upstream && /\.(json|jsonl|ndjson|csv|txt)$/i.test(filename ?? ""))
          return;
        lastWatchAt = Date.now();
        pendingWatch.add(filename ? String(filename) : "");
        clearTimeout(revTimer);
        revTimer = setTimeout(flushWatch, 100);
        revTimer.unref?.();
      })
      .on("error", () => {});
  const allowedHost = (req) => req.headers.host === expectedHost;
  const allowedOrigin = (req, requireOrigin) => {
    const origin = req.headers.origin;
    if (origin === undefined) return !requireOrigin;
    return origin === expectedOrigin;
  };
  const scriptEntry = (url) => {
    const fileUrl = new URL(url, import.meta.url);
    const st = fs.statSync(fileUrl);
    const cached = scriptCache.get(url);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size)
      return cached.entry;
    const body = fs.readFileSync(fileUrl);
    const gz = zlib.gzipSync(body, { level: 6 });
    const hash = createHash("sha256")
      .update(body)
      .digest("base64url")
      .slice(0, 16);
    const entry = { body, gz, etag: `"${hash}"`, gzEtag: `"${hash}-gz"` };
    scriptCache.set(url, { mtimeMs: st.mtimeMs, size: st.size, entry });
    return entry;
  };
  const scripts = {
    [overlayPath]: scriptEntry("./overlay.js"),
    [earlyPath]: scriptEntry("./early.js"),
    [gazeMathPath]: scriptEntry("./gaze-math.js"),
    [gazePreprocessPath]: scriptEntry("./gaze-preprocess.js"),
  };
  const proxyAgent = upstream
    ? new http.Agent({
        keepAlive: true,
        maxSockets: 64,
        keepAliveMsecs: 1000,
        autoSelectFamilyAttemptTimeout: 50,
      })
    : null;
  const realRoot = root ? fs.realpathSync(root) : null;
  const rootPrefix =
    realRoot && (realRoot.endsWith(sep) ? realRoot : realRoot + sep);
  // A failing request must never take down the MCP process that owns the host.
  const server = http.createServer((req, res) => {
    try {
      if (!allowedHost(req)) return res.writeHead(403).end("Forbidden");
      if (Object.hasOwn(scripts, req.url)) {
        if (req.method !== "GET" && req.method !== "HEAD")
          return res.writeHead(405, { Allow: "GET, HEAD" }).end();
        const entry = scripts[req.url];
        const useGz = /\bgzip\b/i.test(req.headers["accept-encoding"] || "");
        const etag = useGz ? entry.gzEtag : entry.etag;
        if (req.headers["if-none-match"] === etag)
          return res
            .writeHead(304, {
              ETag: etag,
              "Cache-Control": "no-cache",
              Vary: "Accept-Encoding",
            })
            .end();
        const payload = useGz ? entry.gz : entry.body;
        return res
          .writeHead(200, {
            "Content-Type": "text/javascript; charset=utf-8",
            "Cache-Control": "no-cache",
            ETag: etag,
            Vary: "Accept-Encoding",
            ...(useGz && { "Content-Encoding": "gzip" }),
          })
          .end(req.method === "HEAD" ? undefined : payload);
      }
      if (req.url === gazeProfilePath) {
        if (req.method === "GET") {
          if (
            !allowedOrigin(req, false) ||
            !sameToken(req.headers.authorization, token)
          )
            return res.writeHead(403).end("Forbidden");
          return res
            .writeHead(200, {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            })
            .end(JSON.stringify({ profile: readGazeProfile() }));
        }
        if (req.method === "POST") {
          if (
            !allowedOrigin(req, true) ||
            !sameToken(req.headers.authorization, token)
          )
            return res.writeHead(403).end("Forbidden");
          const maxProfile = 512 * 1024;
          const chunks = [];
          let size = 0,
            tooBig = false;
          req.on("data", (c) => {
            if (tooBig) return;
            if ((size += c.length) > maxProfile) {
              tooBig = true;
              res
                .writeHead(413, {
                  "Content-Type": "application/json; charset=utf-8",
                  Connection: "close",
                })
                .end(JSON.stringify({ error: "Profile payload too large" }));
              res.once("finish", () => req.destroy());
              return;
            }
            chunks.push(c);
          });
          req.on("end", () => {
            if (tooBig || res.writableEnded) return;
            try {
              const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              const saved = writeGazeProfile(data);
              res
                .writeHead(200, {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "no-store",
                })
                .end(JSON.stringify(saved));
            } catch (err) {
              res
                .writeHead(400, {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "no-store",
                })
                .end(JSON.stringify({ error: String(err?.message || err) }));
            }
          });
          return;
        }
        if (req.method === "DELETE") {
          if (
            !allowedOrigin(req, true) ||
            !sameToken(req.headers.authorization, token)
          )
            return res.writeHead(403).end("Forbidden");
          return res
            .writeHead(200, {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
            })
            .end(JSON.stringify(deleteGazeProfile()));
        }
        return res.writeHead(405, { Allow: "GET, POST, DELETE" }).end();
      }
      if (req.url.split("?")[0] === visionPath) {
        if (req.method !== "GET" && req.method !== "HEAD")
          return res.writeHead(405, { Allow: "GET, HEAD" }).end();
        const { html, nonce } = renderVisionPage({
          hasApp: Boolean(upstream || root),
          acceptLanguage: req.headers["accept-language"] || "",
        });
        const body = Buffer.from(html, "utf8");
        return res
          .writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Length": body.length,
            "Cache-Control": "no-store",
            "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}' 'self' 'wasm-unsafe-eval'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data: blob:; worker-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'`,
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
          })
          .end(req.method === "HEAD" ? undefined : body);
      }
      if (req.url === gazeStatusPath) {
        if (req.method !== "GET")
          return res.writeHead(405, { Allow: "GET" }).end();
        if (
          !allowedOrigin(req, false) ||
          !sameToken(req.headers.authorization, token)
        )
          return res.writeHead(403).end("Forbidden");
        return res
          .writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          })
          .end(JSON.stringify(gazeStatus()));
      }
      if (req.url === gazeSetupPath) {
        if (req.method !== "POST")
          return res.writeHead(405, { Allow: "POST" }).end();
        if (
          !allowedOrigin(req, true) ||
          !sameToken(req.headers.authorization, token)
        )
          return res.writeHead(403).end("Forbidden");
        return ensureGazeModels()
          .then((status) => {
            if (!res.writableEnded)
              res
                .writeHead(200, {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "no-store",
                })
                .end(JSON.stringify(status));
          })
          .catch((err) => {
            if (!res.writableEnded)
              res
                .writeHead(502, {
                  "Content-Type": "application/json; charset=utf-8",
                  "Cache-Control": "no-store",
                })
                .end(JSON.stringify({ error: String(err?.message || err) }));
          });
      }
      if (req.url.startsWith(gazeAssetsPrefix)) {
        if (req.method !== "GET" && req.method !== "HEAD")
          return res.writeHead(405, { Allow: "GET, HEAD" }).end();
        const rel = req.url.slice(gazeAssetsPrefix.length).split("?")[0];
        const asset = readGazeAsset(rel);
        if (!asset) return res.writeHead(404).end("Not found");
        const headers = {
          "Content-Type": asset.type,
          "Content-Length": asset.size,
          "Cache-Control": "public, max-age=86400",
        };
        if (req.method === "HEAD") return res.writeHead(200, headers).end();
        res.writeHead(200, headers);
        const stream = fs.createReadStream(asset.path);
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        return stream.pipe(res);
      }
      if (req.url === transcribePath) {
        if (req.method !== "POST")
          return res.writeHead(405, { Allow: "POST" }).end();
        if (
          !allowedOrigin(req, true) ||
          !sameToken(req.headers.authorization, token)
        )
          return res.writeHead(403).end("Forbidden");
        const maxAudio = 10 * 1024 * 1024;
        const chunks = [];
        let size = 0,
          tooBig = false;
        req.on("data", (c) => {
          if (tooBig) return;
          if ((size += c.length) > maxAudio) {
            tooBig = true;
            res
              .writeHead(413, {
                "Content-Type": "application/json; charset=utf-8",
                Connection: "close",
              })
              .end(JSON.stringify({ error: "Audio payload too large" }));
            res.once("finish", () => req.destroy());
            return;
          }
          chunks.push(c);
        });
        req.on("end", async () => {
          if (tooBig || res.writableEnded) return;
          try {
            const out = await transcriber.transcribe(
              Buffer.concat(chunks),
              req.headers["content-type"] || "audio/webm",
              req.headers["x-midas-lang"] || "",
            );
            const code = out?.error
              ? transcriber.available()
                ? 400
                : 501
              : 200;
            res
              .writeHead(code, {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store",
              })
              .end(JSON.stringify(out));
          } catch (err) {
            if (!res.writableEnded)
              res
                .writeHead(500, {
                  "Content-Type": "application/json; charset=utf-8",
                })
                .end(JSON.stringify({ error: String(err?.message || err) }));
          }
        });
        return;
      }
      if (req.url === eventsPath) {
        if (req.method !== "GET")
          return res.writeHead(405, { Allow: "GET" }).end();
        if (
          !allowedOrigin(req, false) ||
          !sameToken(req.headers.authorization, token)
        )
          return res.writeHead(403).end("Forbidden");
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
        return;
      }
      res.setHeader("X-Midas-Rev", String(rev));
      res.setHeader("X-Midas-Kind", lastEmitKind || "page");
      if (lastEmitFiles?.length)
        res.setHeader("X-Midas-Files", lastEmitFiles.join(","));
      bridge(req, res, () => {
        res.once("finish", () =>
          onResponse?.(req.method, req.url, res.statusCode, res.problem),
        );
        // The bridge is async, so the catch below does not see these.
        try {
          if (upstream) forward(req, res);
          else serve(req, res);
        } catch {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        }
      });
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  function headers(req) {
    const h = { ...req.headers, host: upstream.host };
    if (h.origin && h.origin !== "null") h.origin = upstream.origin;
    if (h.referer)
      try {
        const ref = new URL(h.referer);
        h.referer = upstream.origin + ref.pathname + ref.search;
      } catch {
        delete h.referer;
      }
    return h;
  }
  function forward(req, res) {
    const safe = req.method === "GET" || req.method === "HEAD";
    // Under "Referrer-Policy: no-referrer" the app's own forms send Origin: null.
    const ownForm =
      req.headers.origin === "null" &&
      req.headers["sec-fetch-site"] === "same-origin";
    if (!allowedHost(req) || !(ownForm || allowedOrigin(req, !safe)))
      return res.writeHead(403).end("Forbidden");
    const maxHtml = 16 * 1024 * 1024;
    const up = http.request(
      upstream.origin + req.url,
      {
        method: req.method,
        agent: proxyAgent,
        headers: { ...headers(req), "accept-encoding": "identity" },
      },
      (r) => {
        const h = { ...r.headers };
        delete h["strict-transport-security"];
        delete h["permissions-policy"];
        if (h["set-cookie"])
          h["set-cookie"] = Array.isArray(h["set-cookie"])
            ? h["set-cookie"].map(rewriteCookie)
            : rewriteCookie(h["set-cookie"]);
        if (h.location && /^(?:https?:)?\/\//i.test(h.location))
          try {
            const loc = new URL(h.location, upstream);
            if (
              loc.protocol === "http:" &&
              loc.port === upstream.port &&
              loopbackNames.includes(loc.hostname)
            )
              h.location = loc.pathname + loc.search + loc.hash;
            else if (r.statusCode >= 300 && r.statusCode < 400)
              res.problem = "redirect leaves local proxy to " + loc.origin;
          } catch {}
        const ct = h["content-type"] || "";
        // Cut off by the dev server: end the browser's request too.
        r.on("error", () => res.destroy());
        // The start of a failed response usually names the cause.
        if (r.statusCode >= 500 && /json|text\/plain/i.test(ct)) {
          res.problem = "";
          r.on("data", (c) => {
            if (res.problem.length < 400)
              res.problem = (res.problem + c.toString("utf8")).slice(0, 400);
          });
        }
        const charset = ct
          .match(/;\s*charset\s*=\s*"?([^";\s]+)"?/i)?.[1]
          ?.toLowerCase();
        const injectableCharset =
          !charset ||
          charset === "utf-8" ||
          charset === "utf8" ||
          charset === "us-ascii" ||
          charset === "ascii";
        if (
          req.method === "HEAD" ||
          [204, 304].includes(r.statusCode) ||
          !/text\/html/i.test(ct) ||
          !injectableCharset
        ) {
          res.writeHead(r.statusCode, h);
          // An event stream may stay quiet for long after its headers.
          res.flushHeaders();
          return r.pipe(res);
        }
        let cspNonce = "";
        if (h["content-security-policy"]) {
          const adapted = adaptCsp(h["content-security-policy"]);
          cspNonce = adapted.nonce;
          if (adapted.header) h["content-security-policy"] = adapted.header;
          else delete h["content-security-policy"];
        }
        if (!h["content-encoding"]) {
          delete h["content-length"];
          delete h["transfer-encoding"];
          res.writeHead(r.statusCode, h);
          return r.pipe(injectStream(cspNonce)).pipe(res);
        }
        const chunks = [];
        let size = 0;
        r.on("data", (c) => {
          if ((size += c.length) > maxHtml) {
            r.destroy();
            if (!res.headersSent) res.writeHead(502);
            res.end("HTML response too large");
            return;
          }
          chunks.push(c);
        });
        r.on("end", async () => {
          if (res.writableEnded) return;
          const raw = Buffer.concat(chunks);
          let body = raw;
          const encoding = (h["content-encoding"] || "").trim().toLowerCase();
          const decode = decoders[encoding];
          try {
            if (decode) body = await decode(raw);
          } catch {
            delete h["content-encoding"];
            delete h["content-length"];
            delete h["transfer-encoding"];
            if (!res.writableEnded) {
              res.writeHead(r.statusCode, h);
              res.end(raw);
            }
            return;
          }
          if (res.writableEnded) return;
          delete h["content-encoding"];
          delete h["content-length"];
          delete h["transfer-encoding"];
          const encoding8 = encodingOf(body),
            text = body.toString(encoding8);
          res
            .writeHead(r.statusCode, h)
            .end(
              isFullDocument(text)
                ? Buffer.from(inject(text, cspNonce), encoding8)
                : body,
            );
        });
      },
    );
    up.on("error", () => {
      res.problem = "dev server unavailable at " + upstream.origin;
      if (!res.headersSent) res.writeHead(502);
      res.end("Dev server unavailable at " + upstream.origin);
    });
    res.on("close", () => {
      if (!res.writableEnded) up.destroy();
    });
    req.on("error", () => up.destroy());
    req.pipe(up);
  }
  function serve(req, res) {
    if (!root) return res.writeHead(404).end();
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return res.writeHead(400).end();
    }
    let file = resolve(root, "." + path);
    const parts = path.split(/[\\/]/).filter(Boolean);
    if (
      (file !== root && !file.startsWith(root + sep)) ||
      path.includes("\\") ||
      parts.some(
        (p, i) => p.startsWith(".") && !(i === 0 && p === ".well-known"),
      )
    )
      return res.writeHead(404).end();
    let st = fs.statSync(file, { throwIfNoEntry: false });
    if (st?.isDirectory()) {
      // Without the slash, the page's relative links would miss the folder.
      if (!path.endsWith("/")) {
        const { pathname, search } = new URL(req.url, "http://x");
        return res.writeHead(302, { Location: pathname + "/" + search }).end();
      }
      const htmlIndex = resolve(file, "index.html");
      const htmlSt = fs.statSync(htmlIndex, { throwIfNoEntry: false });
      if (htmlSt?.isFile()) {
        file = htmlIndex;
        st = htmlSt;
      } else {
        file = resolve(file, "index.htm");
        st = fs.statSync(file, { throwIfNoEntry: false });
      }
    }
    if (!st?.isFile()) return res.writeHead(404).end("Not found");
    const realFile = fs.realpathSync(file);
    if (realFile !== realRoot && !realFile.startsWith(rootPrefix))
      return res.writeHead(404).end();
    const ext = extname(realFile).toLowerCase();
    let type = types[ext];
    if (ext === ".html" || ext === ".htm") {
      let body;
      const hit = htmlCache.get(realFile);
      if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
        type = hit.type;
        body = hit.body;
      } else {
        const raw = fs.readFileSync(realFile);
        const encoding = encodingOf(raw);
        if (encoding !== "utf8") type = "text/html";
        body = Buffer.from(
          inject(
            instrumentHtml(
              raw.toString(encoding),
              relative(realRoot, realFile).replaceAll("\\", "/"),
            ),
          ),
          encoding,
        );
        htmlCache.delete(realFile);
        htmlCache.set(realFile, {
          mtimeMs: st.mtimeMs,
          size: st.size,
          type,
          body,
        });
        if (htmlCache.size > 32)
          htmlCache.delete(htmlCache.keys().next().value);
      }
      return res
        .writeHead(200, {
          "Content-Type": type || "text/html; charset=utf-8",
          "Content-Length": body.length,
          "Cache-Control": "no-store",
        })
        .end(req.method === "HEAD" ? undefined : body);
    }
    const headers = {
      "Content-Type": type || "application/octet-stream",
      "Content-Length": st.size,
      "Cache-Control": "no-store",
    };
    if (req.method === "HEAD") return res.writeHead(200, headers).end();
    if (st.size > 262144) {
      res.writeHead(200, headers);
      const stream = fs.createReadStream(realFile);
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      return stream.pipe(res);
    }
    res.writeHead(200, headers).end(fs.readFileSync(realFile));
  }
  const sockets = new Set();
  server.on("upgrade", (req, socket, head) => {
    if (!upstream) return socket.destroy();
    if (!allowedHost(req) || !allowedOrigin(req, true)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.add(socket);
    // Only a live reload socket replaces ours; an app's chat or socket.io does not.
    const hmr =
      /^vite-/.test(req.headers["sec-websocket-protocol"] || "") ||
      /hmr|\bhot\b|webpack|sockjs-node|livereload|^\/__vite\b/i.test(req.url);
    let counted = false;
    const up = net.connect(
      {
        port: upstream.port || 80,
        host: bare(upstream),
        autoSelectFamilyAttemptTimeout: 50,
      },
      () => {
        if (socket.destroyed) return up.destroy();
        const lines = Object.entries(headers(req)).flatMap(([k, v]) =>
          [v].flat().map((x) => k + ": " + x),
        );
        up.write(
          req.method +
            " " +
            req.url +
            " HTTP/1.1\r\n" +
            lines.join("\r\n") +
            "\r\n\r\n",
        );
        up.write(head);
        if (hmr) {
          const sniff = createHmrSniffer(
            () => {
              counted = sawUpgrade = true;
              hmrSockets++;
            },
            () => {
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
          );
          up.on("data", sniff);
        }
        socket.pipe(up).pipe(socket);
      },
    );
    up.on("error", () => socket.destroy());
    up.on("end", () => socket.destroy());
    up.on("close", () => socket.destroy());
    socket.on("error", () => up.destroy());
    socket.on("end", () => up.destroy());
    socket.on("close", () => {
      sockets.delete(socket);
      if (counted) hmrSockets--;
      up.destroy();
    });
  });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", fail);
      server.on("error", () => {});
      expectedHost = "127.0.0.1:" + server.address().port;
      expectedOrigin = "http://" + expectedHost;
      ok();
    });
  });
  return {
    url: expectedOrigin + "/",
    bumpRev,
    ensureFresh,
    lastWatchAt: () => lastWatchAt,
    close: () =>
      new Promise((ok) => {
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
        proxyAgent?.destroy();
        for (const s of sockets) s.destroy();
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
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
