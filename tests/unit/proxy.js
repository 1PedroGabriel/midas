import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import zlib from "node:zlib";
import { Queue } from "../../src/queue.js";
import { createHost } from "../../src/host.js";
import { isFullDocument } from "../../src/inject.js";
import { tail, withHost } from "../helpers.js";

test("proxy enforces Host/Origin/CSWSH, preserves Referer query, skips fragments and non-UTF-8", async () => {
  assert.equal(isFullDocument("<div>partial</div>"), false);
  assert.equal(isFullDocument("<!-- <html> --><div>x</div>"), false);
  assert.equal(isFullDocument("<!doctype html><p>ok</p>"), true);
  assert.equal(isFullDocument("<body><p>ok</p></body>"), true);
  const upstream = http.createServer((req, res) => {
    const self = "http://127.0.0.1:" + upstream.address().port;
    if (req.url === "/go")
      return res.writeHead(302, { location: self + "/" }).end();
    if (req.url === "/wizard/step1")
      return res.writeHead(302, { location: "step2" }).end();
    if (req.url === "/prefix-port")
      return res
        .writeHead(302, {
          location: "http://127.0.0.1:" + upstream.address().port + "0/next",
        })
        .end();
    if (req.url === "/referer")
      return res
        .writeHead(200, { "content-type": "text/plain" })
        .end(req.headers.referer || "");
    if (req.url === "/mutate")
      return res.writeHead(200, { "content-type": "text/plain" }).end("ok");
    if (req.url === "/fragment")
      return res
        .writeHead(200, { "content-type": "text/html" })
        .end("<div>partial</div>");
    if (req.url === "/latin1")
      return res
        .writeHead(200, { "content-type": "text/html; charset=iso-8859-1" })
        .end("<body>latin</body>");
    if (req.url === "/cached")
      return res.writeHead(304, { "content-type": "text/html" }).end();
    if (req.url === "/broken")
      return res
        .writeHead(200, {
          "content-type": "text/html",
          "content-encoding": "gzip",
        })
        .end("not gzip");
    if (req.url === "/zipped")
      return res
        .writeHead(200, {
          "content-type": "text/html",
          "content-encoding": "gzip",
        })
        .end(zlib.gzipSync("<body>z</body>"));
    if (req.url === "/brotli")
      return res
        .writeHead(200, {
          "content-type": "text/html",
          "content-encoding": "br",
        })
        .end(zlib.brotliCompressSync("<body>b</body>"));
    if (req.url === "/deflated")
      return res
        .writeHead(200, {
          "content-type": "text/html",
          "content-encoding": "deflate",
        })
        .end(zlib.deflateSync("<body>d</body>"));
    res.writeHead(200, {
      "content-type": req.url === "/" ? "text/html" : "text/plain",
    });
    res.end(
      req.url === "/" ? "<body><p>" + req.headers.host + "</p></body>" : "raw",
    );
  });
  // Pick a port <= 6500 so `<port>0` stays a valid URL port for the prefix test.
  for (let i = 0; i < 10; i++) {
    const port = 4000 + Math.floor(Math.random() * 2500);
    try {
      await new Promise((ok, fail) => {
        upstream.once("error", fail);
        upstream.listen(port, "127.0.0.1", ok);
      });
      break;
    } catch {
      upstream.removeAllListeners("error");
      if (i === 9)
        await new Promise((ok) => upstream.listen(0, "127.0.0.1", ok));
    }
  }
  upstream.on("upgrade", (req, socket) => {
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
    socket.on("data", (d) => socket.write("echo:" + d.toString()));
  });
  const url = new URL("http://127.0.0.1:" + upstream.address().port);
  try {
    await withHost({ upstream: url }, async (get) => {
      const page = await (await get("/")).text();
      assert(page.endsWith(tail));
      assert.match(page, new RegExp("<p>" + url.host));
      assert.equal(await (await get("/x")).text(), "raw");
      assert.equal(await (await get("/fragment")).text(), "<div>partial</div>");
      assert.equal(await (await get("/latin1")).text(), "<body>latin</body>");
      const hostOrigin = new URL((await get("/x")).url).origin;
      assert.equal(
        await (
          await get("/referer", {
            headers: { referer: hostOrigin + "/app?tab=1&x=2#frag" },
          })
        ).text(),
        url.origin + "/app?tab=1&x=2",
      );
      assert.equal(
        (await get("/x", { headers: { origin: "https://evil.example" } }))
          .status,
        403,
      );
      assert.equal((await get("/mutate", { method: "POST" })).status, 403);
      assert.equal(
        (
          await get("/mutate", {
            method: "POST",
            headers: { origin: "https://evil.example" },
          })
        ).status,
        403,
      );
      assert.equal(
        (
          await get("/mutate", {
            method: "POST",
            headers: { origin: hostOrigin },
          })
        ).status,
        200,
      );
      assert.equal((await get("/go")).headers.get("location"), "/");
      assert.equal(
        (await get("/wizard/step1")).headers.get("location"),
        "step2",
      );
      assert.equal(
        (await get("/prefix-port")).headers.get("location"),
        "http://127.0.0.1:" + url.port + "0/next",
      );
      assert.equal((await get("/cached")).status, 304);
      assert.equal(await (await get("/", { method: "HEAD" })).text(), "");
      const broken = await get("/broken");
      assert.equal(broken.status, 200);
      assert.equal(await broken.text(), "not gzip");
      assert((await (await get("/zipped")).text()).includes("<body>z<script"));
      assert((await (await get("/brotli")).text()).includes("<body>b<script"));
      assert(
        (await (await get("/deflated")).text()).includes("<body>d<script"),
      );
    });
    const wsHost = await createHost({
      queue: new Queue(),
      token: "t",
      upstream: url,
    });
    try {
      const wsPort = Number(new URL(wsHost.url).port);
      const rawWs = (reqText, expectEcho = false) =>
        new Promise((ok, fail) => {
          const s = net.connect(wsPort, "127.0.0.1", () => s.write(reqText));
          let buf = "";
          s.on("data", (c) => {
            buf += c.toString();
            if (
              expectEcho &&
              buf.includes("101 Switching Protocols") &&
              !buf.includes("echo:ping")
            )
              s.write("ping");
            if (!expectEcho || buf.includes("echo:ping")) {
              s.destroy();
              ok(buf);
            }
          });
          s.on("error", fail);
        });
      const badNoOrigin = await rawWs(
        "GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:" +
          wsPort +
          "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
      );
      assert.match(badNoOrigin, /^HTTP\/1\.1 403/);
      const badForeignOrigin = await rawWs(
        "GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:" +
          wsPort +
          "\r\nOrigin: https://evil.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
      );
      assert.match(badForeignOrigin, /^HTTP\/1\.1 403/);
      const badHost = await rawWs(
        "GET /hmr HTTP/1.1\r\nHost: evil.example\r\nOrigin: http://127.0.0.1:" +
          wsPort +
          "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
      );
      assert.match(badHost, /^HTTP\/1\.1 403/);
      const reply = await rawWs(
        "GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:" +
          wsPort +
          "\r\nOrigin: http://127.0.0.1:" +
          wsPort +
          "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
        true,
      );
      assert.match(reply, /echo:ping/);
    } finally {
      await wsHost.close();
    }
  } finally {
    upstream.closeAllConnections?.();
    upstream.close();
  }
});
