import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import zlib from "node:zlib";
import { createHash, randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { Queue } from "../src/queue.js";
import { instrumentHtml } from "../src/instrument.js";
import { createHost, inject, isFullDocument, loopback } from "../src/host.js";
import { toHex } from "../src/inspector/fields.js";
import {
  source as inspectSource,
  instance,
} from "../src/inspector/identity.js";
import { createDraft } from "../src/draft.js";
import {
  hasDevScript,
  detectPackageManager,
  stripAnsi,
  parseLocalUrl,
  startDevServer,
} from "../src/runner.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("HTML elements get line and column, skipping head, comments and raw-text elements", () => {
  const html = instrumentHtml(
    '<!doctype html>\n<html><head><title><t></title></head><body>\n  <main><!-- <p> --><script>"<b>"</script><style>.a{content:"<i>"}</style><textarea><span></textarea><noscript><section></noscript><xmp><div></xmp>\n<h1>Oi</h1></main></body></html>',
    "a b.html",
  );
  assert.match(html, /<main data-midas-source="a%20b.html:3:3">/);
  assert.match(html, /<h1 data-midas-source="a%20b.html:4:1">/);
  assert.doesNotMatch(
    html,
    /<(html|t|p|b|i|span|section|div) data-midas-source/,
  );
  const unclosed = instrumentHtml("<body><xmp><p>raw", "u.html");
  assert.doesNotMatch(unclosed, /<p data-midas-source/);
});

test("queue rejects unknown actions and releases aborted waits", async () => {
  const q = new Queue();
  assert.throws(() => q.receive({ action: "exec" }));
  const abort = new AbortController();
  const waiting = q.wait(10000, abort.signal);
  abort.abort();
  await waiting;
  assert.equal(q.listeners.size, 0);
});

test("queue reports accurate agent listening state across lifecycle", async () => {
  const q = new Queue();
  const sel = {
    viewport: [100, 100],
    scroll: [0, 0],
    items: [],
    scope: "instance",
    changes: {},
  };
  assert.equal(q.receive({ action: "poll" }).agent, "idle");
  const abort = new AbortController();
  const waiting = q.wait(10000, abort.signal);
  assert.equal(q.receive({ action: "poll" }).agent, "waiting");
  const id1 = randomUUID();
  const id2 = randomUUID();
  const submitted = q.receive({
    action: "submit",
    id: id1,
    prompt: "first",
    selection: sel,
  });
  assert.equal(submitted.agent, "idle");
  await waiting;
  q.next();
  assert.equal(q.receive({ action: "poll" }).agent, "busy");
  assert.equal(
    q.receive({ action: "submit", id: id2, prompt: "second", selection: sel })
      .agent,
    "busy",
  );
  q.update(id1, "done", "done");
  assert.equal(q.receive({ action: "poll" }).agent, "idle");
  q.next();
  assert.equal(q.receive({ action: "poll" }).agent, "busy");
  q.update(id2, "done", "done");
  assert.equal(q.receive({ action: "poll" }).agent, "idle");
  abort.abort();
});

test("color swatches skip transparent, translucent and non-rgb values", () => {
  assert.equal(toHex("rgb(17, 136, 68)"), "#118844");
  assert.equal(toHex("rgb(17 136 68 / 1)"), "#118844");
  assert.equal(toHex("rgb(17 136 68 / 100%)"), "#118844");
  assert.equal(toHex("rgba(0, 0, 0, 0)"), null);
  assert.equal(toHex("rgba(17, 136, 68, 0.5)"), null);
  assert.equal(toHex("rgb(17 136 68 / 0.0)"), null);
  assert.equal(toHex("rgb(17 136 68 / .0)"), null);
  assert.equal(toHex("rgb(17 136 68 / 50%)"), null);
  assert.equal(toHex("rgb(17 136 68 / none)"), null);
  assert.equal(toHex("rgb(none 10 20)"), null);
  assert.equal(toHex("oklch(0.7 0.1 200)"), null);
});

