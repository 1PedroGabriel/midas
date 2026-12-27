import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import { join } from "node:path";
import { Queue } from "../../src/queue.js";
import { createHost } from "../../src/host.js";
import { pause } from "../helpers.js";

test("host /__midas/events streams css/page SSE bumps, enforces auth and suppresses rev when HMR WS is active", async () => {
  const root = fs.mkdtempSync(join(os.tmpdir(), "midas-sse-"));
  const upstream = http
    .createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<body>ok</body>");
    })
    .listen(0, "127.0.0.1");
  await new Promise((ok) => upstream.once("listening", ok));
  upstream.on("upgrade", (req, socket) => {
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
  });
  const host = await createHost({
    queue: new Queue(),
    token: "sse-tok",
    upstream: new URL("http://127.0.0.1:" + upstream.address().port),
    root,
  });
  try {
    const eventsUrl = new URL("/__midas/events", host.url);
    assert.equal((await fetch(eventsUrl, { method: "POST" })).status, 405);
    assert.equal((await fetch(eventsUrl)).status, 403);
    assert.equal(
      (
        await fetch(eventsUrl, {
          headers: {
            authorization: "Bearer sse-tok",
            origin: "https://evil.example",
          },
        })
      ).status,
      403,
    );
    const ac = new AbortController();
    const res = await fetch(eventsUrl, {
      headers: {
        authorization: "Bearer sse-tok",
        origin: eventsUrl.origin,
      },
      signal: ac.signal,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/event-stream/);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const readUntil = async (re) => {
      while (!re.test(buf)) {
        const { value, done } = await reader.read();
        if (done) throw Error("SSE ended early: " + buf);
        buf += dec.decode(value, { stream: true });
      }
    };
    await readUntil(/"kind":"page"/);
    host.bumpRev("css");
    await readUntil(/"kind":"css"/);
    const revBeforeWs = Number(
      buf
        .match(/"rev":(\d+)/g)
        .at(-1)
        .split(":")[1],
    );
    // Simulate HMR WebSocket upgrade; subsequent bumpRev should be suppressed.
    const wsPort = Number(new URL(host.url).port);
    await new Promise((ok, fail) => {
      const s = net.connect(wsPort, "127.0.0.1", () => {
        s.write(
          `GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:${wsPort}\r\nOrigin: http://127.0.0.1:${wsPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`,
        );
      });
      s.on("data", (d) => {
        if (d.toString().includes("101")) {
          s.destroy();
          ok();
        }
      });
      s.on("error", fail);
    });
    host.bumpRev("page");
    await new Promise((ok) => setTimeout(ok, 150));
    const lastRev = Number(
      buf
        .match(/"rev":(\d+)/g)
        .at(-1)
        .split(":")[1],
    );
    assert.equal(lastRev, revBeforeWs);
    // Server-rendered template edits (outside JS HMR) still trigger a page reload.
    fs.writeFileSync(join(root, "home.blade.php"), "<h1>hi</h1>");
    await readUntil(new RegExp(`"rev":${revBeforeWs + 1}`));
    ac.abort();
  } finally {
    await host.close();
    upstream.closeAllConnections?.();
    upstream.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a CSS edit never asks for a full reload: nested folder, temp file, late finish", async () => {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(join(os.tmpdir(), "midas-css-")),
  );
  fs.mkdirSync(join(root, "css"));
  fs.writeFileSync(join(root, "css", "a.css"), "a{}");
  fs.writeFileSync(join(root, "index.html"), "<h1>x</h1>");
  const host = await createHost({ queue: new Queue(), token: "t", root });
  const ac = new AbortController();
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  try {
    await pause(300);
    const res = await fetch(new URL("/__midas/events", host.url), {
      headers: { authorization: "Bearer t" },
      signal: ac.signal,
    });
    let buf = "";
    (async () => {
      const dec = new TextDecoder();
      for await (const c of res.body) buf += dec.decode(c, { stream: true });
    })().catch(() => {});
    const kinds = () => [...buf.matchAll(/"kind":"(\w+)"/g)].map((m) => m[1]);
    // An earlier page change already reloaded the browser, so it must not count again at finish.
    fs.writeFileSync(join(root, "index.html"), "<h1>w</h1>");
    await pause(500);
    buf = "";
    fs.writeFileSync(join(root, "css", "a.css"), "a{color:red}");
    await pause(500);
    fs.writeFileSync(join(root, "css", "a.css.tmp.1"), "a{color:blue}");
    fs.renameSync(join(root, "css", "a.css.tmp.1"), join(root, "css", "a.css"));
    await pause(2300);
    host.bumpRev();
    await pause(200);
    assert(kinds().length > 0, "CSS edits are announced");
    assert(!kinds().includes("page"), kinds().join());
    const head = await fetch(host.url);
    assert.equal(head.headers.get("x-midas-kind"), "css");
    buf = "";
    fs.writeFileSync(join(root, "index.html"), "<h1>y</h1>");
    await pause(500);
    assert(kinds().includes("page"));
  } finally {
    ac.abort();
    await host.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("host ignores subfolder runtime dirs, generated files, and unchanged-byte rewrites", async () => {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(join(os.tmpdir(), "midas-anti-phantom-")),
  );
  fs.mkdirSync(join(root, "backend", "storage"), { recursive: true });
  fs.mkdirSync(join(root, "api", "logs"), { recursive: true });
  fs.mkdirSync(join(root, "app", "bootstrap", "cache"), { recursive: true });
  fs.writeFileSync(join(root, "index.html"), "<h1>v1</h1>");
  const host = await createHost({
    queue: new Queue(),
    token: "t",
    root,
    watchRoot: root,
  });
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const getRev = async () =>
    Number((await fetch(host.url)).headers.get("x-midas-rev"));
  try {
    await pause(250);
    const base = await getRev();
    fs.writeFileSync(join(root, "backend", "storage", "view.php"), "<?php");
    fs.writeFileSync(join(root, "api", "logs", "dev.log"), "req");
    fs.writeFileSync(join(root, "app", "bootstrap", "cache", "cfg.php"), "x");
    fs.writeFileSync(join(root, "next-env.d.ts"), "/// <reference />");
    fs.writeFileSync(join(root, "routeTree.gen.ts"), "export {};");
    await pause(350);
    assert.equal(await getRev(), base, "ignored files must not bump rev");
    fs.writeFileSync(join(root, "index.html"), "<h1>v2</h1>");
    await pause(350);
    const afterEdit = await getRev();
    assert(afterEdit > base, "real edit to index.html must bump rev");
    fs.writeFileSync(join(root, "index.html"), "<h1>v2</h1>");
    await pause(350);
    assert.equal(
      await getRev(),
      afterEdit,
      "identical-byte rewrite must not bump rev again",
    );
  } finally {
    await host.close();
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    });
  }
});

