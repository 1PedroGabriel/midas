import fs from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { encodingOf, inject } from "./inject.js";
import { instrumentHtml } from "./instrument.js";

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

// Serves a plain folder, with the overlay and source positions added to its pages.
export function createStatic(root) {
  const htmlCache = new Map();
  const realRoot = root ? fs.realpathSync.native(root) : null;
  const rootPrefix =
    realRoot && (realRoot.endsWith(sep) ? realRoot : realRoot + sep);
  const statOrNull = (p) =>
    fs.promises.stat(p).catch((e) => {
      if (e?.code === "ENOENT" || e?.code === "ENOTDIR") return null;
      throw e;
    });
  async function serve(req, res) {
    try {
      if (!["GET", "HEAD"].includes(req.method))
        return res.writeHead(405).end();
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
      let st = await statOrNull(file);
      if (res.destroyed || res.writableEnded) return;
      if (st?.isDirectory()) {
        // Without the slash, the page's relative links would miss the folder.
        if (!path.endsWith("/")) {
          const { pathname, search } = new URL(req.url, "http://x");
          return res
            .writeHead(302, { Location: pathname + "/" + search })
            .end();
        }
        const htmlIndex = resolve(file, "index.html");
        const htmlSt = await statOrNull(htmlIndex);
        if (htmlSt?.isFile()) {
          file = htmlIndex;
          st = htmlSt;
        } else {
          file = resolve(file, "index.htm");
          st = await statOrNull(file);
        }
        if (res.destroyed || res.writableEnded) return;
      }
      if (!st?.isFile()) return res.writeHead(404).end("Not found");
      let realFile;
      try {
        realFile = await fs.promises.realpath(file);
      } catch {
        return res.writeHead(404).end("Not found");
      }
      if (res.destroyed || res.writableEnded) return;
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
          const raw = await fs.promises.readFile(realFile);
          if (res.destroyed || res.writableEnded) return;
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
      const etag = `W/"${st.size.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`;
      const headers = {
        "Content-Type": type || "application/octet-stream",
        "Content-Length": st.size,
        "Cache-Control": "no-cache",
        ETag: etag,
      };
      if (req.headers["if-none-match"] === etag)
        return res
          .writeHead(304, { "Cache-Control": "no-cache", ETag: etag })
          .end();
      if (req.method === "HEAD") return res.writeHead(200, headers).end();
      if (st.size > 262144) {
        res.writeHead(200, headers);
        const stream = fs.createReadStream(realFile);
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        return stream.pipe(res);
      }
      const data = await fs.promises.readFile(realFile);
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(200, headers).end(data);
    } catch {
      if (!res.headersSent) res.writeHead(500);
      if (!res.writableEnded) res.end();
    }
  }
  function invalidate(relPath) {
    if (!relPath) return htmlCache.clear();
    const ext = extname(relPath).toLowerCase();
    if (ext !== ".html" && ext !== ".htm") return;
    if (!realRoot) return htmlCache.clear();
    htmlCache.delete(resolve(realRoot, relPath));
  }
  return { serve, invalidate, clear: () => htmlCache.clear() };
}