test("identity skips dev internal frames in React 19 _debugStack and guards long paths", () => {
  const mkEl = (stack) => ({
    __reactFiber$abc: { _debugStack: { stack } },
  });
  const el = mkEl(
    [
      "Error",
      "  at http://127.0.0.1:5173/@fs/app/node_modules/react.js:1:1",
      "  at http://127.0.0.1:5173/@react-refresh:2:2",
      "  at http://127.0.0.1:5173/@vite/client:3:3",
      "  at http://127.0.0.1:5173/__midas/overlay.js:4:4",
      "  at http://127.0.0.1:5173/%6eode_modules/pkg/index.js:5:5",
      "  at http://127.0.0.1:5173/src/Card.tsx:12:5",
    ].join("\n"),
  );
  assert.equal(inspectSource(el), "~src/Card.tsx:12:5");
  let deep = { localName: "div", parentElement: null };
  const origDoc = globalThis.document;
  const body = { localName: "body", parentElement: null, children: [] };
  let cur = body;
  for (let i = 0; i < 150; i++) {
    const child = { localName: "section", parentElement: cur, children: [] };
    cur.children = [child];
    cur = child;
  }
  deep = cur;
  globalThis.document = { body };
  try {
    assert.equal(instance(deep), "");
  } finally {
    globalThis.document = origDoc;
  }
});

test("production build carries no designer markers", async () => {
  const built = await build({
    root: resolve("tests/fixture"),
    build: { write: false },
    logLevel: "silent",
  });
  for (const file of built.output)
    assert.doesNotMatch(
      String(file.code || file.source),
      /data-midas-source|data-midas-component|__midas|midas/,
    );
});

const tail = 'src="/__midas/overlay.js"></script></body>';
async function withHost(opts, run) {
  const host = await createHost({ queue: new Queue(), token: "t", ...opts });
  const get = (p, init) =>
    fetch(new URL(p, host.url), { redirect: "manual", ...init });
  try {
    assert.equal(
      (await get("/__midas", { method: "POST", body: "{}" })).status,
      403,
    );
    assert.match(await (await get("/__midas/overlay.js")).text(), /midas/);
    await run(get);
  } finally {
    await host.close();
  }
}

