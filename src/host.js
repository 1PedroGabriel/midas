import http from "node:http";
import net from "node:net";
import zlib from "node:zlib";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { resolve, sep, extname, relative } from "node:path";
import { instrumentHtml } from "./instrument.js";

const overlayPath = "/__midas/overlay.js";
const eventsPath = "/__midas/events";
const ignoredWatchDirs = new Set([
  ".git",
  ".midas-drafts",
  "node_modules",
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
]);
const ignoredWatchRootDirs = new Set(["dist", "coverage", "build", "out"]);
const shouldIgnoreWatch = (filename) => {
  if (!filename) return false;
  const parts = String(filename).split(/[\\/]/).filter(Boolean);
  if (!parts.length) return true;
  if (ignoredWatchRootDirs.has(parts[0])) return true;
  return parts.some((p) => ignoredWatchDirs.has(p));
};
function sameToken(header, token) {
  if (typeof header !== "string") return false;
  const a = Buffer.from(header);
  const b = Buffer.from("Bearer " + token);
  return a.length === b.length && timingSafeEqual(a, b);
}
const tag = '<script type="module" src="' + overlayPath + '"></script>';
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

export function inject(html) {
  let at = -1;
  for (const m of html.matchAll(
    /<!--[\s\S]*?-->|<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>|<\/body(?=\s*>)/gi,
  ))
    if (m[0][1] === "/") at = m.index;
  return at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at);
}

export function loopback(url) {
  const u = new URL(url);
  if (
    u.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
  )
    throw Error("Pass a local http dev server URL (localhost or 127.0.0.1)");
  if (u.pathname !== "/" || u.search || u.hash || u.username || u.password)
    throw Error(
      "Pass the root of a local http dev server URL (for example http://127.0.0.1:3000)",
    );
  return u;
}

const bare = (u) => u.hostname.replace(/^\[|\]$/g, "");