test("HMR WS sniffer sends X-Midas-Rev baseline, falls back on silent HMR, and skips double reload on real HMR updates", async () => {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(join(os.tmpdir(), "midas-hmr-sniff-")),
  );
  fs.writeFileSync(join(root, "app.tsx"), "export const v = 1;");
  const wsFrame = (opcode, payloadBuf) => {
    const len = payloadBuf.length;
    if (len < 126)
      return Buffer.concat([Buffer.from([0x80 | opcode, len]), payloadBuf]);
    const hdr = Buffer.alloc(4);
    hdr[0] = 0x80 | opcode;
    hdr[1] = 126;
    hdr.writeUInt16BE(len, 2);
    return Buffer.concat([hdr, payloadBuf]);
  };
  let hmrSocket = null;
  const upstream = http.createServer((req, res) =>
    res.writeHead(200, { "content-type": "text/html" }).end("<h1>ok</h1>"),
  );
  upstream.on("upgrade", (req, socket) => {
    hmrSocket = socket;
    const connected = wsFrame(
      0x1,
      Buffer.from(JSON.stringify({ type: "connected" })),
    );
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    );
    socket.write(connected);
    socket.write(wsFrame(0x9, Buffer.alloc(0))); // WS ping
  });
  await new Promise((ok) => upstream.listen(0, "127.0.0.1", ok));
  const host = await createHost({
    queue: new Queue(),
    token: "t",
    upstream: new URL("http://127.0.0.1:" + upstream.address().port),
    watchRoot: root,
    hmrGraceMs: 150,
  });
  const ac = new AbortController();
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  try {
    const wsPort = Number(new URL(host.url).port);
    const clientWs = await new Promise((ok, fail) => {
      const s = net.connect(wsPort, "127.0.0.1", () => {
        s.write(
          `GET /hmr HTTP/1.1\r\nHost: 127.0.0.1:${wsPort}\r\nOrigin: http://127.0.0.1:${wsPort}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`,
        );
      });
      s.once("data", (d) => {
        if (d.toString().includes("101")) ok(s);
        else fail(Error("Expected 101 upgrade"));
      });
      s.on("error", fail);
    });
    // 1. Even with HMR WS connected and rev === 0, X-Midas-Rev is always sent.
    const baseRes = await fetch(host.url);
    assert.equal(baseRes.headers.get("x-midas-rev"), "0");
    // Open SSE listener.
    const sseRes = await fetch(new URL("/__midas/events", host.url), {
      headers: { authorization: "Bearer t" },
      signal: ac.signal,
    });
    let buf = "";
    const dec = new TextDecoder();
    const reader = sseRes.body.getReader();
    const pump = (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
        }
      } catch {}
    })();
    const lastRev = () => {
      const matches = buf.match(/"rev":(\d+)/g);
      return matches ? Number(matches.at(-1).split(":")[1]) : -1;
    };
    const waitFor = async (pred, timeout = 2000) => {
      const end = Date.now() + timeout;
      while (!pred() && Date.now() < end) await pause(25);
    };
    await waitFor(() => lastRev() === 0);
    assert.equal(lastRev(), 0);
    // 2. Silent HMR (only connected + ping): ensureFresh triggers fallback reload.
    host.ensureFresh(Date.now() - 20);
    await waitFor(() => lastRev() >= 1);
    assert.equal(lastRev(), 1, "ensureFresh must fall back when HMR is silent");
    // Unsolicited file writes while HMR is silent must NOT trigger reload loops.
    fs.writeFileSync(join(root, "app.tsx"), "export const v = 2;");
    await pause(300);
    assert.equal(
      lastRev(),
      1,
      "unsolicited fs.watch write while HMR is active must not force reload",
    );
    // Calling ensureFresh (simulating finish_request) while HMR is silent DOES fall back to reload.
    host.ensureFresh(Date.now() - 20);
    await waitFor(() => lastRev() >= 2);
    assert.equal(lastRev(), 2, "ensureFresh must fall back when HMR is silent");
    // 3. Real HMR update frame inside grace window suppresses duplicate reload.
    host.ensureFresh(Date.now());
    await pause(30);
    hmrSocket.write(
      wsFrame(
        0x1,
        Buffer.from(JSON.stringify({ type: "update", updates: [] })),
      ),
    );
    await pause(280);
    assert.equal(
      lastRev(),
      2,
      "real HMR update must suppress fallback double reload",
    );
    ac.abort();
    await pump;
    clientWs.destroy();
  } finally {
    ac.abort();
    await host.close();
    upstream.closeAllConnections?.();
    upstream.close();
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    });
  }
});