test("static host serves instrumented HTML/HTM, allows .well-known, MIME types and hides dotfiles", async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), "midas-host-"));
  fs.writeFileSync(join(tmp, "index.htm"), "<body><h1>Static</h1></body>");
  fs.writeFileSync(join(tmp, "app.wasm"), "\0asm");
  fs.writeFileSync(join(tmp, ".env"), "SECRET=1");
  fs.mkdirSync(join(tmp, ".well-known"));
  fs.writeFileSync(join(tmp, ".well-known", "assetlinks.json"), "[]");
  fs.writeFileSync(join(tmp, ".well-known", ".hidden"), "NO");
  fs.mkdirSync(join(tmp, "sub"));
  fs.writeFileSync(join(tmp, "sub", ".secret"), "SECRET=2");
  try {
    await withHost({ root: tmp }, async (get) => {
      const pageRes = await get("/");
      const page = await pageRes.text();
      assert(page.endsWith(tail));
      assert.match(pageRes.headers.get("content-type"), /text\/html/);
      assert.match(page, /<h1 data-midas-source="index.htm:1:7">/);
      assert.equal(
        (await get("/app.wasm")).headers.get("content-type"),
        "application/wasm",
      );
      assert.equal((await get("/.well-known/assetlinks.json")).status, 200);
      assert.equal((await get("/.well-known/.hidden")).status, 404);
      assert.equal((await get("/.env")).status, 404);
      assert.equal((await get("/sub%5c.secret")).status, 404);
      assert.equal((await get("/..%2f..%2fetc/hosts")).status, 404);
      assert.equal((await get("/%E0%A4%A")).status, 400);
      assert.equal((await get("/index.htm", { method: "DELETE" })).status, 405);
      const ovHead = await get("/__midas/overlay.js", { method: "HEAD" });
      assert.equal(ovHead.status, 200);
      assert.equal(await ovHead.text(), "");
      const ovPost = await get("/__midas/overlay.js", { method: "POST" });
      assert.equal(ovPost.status, 405);
      assert.equal(ovPost.headers.get("allow"), "GET, HEAD");
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("loopback and inject enforce local HTTP and safe HTML injection", () => {
  assert.equal(loopback("http://localhost:3000").hostname, "localhost");
  assert.equal(loopback("http://127.0.0.1:5173").hostname, "127.0.0.1");
  assert.equal(loopback("http://[::1]:3000").hostname, "[::1]");
  for (const bad of [
    "https://127.0.0.1:3000",
    "http://example.com",
    "http://169.254.169.254",
    "http://0.0.0.0:3000",
    "http://127.0.0.2:3000",
  ])
    assert.throws(() => loopback(bad));
  const upper = inject("<HTML><BODY><p>Hi</p></BODY></HTML>");
  assert.match(upper, /<script[^>]*><\/script><\/BODY><\/HTML>$/);
  const inScript = inject('<script>const s="</body>";</script><body>x</body>');
  assert.match(inScript, /const s="<\/body>";<\/script><body>x<script/);
});

test("queue middleware enforces origin, host, token, content-type, size, cap and cancel", async () => {
  const q = new Queue();
  const host = await createHost({ queue: q, token: "secret-tok" });
  const endpoint = new URL("/__midas", host.url);
  const rawPost = (headers, body) =>
    new Promise((ok, fail) => {
      const req = http.request(endpoint, { method: "POST", headers }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          ok({
            status: res.statusCode,
            text: Buffer.concat(chunks).toString(),
          }),
        );
      });
      req.on("error", fail);
      req.end(body);
    });
  const okHeaders = {
    origin: endpoint.origin,
    host: endpoint.host,
    authorization: "Bearer secret-tok",
    "content-type": "application/json",
  };
  try {
    assert.equal(
      (await rawPost({ ...okHeaders, host: "evil.com" }, '{"action":"poll"}'))
        .status,
      403,
    );
    assert.equal(
      (
        await rawPost(
          { ...okHeaders, authorization: "Bearer wrong" },
          '{"action":"poll"}',
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await rawPost(
          { ...okHeaders, "content-type": "text/plain" },
          '{"action":"poll"}',
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await rawPost(
          { ...okHeaders, "content-type": "application/json; charset=utf-8" },
          '{"action":"poll"}',
        )
      ).status,
      200,
    );
    const big = await rawPost(okHeaders, "x".repeat(131073));
    assert.equal(big.status, 413);
    assert.match(JSON.parse(big.text).error, /too large/i);
    const id = randomUUID();
    const sel = {
      viewport: [100, 100],
      scroll: [0, 0],
      items: [],
      scope: "instance",
      changes: {},
    };
    const mkKeys = (n) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => ["k" + i, "1px"]));
    assert.throws(() =>
      q.receive({
        action: "submit",
        id: randomUUID(),
        prompt: "too many styles",
        selection: {
          ...sel,
          items: [
            {
              source: null,
              component: null,
              tag: "div",
              path: "body > div",
              classes: "",
              box: [0, 0, 1, 1],
              styles: mkKeys(65),
              variables: {},
              parents: [],
              scroll: [],
              related: [],
            },
          ],
        },
      }),
    );
    q.receive({
      action: "submit",
      id: randomUUID(),
      prompt: "max styles ok",
      selection: {
        ...sel,
        items: [
          {
            source: null,
            component: null,
            tag: "div",
            path: "body > div",
            classes: "",
            box: [0, 0, 1, 1],
            styles: mkKeys(64),
            variables: mkKeys(64),
            parents: [],
            scroll: [],
            related: [],
          },
        ],
      },
    });
    q.jobs.clear();
    q.receive({ action: "submit", id, prompt: "first", selection: sel });
    q.next();
    q.update(id, "done", "done");
    const cancelRes = await rawPost(
      okHeaders,
      JSON.stringify({ action: "cancel", id }),
    );
    assert.equal(cancelRes.status, 200);
    assert.equal(JSON.parse(cancelRes.text).jobs[0].status, "done");
    for (let i = 0; i < 99; i++) {
      const jid = randomUUID();
      q.receive({ action: "submit", id: jid, prompt: "p" + i, selection: sel });
      q.next();
      q.update(jid, "ok", "done");
    }
    const extra = randomUUID();
    q.receive({ action: "submit", id: extra, prompt: "evict", selection: sel });
    assert.equal(q.jobs.size, 100);
    assert(!q.jobs.has(id));
    q.jobs.clear();
    for (let i = 0; i < 100; i++)
      q.receive({
        action: "submit",
        id: randomUUID(),
        prompt: "q" + i,
        selection: sel,
      });
    assert.throws(
      () =>
        q.receive({
          action: "submit",
          id: randomUUID(),
          prompt: "overflow",
          selection: sel,
        }),
      /Queue full/,
    );
    const fullRes = await rawPost(
      okHeaders,
      JSON.stringify({
        action: "submit",
        id: randomUUID(),
        prompt: "overflow http",
        selection: sel,
      }),
    );
    assert.equal(fullRes.status, 429);
    assert.deepEqual(JSON.parse(fullRes.text), { error: "Queue full" });
  } finally {
    await host.close();
  }
});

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
      assert(
        (await (await get("/zipped")).text()).startsWith("<body>z<script"),
      );
      assert(
        (await (await get("/brotli")).text()).startsWith("<body>b<script"),
      );
      assert(
        (await (await get("/deflated")).text()).startsWith("<body>d<script"),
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

test("plugin manifests match package.json version", () => {
  execFileSync(process.execPath, ["scripts/sync-version.js", "--check"]);
});

test("server.json agrees with package.json", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const server = JSON.parse(fs.readFileSync("server.json", "utf8"));
  assert.equal(server.name, pkg.mcpName);
  assert.equal(server.version, pkg.version);
  assert.deepEqual(
    server.packages.map((p) => [p.registryType, p.identifier, p.version]),
    [["npm", pkg.name, pkg.version]],
  );
});

test("MCP server is usable from instructions and tool metadata alone", async () => {
  const client = new Client({ name: "midas-unit", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
    }),
  );
  const empty = fs.mkdtempSync(join(os.tmpdir(), "midas-empty-"));
  const staticApp = fs.mkdtempSync(join(os.tmpdir(), "midas-static-mcp-"));
  fs.writeFileSync(join(staticApp, "index.html"), "<body><h1>Hi</h1></body>");
  const upstream = http
    .createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<body><h1>Proxy App</h1></body>");
    })
    .listen(0, "127.0.0.1");
  await new Promise((ok) => upstream.once("listening", ok));
  const upstreamUrl = "http://127.0.0.1:" + upstream.address().port;
  try {
    const instructions = client.getInstructions();
    assert.match(instructions, /open_design/);
    assert.match(instructions, /wait_for_request/);
    const { tools } = await client.listTools();
    assert.equal(tools.length, 9);
    // Agent-facing text stays framework-neutral.
    assert.doesNotMatch(instructions + JSON.stringify(tools), /vite/i);
    for (const t of tools) {
      assert(t.title, t.name + " title");
      assert.equal(t.annotations?.openWorldHint, false, t.name);
      for (const [key, prop] of Object.entries(t.inputSchema.properties ?? {}))
        assert(prop.description, t.name + "." + key + " description");
    }
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    for (const name of [
      "get_selection",
      "get_pending_requests",
      "review_design",
    ])
      assert.equal(byName[name].annotations.readOnlyHint, true, name);
    assert.equal(byName.apply_design.annotations.destructiveHint, true);
    const seconds = byName.wait_for_request.inputSchema.properties.seconds;
    assert.equal(seconds.default, 25);
    assert.equal(seconds.maximum, 25);
    assert((await client.callTool({ name: "get_selection" })).isError);
    assert.deepEqual(
      JSON.parse(
        (await client.callTool({ name: "close_design" })).content[0].text,
      ),
      { status: "closed" },
    );
    const r = await client.callTool({
      name: "open_design",
      arguments: { project: empty, browser: false },
    });
    assert(r.isError);
    assert.match(r.content[0].text, /cannot serve .* dev server/);
    // Proxy mode lifecycle: no draft, review/apply explain draftless, AbortSignal returns idle.
    const proxied = JSON.parse(
      (
        await client.callTool({
          name: "open_design",
          arguments: { project: empty, url: upstreamUrl, browser: false },
        })
      ).content[0].text,
    );
    assert.equal(proxied.draft, undefined);
    assert.match(
      await (await fetch(proxied.url.split("#")[0])).text(),
      /\/__midas\/overlay\.js/,
    );
    const revErr = await client.callTool({ name: "review_design" });
    assert(revErr.isError);
    assert.match(revErr.content[0].text, /No draft/);
    const appErr = await client.callTool({
      name: "apply_design",
      arguments: { revision: "0".repeat(64) },
    });
    assert(appErr.isError);
    assert.match(appErr.content[0].text, /No draft/);
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 150);
    await assert.rejects(
      client.callTool(
        { name: "wait_for_request", arguments: { seconds: 5 } },
        undefined,
        { signal: ac.signal },
      ),
    );
    // Session must remain open after a single cancelled wait_for_request.
    const idleWait = JSON.parse(
      (
        await client.callTool({
          name: "wait_for_request",
          arguments: { seconds: 1 },
        })
      ).content[0].text,
    );
    assert.equal(idleWait.status, "idle");
    const waitingToClose = client.callTool({
      name: "wait_for_request",
      arguments: { seconds: 10 },
    });
    await new Promise((ok) => setTimeout(ok, 100));
    await client.callTool({ name: "close_design" });
    assert.equal(
      JSON.parse((await waitingToClose).content[0].text).status,
      "closed",
    );
    // Static mode: queued jobs block apply_design and resumed drafts surface via open_design.
    const opened = JSON.parse(
      (
        await client.callTool({
          name: "open_design",
          arguments: { project: staticApp, browser: false },
        })
      ).content[0].text,
    );
    fs.writeFileSync(
      join(opened.draft, "index.html"),
      "<body><h1>Draft</h1></body>",
    );
    const endpoint = new URL("/__midas", opened.url);
    const token = opened.url.split("#midas=")[1];
    const reqId = randomUUID();
    await fetch(endpoint, {
      method: "POST",
      headers: {
        origin: endpoint.origin,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "submit",
        id: reqId,
        prompt: "Change title",
        selection: {
          viewport: [100, 100],
          scroll: [0, 0],
          items: [],
          scope: "instance",
          changes: {},
        },
      }),
    });
    const rev = JSON.parse(
      (await client.callTool({ name: "review_design" })).content[0].text,
    ).revision;
    const blocked = await client.callTool({
      name: "apply_design",
      arguments: { revision: rev },
    });
    assert(blocked.isError);
    assert.match(blocked.content[0].text, /Finish pending edits/);
    const claimed = JSON.parse(
      (
        await client.callTool({
          name: "wait_for_request",
          arguments: { seconds: 1 },
        })
      ).content[0].text,
    );
    assert.equal(claimed.id, reqId);
    await client.callTool({
      name: "finish_request",
      arguments: { id: reqId, feedback: "Could not edit", success: false },
    });
    assert.equal(
      JSON.parse(
        (await client.callTool({ name: "get_pending_requests" })).content[0]
          .text,
      )[0].status,
      "failed",
    );
    await client.callTool({ name: "close_design" });
    const reopened = JSON.parse(
      (
        await client.callTool({
          name: "open_design",
          arguments: { project: staticApp, browser: false },
        })
      ).content[0].text,
    );
    assert.deepEqual(reopened.resumed, ["index.html"]);
    await client.callTool({ name: "close_design" });
    // Race check: close_design while open_design is in flight must not leak a session.
    const opening = client.callTool({
      name: "open_design",
      arguments: { project: staticApp, browser: false },
    });
    const closing = client.callTool({ name: "close_design" });
    await Promise.allSettled([opening, closing]);
    assert((await client.callTool({ name: "get_selection" })).isError);
    const afterRace = await client.callTool({
      name: "open_design",
      arguments: { project: staticApp, browser: false },
    });
    assert(!afterRace.isError, afterRace.content[0].text);
    await client.callTool({ name: "close_design" });
  } finally {
    upstream.close();
    await client.close();
    fs.rmSync(empty, { recursive: true, force: true });
    fs.rmSync(staticApp, { recursive: true, force: true });
  }
});