// A TCP connect is enough: an HTTP probe could time out on a dev server's first compile.
export function reachable(u) {
  return new Promise((ok) => {
    const s = net.connect(u.port || 80, bare(u));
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

// One local origin for overlay, bridge and app: either a reverse proxy in front of any dev server or a static file server.
export async function createHost({ queue, token, upstream, root }) {
  const bridge = queue.middleware(token);
  let rev = 0,
    revTimer,
    watcher,
    expectedHost,
    expectedOrigin,
    hmrSockets = 0,
    sawUpgrade = false,
    lastEmitKind = null,
    lastEmitAt = 0,
    sinceFinish = null;
  const pendingWatch = new Set();
  const sseClients = new Set();
  const suppressReload = () =>
    Boolean(upstream && (hmrSockets > 0 || sawUpgrade));
  const emitRev = (kind) => {
    if (suppressReload()) return;
    rev++;
    lastEmitKind = kind;
    lastEmitAt = Date.now();
    const payload = "data: " + JSON.stringify({ rev, kind }) + "\n\n";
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
    const names = [...pendingWatch].filter(
      (name) =>
        !name ||
        fs.statSync(resolve(root, name), { throwIfNoEntry: false })?.isFile(),
    );
    pendingWatch.clear();
    // macOS can report those alone. A real deletion shows on the reload at finish_request.
    if (!names.length) return false;
    const cssOnly = names.every(
      (name) => extname(name).toLowerCase() === ".css",
    );
    if (sinceFinish !== "page") sinceFinish = cssOnly ? "css" : "page";
    emitRev(cssOnly ? "css" : "page");
    return true;
  };
  const bumpRev = (kind) => {
    if (suppressReload()) return;
    if (!kind) {
      const flushed = flushWatch(),
        seen = sinceFinish;
      sinceFinish = null;
      if (flushed) return;
      // Files served from disk already reached the browser; a dev server may still have been rebuilding.
      if (seen && !upstream) return;
      if (seen === "css" && Date.now() - lastEmitAt < 2000) return;
      emitRev("page");
      return;
    }
    clearTimeout(revTimer);
    revTimer = null;
    pendingWatch.clear();
    emitRev(kind);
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
  if (root)
    watcher = fs
      .watch(root, { recursive: true }, (_, filename) => {
        if (shouldIgnoreWatch(filename)) return;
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
  const overlay = fs.readFileSync(new URL("./overlay.js", import.meta.url));
  // A failing request must never take down the MCP process that owns the host.
  const server = http.createServer((req, res) => {
    try {
      if (!allowedHost(req)) return res.writeHead(403).end("Forbidden");
      if (req.url === overlayPath) {
        if (req.method !== "GET" && req.method !== "HEAD")
          return res.writeHead(405, { Allow: "GET, HEAD" }).end();
        return res
          .writeHead(200, {
            "Content-Type": "text/javascript; charset=utf-8",
            "Cache-Control": "no-store",
          })
          .end(req.method === "HEAD" ? undefined : overlay);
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
        if (root && !suppressReload())
          res.write("data: " + JSON.stringify({ rev, kind: "page" }) + "\n\n");
        sseClients.add(res);
        const drop = () => sseClients.delete(res);
        req.once("close", drop);
        res.once("close", drop);
        return;
      }
      if (root && !suppressReload()) {
        res.setHeader("X-Midas-Rev", String(rev));
        res.setHeader("X-Midas-Kind", lastEmitKind || "page");
      }
      bridge(req, res, () => (upstream ? forward(req, res) : serve(req, res)));
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  function headers(req) {
    const h = { ...req.headers, host: upstream.host };
    if (h.origin) h.origin = upstream.origin;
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
    if (!allowedHost(req) || !allowedOrigin(req, !safe))
      return res.writeHead(403).end("Forbidden");
    const maxHtml = 16 * 1024 * 1024;
    const up = http.request(
      upstream.origin + req.url,
      {
        method: req.method,
        headers: { ...headers(req), "accept-encoding": "identity" },
      },
      (r) => {
        const h = { ...r.headers };
        if (h.location && /^(?:https?:)?\/\//i.test(h.location))
          try {
            const loc = new URL(h.location, upstream);
            if (loc.origin === upstream.origin)
              h.location = loc.pathname + loc.search + loc.hash;
          } catch {}
        const ct = h["content-type"] || "";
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
          return r.pipe(res);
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
        r.on("end", () => {
          if (res.writableEnded) return;
          let body = Buffer.concat(chunks);
          const encoding = (h["content-encoding"] || "").trim().toLowerCase();
          const decode = {
            gzip: zlib.gunzipSync,
            br: zlib.brotliDecompressSync,
            deflate: zlib.inflateSync,
          }[encoding];
          try {
            if (decode) body = decode(body);
          } catch {
            delete h["content-encoding"];
            delete h["content-length"];
            delete h["transfer-encoding"];
            res.writeHead(r.statusCode, h);
            return res.end(Buffer.concat(chunks));
          }
          delete h["content-encoding"];
          delete h["content-length"];
          delete h["transfer-encoding"];
          const text = body.toString("utf8");
          res
            .writeHead(r.statusCode, h)
            .end(isFullDocument(text) ? inject(text) : body);
        });
        r.on("error", () => res.destroy());
      },
    );
    up.on("error", () => {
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
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) {
      const htmlIndex = resolve(file, "index.html");
      file = fs.statSync(htmlIndex, { throwIfNoEntry: false })?.isFile()
        ? htmlIndex
        : resolve(file, "index.htm");
    }
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return res.writeHead(404).end("Not found");
    const realRoot = fs.realpathSync(root),
      realFile = fs.realpathSync(file),
      rootPrefix = realRoot.endsWith(sep) ? realRoot : realRoot + sep;
    if (realFile !== realRoot && !realFile.startsWith(rootPrefix))
      return res.writeHead(404).end();
    const ext = extname(realFile).toLowerCase();
    const type = types[ext];
    let body = fs.readFileSync(realFile);
    if (ext === ".html" || ext === ".htm")
      body = inject(
        instrumentHtml(
          body.toString(),
          relative(realRoot, realFile).replaceAll("\\", "/"),
        ),
      );
    res
      .writeHead(200, {
        "Content-Type": type || "application/octet-stream",
        "Cache-Control": "no-store",
      })
      .end(req.method === "HEAD" ? undefined : body);
  }
  const sockets = new Set();
  server.on("upgrade", (req, socket, head) => {
    if (!upstream) return socket.destroy();
    if (!allowedHost(req) || !allowedOrigin(req, true)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    sockets.add(socket);
    hmrSockets++;
    sawUpgrade = true;
    const up = net.connect(
      upstream.port || 80,
      upstream.hostname.replace(/^\[|\]$/g, ""),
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
      hmrSockets = Math.max(0, hmrSockets - 1);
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
    close: () =>
      new Promise((ok) => {
        clearInterval(heartbeat);
        clearTimeout(revTimer);
        for (const client of sseClients) {
          try {
            client.end();
          } catch {}
        }
        sseClients.clear();
        watcher?.close();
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
