import fs from "node:fs";
import http from "node:http";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { earlyPath, overlayPath } from "./inject.js";
import { tokenMatcher } from "./local.js";
import { createProxy } from "./proxy.js";
import { createReloader } from "./reload.js";
import { createStatic } from "./static.js";
import { createTranscriber } from "./transcribe.js";

const eventsPath = "/__midas/events";
const transcribePath = "/__midas/transcribe";
const scriptCache = new Map();
export function projectPort(root) {
  const key = process.platform === "win32" ? root.toLowerCase() : root;
  const digest = createHash("sha256").update(key).digest();
  return 45000 + (digest.readUInt16BE(0) % 5000);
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
  preferredPort,
}) {
  const bridge = queue.middleware(token);
  const checkToken = tokenMatcher(token);
  const transcriber = createTranscriber();
  let expectedHost, expectedOrigin;
  const files = root && createStatic(root);
  const reloader = createReloader({
    upstream,
    watchRoot,
    hmrGraceMs,
    onChange: (file) => (file ? files?.invalidate(file) : files?.clear()),
  });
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
  };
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
      if (req.url === transcribePath) {
        if (req.method !== "POST")
          return res.writeHead(405, { Allow: "POST" }).end();
        if (!allowedOrigin(req, true) || !checkToken(req.headers.authorization))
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
          !checkToken(req.headers.authorization)
        )
          return res.writeHead(403).end("Forbidden");
        return reloader.stream(req, res);
      }
      reloader.stamp(res);
      bridge(req, res, () => {
        res.once("finish", () =>
          onResponse?.(req.method, req.url, res.statusCode, res.problem),
        );
        // The bridge is async, so the catch below does not see these.
        try {
          if (proxy) proxy.forward(req, res);
          else if (files) files.serve(req, res);
          else res.writeHead(404).end();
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
  const proxy =
    upstream && createProxy({ upstream, reloader, allowedHost, allowedOrigin });
  server.on("upgrade", (req, socket, head) =>
    proxy ? proxy.upgrade(req, socket, head) : socket.destroy(),
  );
  const tryListen = (port) =>
    new Promise((ok, fail) => {
      server.once("error", fail);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", fail);
        server.on("error", () => {});
        expectedHost = "127.0.0.1:" + server.address().port;
        expectedOrigin = "http://" + expectedHost;
        ok();
      });
    });
  const wantPort =
    Number.isInteger(preferredPort) &&
    preferredPort >= 1024 &&
    preferredPort <= 65535
      ? preferredPort
      : 0;
  try {
    await tryListen(wantPort);
  } catch (e) {
    if (wantPort && (e.code === "EADDRINUSE" || e.code === "EACCES"))
      await tryListen(0);
    else throw e;
  }
  return {
    url: expectedOrigin + "/",
    bumpRev: reloader.bumpRev,
    ensureFresh: reloader.ensureFresh,
    lastWatchAt: reloader.lastWatchAt,
    close: () =>
      new Promise((ok) => {
        reloader.close();
        proxy?.close();
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
}