test("draft excludes secrets, keeps nested src/dist, locks concurrent sessions, resumes fallback and rolls back created dirs", () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-sec-"));
  fs.writeFileSync(join(project, "a.css"), "a{}");
  fs.writeFileSync(join(project, ".env"), "SECRET=1");
  fs.writeFileSync(join(project, ".env.local"), "SECRET=2");
  fs.writeFileSync(join(project, ".npmrc"), "//registry/:_authToken=1");
  fs.writeFileSync(join(project, ".netrc"), "machine x");
  fs.writeFileSync(join(project, "credentials.json"), "{}");
  fs.writeFileSync(join(project, "cert.pem"), "PEM");
  fs.writeFileSync(join(project, "priv.key"), "KEY");
  fs.writeFileSync(join(project, "id_rsa"), "SSH");
  fs.mkdirSync(join(project, "dist"));
  fs.writeFileSync(join(project, "dist", "bundle.js"), "root-dist");
  fs.mkdirSync(join(project, "src", "dist"), { recursive: true });
  fs.writeFileSync(join(project, "src", "dist", "keep.js"), "nested-dist");
  fs.writeFileSync(join(project, "blocker"), "not a dir");
  try {
    const d = createDraft(project);
    for (const secret of [
      ".env",
      ".env.local",
      ".npmrc",
      ".netrc",
      "credentials.json",
      "cert.pem",
      "priv.key",
      "id_rsa",
    ])
      assert(!fs.existsSync(join(d.root, secret)), secret);
    assert(!fs.existsSync(join(d.root, "dist", "bundle.js")));
    assert(fs.existsSync(join(d.root, "src", "dist", "keep.js")));
    // Live lock blocks concurrent session.
    assert.throws(() => createDraft(project), /locked by running process/);
    // Rollback cleans newly created directories on failure.
    fs.writeFileSync(join(d.root, "a.css"), "a{color:blue}");
    fs.mkdirSync(join(d.root, "freshdir", "sub"), { recursive: true });
    fs.writeFileSync(join(d.root, "freshdir", "sub", "f.css"), "f{}");
    fs.rmSync(join(d.root, "blocker"));
    fs.mkdirSync(join(d.root, "blocker"));
    fs.writeFileSync(join(d.root, "blocker", "new.css"), "x{}");
    const rev = d.review().revision;
    assert.throws(() => d.apply(rev));
    assert.equal(fs.readFileSync(join(project, "a.css"), "utf8"), "a{}");
    assert(!fs.existsSync(join(project, "freshdir")));
    fs.rmSync(join(d.root, "freshdir"), { recursive: true, force: true });
    fs.rmSync(join(d.root, "blocker"), { recursive: true, force: true });
    fs.writeFileSync(join(d.root, "blocker"), "not a dir");
    fs.rmSync(join(d.root, "a.css"));
    const delRev = d.review().revision;
    assert.throws(() => d.apply(delRev), /File deletion unsupported/);
    fs.writeFileSync(join(d.root, "a.css"), "a{}");
    const linkTarget = fs.mkdtempSync(join(os.tmpdir(), "midas-link-"));
    try {
      fs.symlinkSync(linkTarget, join(d.root, "linked"), "junction");
      assert.throws(() => d.review(), /Unsupported draft link/);
      fs.rmSync(join(d.root, "linked"), { recursive: true, force: true });
      fs.mkdirSync(join(d.root, "newdir"));
      fs.writeFileSync(join(d.root, "newdir", "x.css"), "x{}");
      fs.symlinkSync(linkTarget, join(project, "newdir"), "junction");
      const linkRev = d.review().revision;
      assert.throws(() => d.apply(linkRev), /Unsafe link/);
    } finally {
      fs.rmSync(linkTarget, { recursive: true, force: true });
    }
    d.close();
    // Stale PID lock is recovered automatically.
    const lockPath = join(project, ".midas-drafts", "session.lock");
    fs.mkdirSync(dirnameFallback(lockPath), { recursive: true });
    fs.writeFileSync(lockPath, JSON.stringify({ pid: 99999999, time: 0 }));
    const recovered = createDraft(project);
    recovered.close();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

function dirnameFallback(p) {
  return resolve(p, "..");
}

test("fallback session-* draft persists baseline and resumes", () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-fb-"));
  fs.writeFileSync(join(project, "index.html"), "<h1>Orig</h1>");
  const base = join(project, ".midas-drafts");
  const fb = join(base, "session-abc123");
  fs.mkdirSync(fb, { recursive: true });
  fs.writeFileSync(join(fb, "index.html"), "<h1>Fallback</h1>");
  try {
    const first = createDraft(project);
    assert.equal(first.resumed, false);
    first.close();
    // Simulate a fallback draft with its persisted baseline next to it.
    fs.mkdirSync(fb, { recursive: true });
    fs.writeFileSync(join(fb, "index.html"), "<h1>Fallback Edit</h1>");
    fs.writeFileSync(
      fb + ".baseline.json",
      JSON.stringify([
        [
          "index.html",
          createHash("sha256")
            .update(fs.readFileSync(join(project, "index.html")))
            .digest("hex"),
        ],
      ]),
    );
    const resumed = createDraft(project);
    assert.equal(resumed.resumed, true);
    assert.equal(resumed.root, fb);
    assert.deepEqual(resumed.review().files, ["index.html"]);
    resumed.apply(resumed.review().revision);
    assert.equal(
      fs.readFileSync(join(project, "index.html"), "utf8"),
      "<h1>Fallback Edit</h1>",
    );
    resumed.close();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("an unapplied draft resumes and follows untouched originals", () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-"));
  fs.writeFileSync(join(project, "a.css"), "a{}");
  fs.writeFileSync(join(project, "b.css"), "b{}");
  try {
    const first = createDraft(project);
    fs.writeFileSync(join(first.root, "a.css"), "a{color:red}");
    assert(first.close().draft, "pending edits keep the draft");
    fs.writeFileSync(join(project, "b.css"), "b{margin:0}");
    const second = createDraft(project);
    assert.equal(second.resumed, true);
    assert.deepEqual(second.review().files, ["a.css"]);
    assert.equal(
      fs.readFileSync(join(second.root, "b.css"), "utf8"),
      "b{margin:0}",
    );
    second.apply(second.review().revision);
    assert.equal(
      fs.readFileSync(join(project, "a.css"), "utf8"),
      "a{color:red}",
    );
    assert.deepEqual(second.close(), {});
    assert(!fs.existsSync(join(project, ".midas-drafts")));
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("review and close see an edit that keeps size and mtime", () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-draft-"));
  fs.writeFileSync(join(project, "a.css"), "a{color:red}");
  try {
    const d = createDraft(project);
    const file = join(d.root, "a.css");
    const time = new Date(1700000000000);
    fs.utimesSync(file, time, time);
    assert.deepEqual(d.review(true).files, []);
    fs.writeFileSync(file, "a{color:tan}");
    fs.utimesSync(file, time, time);
    assert.deepEqual(d.review().files, ["a.css"]);
    assert(d.close().draft, "the edited draft is kept");
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("runner helpers detect PM/scripts, parse ANSI URLs and surface early exit output", async () => {
  assert.equal(hasDevScript({ scripts: { dev: "vite" } }), "dev");
  assert.equal(hasDevScript({ scripts: { start: "node s.js" } }), "start");
  assert.equal(hasDevScript({ scripts: { build: "tsc" } }), null);
  assert.equal(
    stripAnsi("\x1b[32mhttp://127.0.0.1:4321\x1b[0m"),
    "http://127.0.0.1:4321",
  );
  assert.equal(
    parseLocalUrl("Local: \x1b[36mhttp://localhost:5173/\x1b[0m").origin,
    "http://localhost:5173",
  );
  assert.equal(parseLocalUrl("http://example.com:3000"), null);
  const pmDir = fs.mkdtempSync(join(os.tmpdir(), "midas-pm-"));
  try {
    assert.equal(detectPackageManager(pmDir), "npm");
    fs.writeFileSync(join(pmDir, "pnpm-lock.yaml"), "");
    assert.equal(detectPackageManager(pmDir), "pnpm");
    fs.rmSync(join(pmDir, "pnpm-lock.yaml"));
    fs.writeFileSync(join(pmDir, "yarn.lock"), "");
    assert.equal(detectPackageManager(pmDir), "yarn");
    fs.rmSync(join(pmDir, "yarn.lock"));
    fs.writeFileSync(join(pmDir, "bun.lock"), "");
    assert.equal(detectPackageManager(pmDir), "bun");
    await assert.rejects(
      startDevServer(pmDir, pmDir, {
        command: `"${process.execPath}" -e "console.error('boom-stderr');process.exit(2)"`,
      }),
      /boom-stderr/,
    );
  } finally {
    fs.rmSync(pmDir, { recursive: true, force: true });
  }
});

test("draft.diff returns unified diffs for modified/new files, truncates large diffs and ignores .astro/.angular", () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-diff-"));
  fs.writeFileSync(join(project, "a.css"), "h1{color:red}\n");
  try {
    const d = createDraft(project);
    fs.writeFileSync(join(d.root, "a.css"), "h1{color:blue}\n");
    fs.writeFileSync(join(d.root, "new.css"), "p{margin:0}\n");
    fs.mkdirSync(join(d.root, ".astro"));
    fs.writeFileSync(join(d.root, ".astro", "cache.js"), "x");
    fs.mkdirSync(join(d.root, ".angular"));
    fs.writeFileSync(join(d.root, ".angular", "cache.js"), "y");
    assert.deepEqual(d.review().files, ["a.css", "new.css"]);
    const diff = d.diff();
    assert.match(diff, /-h1\{color:red\}/);
    assert.match(diff, /\+h1\{color:blue\}/);
    assert.match(diff, /\+p\{margin:0\}/);
    fs.writeFileSync(join(d.root, "big.txt"), "line\n".repeat(400));
    const truncated = d.diff(200);
    assert.match(truncated, /diff truncated at 200 bytes/);
    d.close();
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});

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

test("cancelling a claimed request restores the draft and keeps earlier edits", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-cancel-"));
  for (const [name, text] of [
    ["index.html", "<h1>x</h1>"],
    ["a.css", "a{}"],
    ["b.css", "b{}"],
    ["c.css", "c{}"],
  ])
    fs.writeFileSync(join(project, name), text);
  const client = new Client({ name: "midas-cancel-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
    }),
  );
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    if (r.isError) throw Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  try {
    const { url, draft } = await call("open_design", {
      project,
      browser: false,
    });
    const [base, token] = url.split("#midas=");
    const post = async (body) => {
      const res = await fetch(new URL("/__midas", base), {
        method: "POST",
        headers: {
          origin: new URL(base).origin,
          authorization: "Bearer " + token,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    const submit = async () => {
      const id = randomUUID();
      await post({
        action: "submit",
        id,
        prompt: "p",
        selection: {
          viewport: [1, 1],
          scroll: [0, 0],
          items: [],
          scope: "instance",
          changes: {},
        },
      });
      return id;
    };
    const claim = async () => {
      const id = await submit();
      assert.equal((await call("wait_for_request", { seconds: 1 })).id, id);
      return id;
    };
    const write = (name, text) => fs.writeFileSync(join(draft, name), text);
    const read = (name) => fs.readFileSync(join(draft, name), "utf8");
    const first = await claim();
    write("a.css", "a{color:red}");
    await call("finish_request", { id: first, feedback: "" });
    const second = await claim();
    write("a.css", "a{color:tan}");
    write("b.css", "b{color:tan}");
    write("new.css", "n{}");
    fs.rmSync(join(draft, "c.css"));
    await post({ action: "cancel", id: second });
    await assert.rejects(
      call("finish_request", { id: second, feedback: "" }),
      /already restored: (?=.*a\.css)(?=.*b\.css)(?=.*c\.css)(?=.*new\.css)/,
    );
    assert.equal(read("a.css"), "a{color:red}");
    const undone = join(project, ".midas-drafts", "cancelled");
    assert.equal(
      fs.readFileSync(join(undone, "a.css"), "utf8"),
      "a{color:tan}",
    );
    assert.equal(fs.readFileSync(join(undone, "new.css"), "utf8"), "n{}");
    assert.equal(read("b.css"), "b{}");
    assert.equal(read("c.css"), "c{}");
    assert(!fs.existsSync(join(draft, "new.css")));
    assert.equal((await post({ action: "poll" })).draft, 1);
    // An original that changed meanwhile cannot be restored: the agent is told.
    const third = await claim();
    write("b.css", "b{color:tan}");
    fs.writeFileSync(join(project, "b.css"), "b{margin:0}");
    await post({ action: "cancel", id: third });
    await assert.rejects(
      call("send_feedback", { id: third, feedback: "" }),
      /Revert your edits yourself in: b\.css/,
    );
    assert.equal(read("b.css"), "b{color:tan}");
    // Two requests claimed at once: edits cannot be told apart, so nothing is touched.
    const fourth = await claim();
    const fifth = await claim();
    write("c.css", "c{color:tan}");
    for (const id of [fourth, fifth]) {
      await post({ action: "cancel", id });
      await assert.rejects(
        call("finish_request", { id, feedback: "" }),
        /revert any edit/,
      );
    }
    assert.equal(read("c.css"), "c{color:tan}");
    await call("close_design");
  } finally {
    await client.close();
    fs.rmSync(project, { recursive: true, force: true });
  }
});

test("MCP managed mode runs dev command inside draft, returns diff in review_design and protects originals until apply", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-managed-"));
  fs.writeFileSync(
    join(project, "server.mjs"),
    `import http from "node:http";
import fs from "node:fs";
const s = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<body>" + fs.readFileSync("index.html", "utf8") + "</body>");
});
s.listen(Number(process.env.PORT), "127.0.0.1", () => {
  console.log("Listening at http://127.0.0.1:" + s.address().port);
});\n`,
  );
  fs.writeFileSync(join(project, "index.html"), "<h1>Original</h1>\n");
  const client = new Client({ name: "midas-managed-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
    }),
  );
  try {
    const opened = JSON.parse(
      (
        await client.callTool({
          name: "open_design",
          arguments: {
            project,
            command: `"${process.execPath}" server.mjs`,
            browser: false,
          },
        })
      ).content[0].text,
    );
    assert(opened.draft);
    fs.writeFileSync(
      join(opened.draft, "index.html"),
      "<h1>Draft Managed</h1>\n",
    );
    assert.equal(
      fs.readFileSync(join(project, "index.html"), "utf8"),
      "<h1>Original</h1>\n",
    );
    assert.match(
      await (await fetch(opened.url.split("#")[0])).text(),
      /Draft Managed/,
    );
    const rev = JSON.parse(
      (await client.callTool({ name: "review_design" })).content[0].text,
    );
    assert.deepEqual(rev.files, ["index.html"]);
    assert.match(rev.diff, /-<h1>Original<\/h1>/);
    assert.match(rev.diff, /\+<h1>Draft Managed<\/h1>/);
    await client.callTool({
      name: "apply_design",
      arguments: { revision: rev.revision },
    });
    assert.equal(
      fs.readFileSync(join(project, "index.html"), "utf8"),
      "<h1>Draft Managed</h1>\n",
    );
    await client.callTool({ name: "close_design" });
  } finally {
    await client.close();
    fs.rmSync(project, { recursive: true, force: true });
  }
});
