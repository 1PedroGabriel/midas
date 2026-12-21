import http from "node:http";
import net from "node:net";
import zlib from "node:zlib";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { resolve, sep, extname, relative } from "node:path";
import { instrumentHtml } from "./instrument.js";

const overlayPath = "/__open_designer/overlay.js";
const tag = '<script type="module" src="' + overlayPath + '"></script>';
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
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
  ".txt": "text/plain; charset=utf-8",
};

export function inject(html) {
  const i = html.lastIndexOf("</body>");
  return i < 0 ? html + tag : html.slice(0, i) + tag + html.slice(i);
}

export function loopback(url) {
  const u = new URL(url);
  if (
    u.protocol !== "http:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
  )
    throw Error("Pass a local http dev server URL (localhost or 127.0.0.1)");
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
    watcher;
  if (!upstream)
    watcher = fs
      .watch(root, { recursive: true }, () => rev++)
      .on("error", () => {});
  const overlay = fs.readFileSync(new URL("./overlay.js", import.meta.url));
  // A failing request must never take down the MCP process that owns the host.
  const server = http.createServer((req, res) => {
    try {
      if (req.url === overlayPath)
        return res
          .writeHead(200, {
            "Content-Type": "text/javascript; charset=utf-8",
            "Cache-Control": "no-store",
          })
          .end(overlay);
      if (!upstream) res.setHeader("X-OD-Rev", String(rev));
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
        h.referer = upstream.origin + new URL(h.referer).pathname;
      } catch {
        delete h.referer;
      }
    return h;
  }
  function forward(req, res) {
    const up = http.request(
      upstream.origin + req.url,
      {
        method: req.method,
        headers: { ...headers(req), "accept-encoding": "identity" },
      },
      (r) => {
        const h = { ...r.headers };
        if (h.location?.startsWith(upstream.origin))
          h.location = h.location.slice(upstream.origin.length) || "/";
        if (
          req.method === "HEAD" ||
          [204, 304].includes(r.statusCode) ||
          !/text\/html/.test(h["content-type"] || "")
        ) {
          res.writeHead(r.statusCode, h);
          return r.pipe(res);
        }
        const chunks = [];
        r.on("data", (c) => chunks.push(c));
        r.on("end", () => {
          let body = Buffer.concat(chunks);
          const decode = {
            gzip: zlib.gunzipSync,
            br: zlib.brotliDecompressSync,
            deflate: zlib.inflateSync,
          }[h["content-encoding"]];
          try {
            if (decode) body = decode(body);
          } catch {
            res.writeHead(r.statusCode, h);
            return res.end(Buffer.concat(chunks));
          }
          delete h["content-encoding"];
          delete h["content-length"];
          delete h["transfer-encoding"];
          res.writeHead(r.statusCode, h).end(inject(body.toString()));
        });
        r.on("error", () => res.destroy());
      },
    );
    up.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end("Dev server unavailable at " + upstream.origin);
    });
    req.pipe(up);
  }
  function serve(req, res) {
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    } catch {
      return res.writeHead(400).end();
    }
    let file = resolve(root, "." + path);
    if (
      (file !== root && !file.startsWith(root + sep)) ||
      path.split("/").some((p) => p.startsWith("."))
    )
      return res.writeHead(404).end();
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory())
      file = resolve(file, "index.html");
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile())
      return res.writeHead(404).end("Not found");
    const type = types[extname(file).toLowerCase()];
    let body = fs.readFileSync(file);
    if (extname(file).toLowerCase() === ".html")
      body = inject(
        instrumentHtml(
          body.toString(),
          relative(root, file).replaceAll("\\", "/"),
        ),
      );
    res
      .writeHead(200, {
        "Content-Type": type || "application/octet-stream",
        "Cache-Control": "no-store",
      })
      .end(req.method === "HEAD" ? undefined : body);
  }
  server.on("upgrade", (req, socket, head) => {
    if (!upstream) return socket.destroy();
    const up = net.connect(
      upstream.port || 80,
      upstream.hostname.replace(/^\[|\]$/g, ""),
      () => {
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
    socket.on("error", () => up.destroy());
  });
  await new Promise((ok, fail) =>
    server.once("error", fail).listen(0, "127.0.0.1", ok),
  );
  return {
    url: "http://127.0.0.1:" + server.address().port + "/",
    close: () =>
      new Promise((ok) => {
        watcher?.close();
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
