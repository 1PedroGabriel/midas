import http from "node:http";
import net from "node:net";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { adaptCsp, rewriteCookie } from "./headers.js";
import { createHmrSniffer } from "./hmr.js";
import { encodingOf, inject, injectStream, isFullDocument } from "./inject.js";
import { bare, loopbackNames } from "./local.js";

const decoders = {
  gzip: promisify(zlib.gunzip),
  br: promisify(zlib.brotliDecompress),
  deflate: promisify(zlib.inflate),
};

// Reverse proxy in front of a local dev server, for requests and WebSocket upgrades.
export function createProxy({
  upstream,
  reloader,
  allowedHost,
  allowedOrigin,
}) {
  const proxyAgent = new http.Agent({
    keepAlive: true,
    maxSockets: 64,
    keepAliveMsecs: 1000,
    autoSelectFamilyAttemptTimeout: 50,
  });
  const upstreamHost = bare(upstream);
  const upstreamPort = upstream.port || 80;
  const sockets = new Set();
  function headers(req, forceIdentity = false) {
    const h = { ...req.headers, host: upstream.host };
    if (forceIdentity) h["accept-encoding"] = "identity";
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
      {
        hostname: upstreamHost,
        port: upstreamPort,
        path: req.url,
        method: req.method,
        agent: proxyAgent,
        headers: headers(req, true),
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
        const ce = (h["content-encoding"] || "").trim().toLowerCase();
        if (!ce || ce === "identity") {
          delete h["content-encoding"];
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
            if (decode) body = await decode(raw, { maxOutputLength: maxHtml });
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
    if (
      safe &&
      !req.headers["content-length"] &&
      !req.headers["transfer-encoding"]
    )
      up.end();
    else req.pipe(up);
  }
  function upgrade(req, socket, head) {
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
          const sniff = createHmrSniffer(() => {
            counted = true;
            reloader.hmrOpened();
          }, reloader.hmrUpdated);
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
      if (counted) reloader.hmrClosed();
      up.destroy();
    });
  }
  return {
    forward,
    upgrade,
    close() {
      proxyAgent.destroy();
      for (const s of sockets) s.destroy();
    },
  };
}
