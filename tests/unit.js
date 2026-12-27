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
import { Diagnostics } from "../src/diagnostics.js";
import { instrumentHtml } from "../src/instrument.js";
import { waitSeconds } from "../src/wait.js";
import { createHost, inject, isFullDocument, loopback } from "../src/host.js";
import { toHex } from "../src/inspector/fields.js";
import {
  source as inspectSource,
  instance,
} from "../src/inspector/identity.js";
import { createDraft } from "../src/draft.js";
import {
  extractGazeFeatures,
  extractPoseInfo,
  FEATURE_DIM,
  OneEuroFilter,
  GazeCalibrator,
  trimAnchorBurst,
} from "../src/inspector/gaze-math.js";
import { preprocessEyeRoiPixels } from "../src/gaze-preprocess.js";
import {
  GAZE_ASSETS,
  gazeStatus,
  readGazeAsset,
  readGazeProfile,
  writeGazeProfile,
  deleteGazeProfile,
} from "../src/gaze-models.js";
import {
  hasDevScript,
  detectPackageManager,
  stripAnsi,
  localUrls,
  probeLocalWebServer,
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
    assert.equal(tools.length, 10);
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
      "get_diagnostics",
      "review_design",
    ])
      assert.equal(byName[name].annotations.readOnlyHint, true, name);
    assert.equal(byName.apply_design.annotations.destructiveHint, true);
    const seconds = byName.wait_for_request.inputSchema.properties.seconds;
    assert.equal(seconds.default, undefined);
    assert.equal(seconds.maximum, 1800);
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
    const claimed = JSON.parse(
      (
        await client.callTool({
          name: "wait_for_request",
          arguments: { seconds: 1 },
        })
      ).content[0].text,
    );
    assert.equal(claimed.id, reqId);
    const blocked = await client.callTool({
      name: "apply_design",
      arguments: { revision: rev },
    });
    assert(blocked.isError);
    assert.match(blocked.content[0].text, /Finish pending edits/);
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
    const kept = fs.readFileSync(join(project, "blocker"), "utf8");
    // The last write fails because the project has a file where the draft has a folder.
    fs.mkdirSync(join(d.root, "zdir"));
    fs.writeFileSync(join(d.root, "zdir", "new.css"), "x{}");
    fs.writeFileSync(join(project, "zdir"), "not a dir");
    const rev = d.review().revision;
    assert.throws(() => d.apply(rev));
    assert.equal(fs.readFileSync(join(project, "a.css"), "utf8"), "a{}");
    assert(!fs.existsSync(join(project, "freshdir")));
    assert.equal(fs.readFileSync(join(project, "blocker"), "utf8"), kept);
    fs.rmSync(join(project, "zdir"));
    fs.rmSync(join(d.root, "zdir"), { recursive: true, force: true });
    fs.rmSync(join(d.root, "freshdir"), { recursive: true, force: true });
    fs.writeFileSync(join(d.root, "blocker"), kept);
    fs.rmSync(join(d.root, "a.css"));
    const delRev = d.review().revision;
    fs.writeFileSync(join(project, "a.css"), "a{margin:0}");
    assert.throws(() => d.apply(delRev), /Project conflict/);
    fs.writeFileSync(join(project, "a.css"), "a{}");
    assert.match(d.diff(), /-a\{\}/);
    assert.deepEqual(d.apply(delRev), { applied: ["a.css"] });
    assert(!fs.existsSync(join(project, "a.css")));
    assert.deepEqual(d.review().files, []);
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
    localUrls(
      "api http://127.0.0.1:4000 Local: \x1b[36mhttp://0.0.0.0:5173/\x1b[0m",
    ).join(),
    "http://127.0.0.1:4000/,http://localhost:5173/",
  );
  assert.deepEqual(localUrls("http://example.com:3000"), []);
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
    // A second cancelled version does not replace the first.
    const again = await claim();
    write("a.css", "a{color:pink}");
    await post({ action: "cancel", id: again });
    await assert.rejects(call("finish_request", { id: again, feedback: "" }));
    assert.deepEqual(
      ["a.css", "a.css.1"].map((f) => fs.readFileSync(join(undone, f), "utf8")),
      ["a{color:tan}", "a{color:pink}"],
    );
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
    const fifth = await submit();
    // The open one comes back first, in case its result was lost.
    assert.equal((await call("wait_for_request", { seconds: 1 })).id, fourth);
    assert.equal((await call("wait_for_request", { seconds: 1 })).id, fifth);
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
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

test("the wait is long only where the client allows it", () => {
  const runtime = "C:\\Users\\me\\.midas\\runtime\\ab12\\src\\server.js";
  assert.equal(waitSeconds("claude-code", "x"), 1800);
  assert.equal(waitSeconds("codex-mcp-client", runtime), 1800);
  assert.equal(waitSeconds("codex-mcp-client", "/x/midas-ui/cli.js"), 50);
  assert.equal(waitSeconds("antigravity-client", runtime), 1800);
  assert.equal(waitSeconds("antigravity-client", "/x/midas-ui/cli.js"), 150);
  assert.equal(waitSeconds("cursor-vscode", runtime), 25);
  assert.equal(waitSeconds(undefined, undefined), 25);
});

test("backend failures and a dead dev server reach the agent once, without query strings", async () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-diag-"));
  fs.writeFileSync(join(project, ".env"), "DB=secret");
  fs.writeFileSync(
    join(project, "server.mjs"),
    `import http from "node:http";
http.createServer((req, res) => {
  if (req.url.startsWith("/api")) {
    console.error("ECONNREFUSED 127.0.0.1:5432");
    res.writeHead(500, { "content-type": "application/json" });
    return res.end('{"error":"database is down"}');
  }
  if (req.url === "/crash") { res.end("bye"); return setTimeout(() => process.exit(3), 50); }
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<body>ok</body>");
}).listen(Number(process.env.PORT), "127.0.0.1");\n`,
  );
  const client = new Client({ name: "midas-diag-test", version: "1" });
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
    const opened = await call("open_design", {
      project,
      command: `"${process.execPath}" server.mjs`,
      browser: false,
    });
    assert.equal(opened.project, resolve(project));
    assert.deepEqual(opened.notInDraft, [".env"]);
    assert.deepEqual(await call("wait_for_request", { seconds: 1 }), {
      status: "idle",
    });
    const base = opened.url.split("#")[0];
    const api = await fetch(base + "api/users?token=secret");
    assert.equal(api.status, 500);
    assert.equal(await api.text(), '{"error":"database is down"}');
    const { context } = await call("wait_for_request", { seconds: 1 });
    assert.equal(
      context.problems[0].message,
      'GET /api/users 500: {"error":"database is down"}',
    );
    assert.equal(context.devServer.running, true);
    assert.match(context.devServer.output, /ECONNREFUSED/);
    assert.equal(
      (await call("wait_for_request", { seconds: 1 })).context,
      undefined,
    );
    await (await fetch(base + "crash")).text();
    await new Promise((ok) => setTimeout(ok, 1000));
    const after = await call("get_diagnostics");
    assert.equal(after.devServer.running, false);
    assert.match(after.devServer.restart, /close_design/);
    assert(after.problems.some((x) => /exited with code 3/.test(x.message)));
    await call("close_design");
  } finally {
    await client.close();
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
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
    fs.rmSync(project, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  }
});

// A temp project, optionally a git repository, removed at the end.
async function withProject(files, run, git = false) {
  const dir = fs.realpathSync.native(
    fs.mkdtempSync(join(os.tmpdir(), "midas-case-")),
  );
  const at = (...p) => join(dir, ...p);
  try {
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(join(at(name), ".."), { recursive: true });
      fs.writeFileSync(at(name), text);
    }
    if (git) execFileSync("git", ["init", "-q"], { cwd: dir });
    await run(dir, at);
  } finally {
    // Windows frees the folder of a killed process a moment later.
    for (let left = 50; ; left--)
      try {
        fs.rmSync(dir, { recursive: true, force: true });
        break;
      } catch (e) {
        if (!left) throw e;
        await pause(200);
      }
  }
}
// The real server over stdio, plus the browser side of the bridge.
async function withMidas(project, run) {
  const client = new Client({ name: "claude-code", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
      stderr: "ignore",
    }),
  );
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    if (r.isError) throw Error(r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  const open = async () => {
    const { url, draft } = await call("open_design", {
      project,
      browser: false,
    });
    const [base, token] = url.split("#midas=");
    const post = async (body) =>
      (
        await fetch(new URL("/__midas", base), {
          method: "POST",
          headers: {
            origin: new URL(base).origin,
            authorization: "Bearer " + token,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        })
      ).json();
    const submit = async (prompt) => {
      const id = randomUUID();
      const selection = {
        viewport: [1, 1],
        scroll: [0, 0],
        items: [],
        scope: "instance",
        changes: {},
      };
      await post({ action: "submit", id, prompt, selection });
      return id;
    };
    return { base, draft, post, submit };
  };
  try {
    await run(call, open);
  } finally {
    await client.close();
  }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test("apply deletes only what the draft deleted, and a failed apply restores everything", async () => {
  await withProject(
    { "theme.js": "old", "b/x.js": "x", "z.txt": "z", "q.sql": "-- a\n-- b\n" },
    (dir, at) => {
      let d = createDraft(dir);
      const inDraft = (...p) => join(d.root, ...p);
      // File to folder, folder to file, and a target that cannot be written.
      fs.rmSync(inDraft("theme.js"));
      fs.mkdirSync(inDraft("theme.js"));
      fs.writeFileSync(inDraft("theme.js", "index.js"), "new");
      fs.rmSync(inDraft("b"), { recursive: true });
      fs.writeFileSync(inDraft("b"), "now a file");
      fs.mkdirSync(inDraft("zz"));
      fs.writeFileSync(inDraft("zz", "n.js"), "n");
      fs.writeFileSync(inDraft("q.sql"), "-- a\n");
      assert.match(d.diff(), /^--- b$/m);
      fs.writeFileSync(at("zz"), "in the way");
      assert.throws(() => d.apply(d.review().revision), /Not a directory/);
      assert.equal(fs.readFileSync(at("theme.js"), "utf8"), "old");
      assert.equal(fs.readFileSync(at("b/x.js"), "utf8"), "x");
      fs.rmSync(at("zz"));
      d.apply(d.review().revision);
      assert.equal(fs.readFileSync(at("theme.js/index.js"), "utf8"), "new");
      assert.equal(fs.readFileSync(at("b"), "utf8"), "now a file");
      d.close();
      // A folder the user replaced by a file does not block the next session.
      d = createDraft(dir);
      fs.writeFileSync(inDraft("z.txt"), "edited");
      d.close();
      fs.rmSync(at("theme.js"), { recursive: true });
      fs.writeFileSync(at("theme.js"), "file again");
      d = createDraft(dir);
      assert.deepEqual(d.review().files, ["z.txt"]);
      assert.equal(fs.readFileSync(inDraft("theme.js"), "utf8"), "file again");
      d.close();
    },
  );
  await withProject(
    {
      "a.css": "a",
      "local.db": "data",
      "Button.js": "b",
      ".gitignore": "gen/",
    },
    (dir, at) => {
      const git = (...args) => execFileSync("git", args, { cwd: dir });
      const sameName = fs.existsSync(at("BUTTON.js"));
      git("add", "-A");
      // The index can hold a second spelling of one file.
      if (sameName) {
        git("config", "core.ignorecase", "false");
        const sha = git("hash-object", "-w", "Button.js").toString().trim();
        git("update-index", "--add", "--cacheinfo", `100644,${sha},button.js`);
      }
      let d = createDraft(dir);
      assert.deepEqual(d.review().files, []);
      // Generated files that git ignores neither show up nor conflict.
      for (const root of [d.root, dir]) {
        fs.mkdirSync(join(root, "gen"));
        fs.writeFileSync(join(root, "gen", "types.ts"), root);
      }
      fs.writeFileSync(join(d.root, "a.css"), "edited");
      assert.deepEqual(d.review().files, ["a.css"]);
      assert.deepEqual(d.review().ignored, [join("gen", "types.ts")]);
      // A file that git stops listing was not deleted by the agent.
      git("rm", "-q", "--cached", "local.db");
      fs.appendFileSync(at(".gitignore"), "\nlocal.db\n");
      d.close();
      d = createDraft(dir);
      assert.deepEqual(d.review().files, ["a.css"]);
      if (sameName)
        fs.renameSync(join(d.root, "Button.js"), join(d.root, "button.js"));
      d.apply(d.review().revision);
      assert.equal(fs.readFileSync(at("local.db"), "utf8"), "data");
      assert.equal(fs.readFileSync(at("a.css"), "utf8"), "edited");
      const button = sameName ? "button.js" : "Button.js";
      assert(fs.readdirSync(dir).includes(button));
      d.close();
      // A lock from before the last boot names a pid that is someone else's now.
      fs.mkdirSync(at(".midas-drafts"), { recursive: true });
      fs.writeFileSync(
        at(".midas-drafts", "session.lock"),
        JSON.stringify({ pid: process.ppid, time: 0 }),
      );
      createDraft(dir).close();
    },
    true,
  );
});

test("a cancelled edit is never applied, and the review page reports what it wrote", async () => {
  await withProject(
    { "index.html": "<h1>x</h1>", "a.css": "a{}", "b.css": "b{}" },
    async (dir, at) => {
      await withMidas(dir, async (call, open) => {
        const { draft, post, submit } = await open();
        const { review } = await post({ action: "poll" });
        const page = async () => (await fetch(review)).text();
        const apply = async (html) =>
          fetch(review, {
            method: "POST",
            headers: { origin: new URL(review).origin },
            body: new URLSearchParams({
              revision: html.match(/value="(\w{64})"/)[1],
            }),
          });
        const id = await submit("x");
        await call("wait_for_request");
        fs.writeFileSync(join(draft, "a.css"), "half done");
        // No button while the agent works.
        assert.doesNotMatch(await page(), /<button/);
        await post({ action: "cancel", id });
        assert.match(await page(), /Nothing to apply/);
        assert.equal(fs.readFileSync(join(draft, "a.css"), "utf8"), "a{}");
        assert.equal(
          (await call("wait_for_request", { seconds: 1 })).status,
          "idle",
        );
        for (const name of ["a.css", "b.css"]) {
          fs.writeFileSync(join(draft, name), "done");
          const html = await page();
          assert.match(await (await apply(html)).text(), /Applied to your/);
          // A reload shows the result; the old form is refused.
          assert.match(await page(), /Applied to your project/);
          assert.equal((await apply(html)).status, 409);
        }
        assert.equal(fs.readFileSync(at("a.css"), "utf8"), "done");
        const told = await call("wait_for_request", { seconds: 1 });
        assert.deepEqual(told.appliedByUser, ["a.css", "b.css"]);
        // A cancelled request nobody finished is undone before the next one.
        const second = await submit("y");
        await call("wait_for_request");
        fs.writeFileSync(join(draft, "a.css"), "half done");
        await post({ action: "cancel", id: second });
        await submit("z");
        assert.equal((await call("wait_for_request")).prompt, "z");
        assert.equal(fs.readFileSync(join(draft, "a.css"), "utf8"), "done");
      });
    },
  );
});

test("only the newest wait listens, a broken page wakes it, and requests survive a reopen", async () => {
  await withProject({ "index.html": "<h1>x</h1>" }, async (dir) => {
    await withMidas(dir, async (call, open) => {
      let { post, submit } = await open();
      const older = call("wait_for_request", { seconds: 20 });
      await pause(200);
      const newer = call("wait_for_request", { seconds: 20 });
      assert.equal((await older).status, "replaced");
      const id = await submit("one");
      assert.equal((await newer).id, id);
      await call("finish_request", { id, feedback: "" });
      const started = Date.now(),
        idle = call("wait_for_request", { seconds: 20 });
      await post({
        action: "poll",
        problems: [{ kind: "page", message: "ReferenceError: boom" }],
      });
      const woken = await idle;
      assert(Date.now() - started < 5000);
      assert.equal(woken.status, "idle");
      assert.equal(woken.context.problems[0].message, "ReferenceError: boom");
      // Many failures: the page error comes first and nothing is lost silently.
      for (let i = 0; i < 3; i++)
        await post({
          action: "poll",
          problems: Array.from({ length: 9 }, (_, n) => ({
            kind: n + i ? "http" : "page",
            message: "problem " + i + n,
          })),
        });
      const { context } = await call("wait_for_request", { seconds: 1 });
      assert.equal(context.problems.length, 15);
      assert.equal(context.problems[0].message, "problem 00");
      assert.match(context.omitted, /^12 more/);
      assert.equal((await call("get_diagnostics")).problems.length, 28);
      await submit("active");
      await call("wait_for_request");
      await submit("queued");
      const closed = await call("close_design");
      assert.deepEqual(closed.unfinished, ["active", "queued"]);
      ({ post, submit } = await open());
      const list = await call("get_pending_requests");
      assert.deepEqual(
        list.map((j) => [j.prompt, j.status, Boolean(j.selection)]),
        [
          ["active", "queued", true],
          ["queued", "queued", true],
        ],
      );
    });
  });
});

test("the host survives bad requests and leaves the app's own traffic alone", async () => {
  await withProject(
    {
      "index.html": "<!doctype html><html><head></head><body>x</body></html>",
      "blog/index.html": "<p>b",
      "old.html": Buffer.from("<head></head><p>a\xe7\xe3o", "latin1"),
    },
    async (dir) => {
      const queue = new Queue();
      const host = await createHost({ queue, token: "t", root: dir });
      const get = (p) => fetch(new URL(p, host.url), { redirect: "manual" });
      try {
        assert.equal((await get("/%00")).status, 500);
        assert.equal(
          (await get("/blog?a=1")).headers.get("location"),
          "/blog/?a=1",
        );
        const old = await get("/old.html");
        assert.equal(old.headers.get("content-type"), "text/html");
        const bytes = Buffer.from(await old.arrayBuffer()).toString("latin1");
        assert(bytes.includes("a\xe7\xe3o"));
        // Errors are recorded before any script of the page runs.
        assert.match(
          await (await get("/")).text(),
          /<head><script src="\/__midas\/early\.js"><\/script><\/head>/,
        );
        assert.match(
          await (await get("/__midas/early.js")).text(),
          /rejection/,
        );
      } finally {
        await host.close();
      }
      const upstream = http.createServer((req, res) => {
        if (req.url === "/cut") {
          res.write("part");
          setTimeout(() => res.destroy(), 50);
        } else if (req.url === "/login")
          res
            .writeHead(302, {
              location: `http://localhost:${upstream.address().port}/in`,
            })
            .end();
        else if (req.url === "/tunnel")
          res
            .writeHead(302, {
              location: "https://example.trycloudflare.com/in?token=secret",
            })
            .end();
        else if (req.url === "/hardened") {
          res.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "strict-transport-security": "max-age=31536000",
            "set-cookie": [
              "laravel_session=abc; Domain=localhost; Path=/; Secure; SameSite=None; HttpOnly",
              "__Host-csrf=xyz; Path=/; Secure",
            ],
            "content-security-policy":
              "default-src 'none'; script-src 'nonce-N0nce_1' 'strict-dynamic'; upgrade-insecure-requests",
          });
          res.end("<!doctype html><html><head></head><body>ok</body></html>");
        } else if (req.url === "/sse") {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.flushHeaders();
        } else if (req.url === "/slow") {
          res.writeHead(200, { "content-type": "text/html" });
          res.write('<!doctype html><html><head></head><body>é<script>s="</bo');
          setTimeout(() => res.write('dy>"</script>loading'), 30);
          setTimeout(() => res.end("<p>done</body></html>"), 1500);
        } else res.end("ok");
      });
      upstream.on("upgrade", (req, socket) =>
        socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
        ),
      );
      await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
      const diag = new Diagnostics();
      const proxy = await createHost({
        queue: new Queue(),
        token: "t",
        root: dir,
        upstream: new URL("http://127.0.0.1:" + upstream.address().port),
        onResponse: (...args) => diag.http(...args),
      });
      const via = (p, init) =>
        fetch(new URL(p, proxy.url), { redirect: "manual", ...init });
      const { port } = new URL(proxy.url);
      try {
        await assert.rejects(via("/cut").then((r) => r.text()));
        assert.equal((await via("/login")).headers.get("location"), "/in");
        assert.equal(
          (await via("/tunnel")).headers.get("location"),
          "https://example.trycloudflare.com/in?token=secret",
        );
        const reported = diag.report().problems;
        assert(
          reported.some(
            (p) =>
              p.kind === "http" &&
              p.message.includes("redirect leaves local proxy") &&
              p.message.includes("https://example.trycloudflare.com") &&
              !p.message.includes("secret"),
          ),
        );
        assert(!reported.some((p) => p.message.includes("/login")));
        assert.throws(() => loopback("https://127.0.0.1:3000"), /\[::1\]/);
        // Hardened backend responses: cookies work on 127.0.0.1, HSTS stripped, CSP nonce propagated.
        const hardened = await via("/hardened");
        assert.equal(hardened.headers.get("strict-transport-security"), null);
        const cookies = hardened.headers.getSetCookie();
        assert.equal(cookies.length, 2);
        assert(
          !/domain=|;\s*secure\b|samesite=none/i.test(cookies[0]) &&
            /samesite=lax/i.test(cookies[0]),
        );
        assert(/;\s*secure/i.test(cookies[1]));
        const csp = hardened.headers.get("content-security-policy");
        assert(!/upgrade-insecure-requests/i.test(csp));
        assert(/connect-src 'self'(?!.*'none')/i.test(csp));
        assert(/style-src 'self' 'unsafe-inline'/i.test(csp));
        const hHtml = await hardened.text();
        assert(hHtml.includes('src="/__midas/early.js" nonce="N0nce_1"'));
        assert(hHtml.includes('src="/__midas/overlay.js" nonce="N0nce_1"'));
        // Proxy mode without root still emits initial SSE rev so the first edit reloads.
        const bareProxy = await createHost({
          queue: new Queue(),
          token: "t",
          upstream: new URL("http://127.0.0.1:" + upstream.address().port),
        });
        try {
          assert.equal(
            (await fetch(bareProxy.url)).headers.get("x-midas-rev"),
            "0",
          );
          const ac = new AbortController();
          const sse = await fetch(new URL("/__midas/events", bareProxy.url), {
            headers: { Authorization: "Bearer t" },
            signal: ac.signal,
          });
          const reader = sse.body
            .pipeThrough(new TextDecoderStream())
            .getReader();
          let first = "";
          while (!first.includes('"rev":0'))
            first += (await reader.read()).value || "";
          ac.abort();
          assert(first.includes('"rev":0'));
        } finally {
          await bareProxy.close();
        }
        // A streamed page shows its first part at once and still gets both scripts.
        const slow = (await via("/slow")).body.pipeThrough(
          new TextDecoderStream(),
        );
        let page = "",
          firstPart = 0;
        const begun = Date.now();
        for await (const part of slow) {
          page += part;
          if (!firstPart && page.includes("loading"))
            firstPart = Date.now() - begun;
        }
        assert(firstPart && firstPart < 1000);
        assert.equal(
          page,
          '<!doctype html><html><head><script src="/__midas/early.js"></script></head><body>é<script>s="</body>"</script>loading<p>done<script type="module" src="/__midas/overlay.js"></script></body></html>',
        );
        const quiet = await via("/sse", { signal: AbortSignal.timeout(3000) });
        assert.equal(quiet.status, 200);
        await quiet.body.cancel();
        // A form under "Referrer-Policy: no-referrer"; fetch cannot set these headers.
        const form = (site) =>
          new Promise((ok, fail) =>
            http
              .request(
                proxy.url,
                {
                  method: "POST",
                  headers: { origin: "null", "sec-fetch-site": site },
                },
                (r) => (r.resume(), ok(r.statusCode)),
              )
              .on("error", fail)
              .end(),
          );
        assert.equal(await form("same-origin"), 200);
        assert.equal(await form("cross-site"), 403);
        // The app's own WebSocket does not turn live reload off; its log does not trigger it.
        const socket = net.connect(port, "127.0.0.1");
        socket.write(
          `GET /chat HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`,
        );
        await new Promise((r) => socket.once("data", r));
        const rev = async () =>
          Number((await via("/")).headers.get("x-midas-rev"));
        const start = await rev();
        fs.writeFileSync(join(dir, "access.log"), "x");
        fs.writeFileSync(join(dir, "store.json"), "{}");
        await pause(400);
        assert.equal(await rev(), start);
        fs.writeFileSync(join(dir, "index.html"), "<p>new");
        await pause(400);
        assert((await rev()) > start);
        socket.destroy();
      } finally {
        await proxy.close();
        upstream.closeAllConnections();
        upstream.close();
      }
    },
  );
});

test("the runner opens the page, not the API that took PORT or was printed first", async () => {
  await withProject(
    {
      "dev.cjs": `const http=require("http");
http.createServer((q,r)=>r.writeHead(404,{"content-type":"application/json"}).end("{}")).listen(process.env.PORT,"127.0.0.1");
console.log("proxy /api -> http://localhost:"+process.env.PORT);
const web=http.createServer((q,r)=>r.writeHead(200,{"content-type":"text/html"}).end("<p>web"));
setTimeout(()=>web.listen(0,"127.0.0.1",()=>console.log("Local: http://127.0.0.1:"+web.address().port)),600);`,
    },
    async (dir) => {
      const dev = await startDevServer(dir, dir, { command: "node dev.cjs" });
      try {
        assert.equal(await (await fetch(dev.url)).text(), "<p>web");
      } finally {
        await dev.close();
      }
    },
  );
});

test("proxy mode isolates git repo edits on a temporary branch, auto-reloads, and incorporates or restores cleanly", async () => {
  const project = fs.realpathSync.native(
    fs.mkdtempSync(join(os.tmpdir(), "midas-branch-")),
  );
  const gitRun = (...args) =>
    execFileSync("git", args, {
      cwd: project,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  fs.writeFileSync(join(project, "index.html"), "<h1>original</h1>");
  fs.writeFileSync(join(project, "style.css"), "h1{color:black}");
  gitRun("init", "-q", "-b", "main");
  gitRun("config", "user.name", "Tester");
  gitRun("config", "user.email", "tester@example.com");
  gitRun("add", ".");
  gitRun("commit", "-q", "-m", "init");

  const upstream = http.createServer((req, res) =>
    res
      .writeHead(200, { "content-type": "text/html" })
      .end(fs.readFileSync(join(project, "index.html"))),
  );
  await new Promise((ok) => upstream.listen(0, "127.0.0.1", ok));
  const upstreamUrl = "http://127.0.0.1:" + upstream.address().port;

  const client = new Client({ name: "midas-branch-test", version: "1" });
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
    // 1. Clean repo: open_design creates temp branch, main stays untouched until apply_design.
    const opened = await call("open_design", {
      project,
      url: upstreamUrl,
      browser: false,
    });
    assert.equal(opened.draft, undefined);
    assert.match(opened.branch, /^midas\/preview-/);
    assert.equal(opened.baseBranch, "main");
    assert.equal(gitRun("symbolic-ref", "--short", "HEAD"), opened.branch);

    const [base, token] = opened.url.split("#midas=");
    const revBefore = Number((await fetch(base)).headers.get("x-midas-rev"));
    fs.writeFileSync(join(project, "index.html"), "<h1>updated</h1>");
    // Proxy watcher bumps rev automatically on edit.
    await new Promise((r) => setTimeout(r, 350));
    const revAfter = Number((await fetch(base)).headers.get("x-midas-rev"));
    assert(revAfter > revBefore, "proxy mode auto-reloads on file edit");
    // Original main branch still has original content!
    assert.equal(gitRun("show", "main:index.html"), "<h1>original</h1>");

    const rev = await call("review_design");
    assert.deepEqual(rev.files, ["index.html"]);
    assert.match(rev.diff, /\+<h1>updated<\/h1>/);

    // Incorporate into main.
    const applied = await call("apply_design", { revision: rev.revision });
    assert.deepEqual(applied.applied, ["index.html"]);
    assert.equal(gitRun("show", "main:index.html"), "<h1>updated</h1>");

    // Further unapplied edit saved on temp branch, main restored cleanly on close.
    fs.writeFileSync(join(project, "style.css"), "h1{color:red}");
    const closed = await call("close_design");
    assert.equal(closed.branch, opened.branch);
    assert.equal(gitRun("symbolic-ref", "--short", "HEAD"), "main");
    assert.equal(
      fs.readFileSync(join(project, "style.css"), "utf8"),
      "h1{color:black}",
    );
    assert.equal(gitRun("show", opened.branch + ":style.css"), "h1{color:red}");

    // 2. Dirty repo: pre-existing edits stay excluded from Midas diff and restored on close.
    fs.writeFileSync(join(project, "style.css"), "h1{color:green}");
    const opened2 = await call("open_design", {
      project,
      url: upstreamUrl,
      browser: false,
    });
    assert.deepEqual((await call("review_design")).files, []);
    fs.writeFileSync(join(project, "index.html"), "<h1>dirty-preview</h1>");
    const rev2 = await call("review_design");
    assert.deepEqual(rev2.files, ["index.html"]);
    // Gzip + ETag served on overlay.js
    const [base2] = opened2.url.split("#midas=");
    const gzRes = await fetch(new URL("/__midas/overlay.js", base2), {
      headers: { "accept-encoding": "gzip" },
    });
    assert.equal(gzRes.status, 200);
    assert(gzRes.headers.get("etag"));
    const notMod = await fetch(new URL("/__midas/overlay.js", base2), {
      headers: {
        "accept-encoding": "gzip",
        "if-none-match": gzRes.headers.get("etag"),
      },
    });
    assert.equal(notMod.status, 304);
    const closed2 = await call("close_design");
    assert.equal(closed2.branch, opened2.branch);
    assert.equal(gitRun("symbolic-ref", "--short", "HEAD"), "main");
    assert.equal(
      fs.readFileSync(join(project, "index.html"), "utf8"),
      "<h1>updated</h1>",
    );
    assert.equal(
      fs.readFileSync(join(project, "style.css"), "utf8"),
      "h1{color:green}",
    );
  } finally {
    await call("close_design").catch(() => {});
    await client.close();
    upstream.closeAllConnections();
    upstream.close();
    fs.rmSync(project, { recursive: true, force: true });
  }
});

function makeSyntheticLandmarks(
  gx,
  gy,
  { yaw = 0, pitch = 0, roll = 0, fx = 0.5, fy = 0.45, fs = 0.2 } = {},
) {
  const lm = Array.from({ length: 478 }, () => ({ x: fx, y: fy, z: 0 }));
  const scale = fs / 0.2;
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const set = (idx, dx, dy) => {
    const sx = dx * scale;
    const sy = dy * scale;
    lm[idx] = {
      x: fx + sx * cos - sy * sin,
      y: fy + sx * sin + sy * cos,
      z: 0,
    };
  };
  // Left eye (center at -0.1 * scale)
  set(33, -0.15, 0);
  set(133, -0.05, 0);
  set(159, -0.1, -0.03);
  set(145, -0.1, 0.03);
  const lix = -0.1 + gx * 0.028 + yaw * 0.006;
  const liy = gx * 0 + gy * 0.016 + pitch * 0.006;
  for (let i = 468; i < 473; i++) set(i, lix, liy);
  // Right eye (center at +0.1 * scale)
  set(263, 0.15, 0);
  set(362, 0.05, 0);
  set(386, 0.1, -0.03);
  set(374, 0.1, 0.03);
  const rix = 0.1 + gx * 0.028 + yaw * 0.006;
  const riy = gy * 0.016 + pitch * 0.006;
  for (let i = 473; i < 478; i++) set(i, rix, riy);
  // Nose tip
  set(1, yaw * 0.02, 0.07 + pitch * 0.02);

  // Column-major 4x4 matrix matching headPose() reads: [1],[5],[8],[9],[10]
  const matrix = new Array(16).fill(0);
  matrix[0] = Math.cos(yaw) * Math.cos(roll);
  matrix[1] = Math.sin(roll);
  matrix[5] = Math.cos(roll);
  matrix[8] = Math.sin(yaw);
  matrix[9] = -Math.sin(pitch) * Math.cos(yaw);
  matrix[10] = Math.cos(pitch) * Math.cos(yaw);
  matrix[15] = 1;
  return { lm, matrix };
}

test("gaze-preprocess: removes specular glare and increases sclera-vs-iris contrast", () => {
  const width = 40;
  const height = 24;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const lumaAt = (x, y) => {
    const o = (y * width + x) * 4;
    return 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  };
  const meanLuma = (pred) => {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!pred(x, y)) continue;
        sum += lumaAt(x, y);
        count++;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  const isIrisBox = (x, y) => x >= 14 && x < 26 && y >= 6 && y < 18;
  const isGlare = (x, y) => x >= 18 && x < 22 && y >= 10 && y < 14;
  const isIrisClean = (x, y) => isIrisBox(x, y) && !isGlare(x, y);
  const isSclera = (x, y) => !isIrisBox(x, y);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (isGlare(x, y)) {
        rgba[o] = 250;
        rgba[o + 1] = 250;
        rgba[o + 2] = 250;
      } else if (isIrisBox(x, y)) {
        rgba[o] = 85;
        rgba[o + 1] = 85;
        rgba[o + 2] = 90;
      } else {
        rgba[o] = 140;
        rgba[o + 1] = 140;
        rgba[o + 2] = 145;
      }
      rgba[o + 3] = 255;
    }
  }

  const glareBefore = meanLuma(isGlare);
  const contrastBefore = meanLuma(isSclera) - meanLuma(isIrisClean);

  const stats = preprocessEyeRoiPixels(rgba, width, height);
  assert(stats.glareRatio > 0, `expected glareRatio > 0, got ${stats.glareRatio}`);
  assert(stats.clippedPixels > 0, `expected clippedPixels > 0, got ${stats.clippedPixels}`);

  const glareAfter = meanLuma(isGlare);
  const contrastAfter = meanLuma(isSclera) - meanLuma(isIrisClean);

  assert(
    glareAfter < 195 && glareAfter < glareBefore - 55,
    `expected glare luma to drop below 195 from ${glareBefore}, got ${glareAfter}`,
  );
  assert(
    contrastAfter > contrastBefore,
    `expected sclera-vs-iris contrast to increase from ${contrastBefore}, got ${contrastAfter}`,
  );

  // Eye-patch appearance metrics track dark pupil moving left vs right even under glare
  const renderEye = (cx) => {
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const o = (y * width + x) * 4;
        const inPupil = Math.abs(x - cx) <= 4 && y >= 7 && y <= 16;
        const inGlare = Math.abs(x - cx) <= 1 && y >= 9 && y <= 11;
        const v = inGlare ? 250 : inPupil ? 45 : 190;
        buf[o] = v;
        buf[o + 1] = v;
        buf[o + 2] = v;
        buf[o + 3] = 255;
      }
    }
    return preprocessEyeRoiPixels(buf, width, height);
  };
  const leftStats = renderEye(13);
  const rightStats = renderEye(27);
  assert(
    leftStats.darkCx < rightStats.darkCx - 0.3,
    `expected darkCx left (${leftStats.darkCx}) < right (${rightStats.darkCx})`,
  );
  assert(
    leftStats.leftRightDiff > rightStats.leftRightDiff + 0.05,
    `expected leftRightDiff left (${leftStats.leftRightDiff}) > right (${rightStats.leftRightDiff})`,
  );
});

test("gaze-math: extractGazeFeatures returns finite 20-dim pupil-first vector, extractPoseInfo works, and blinks/invalid landmarks are rejected", () => {
  assert.equal(FEATURE_DIM, 20);
  const { lm, matrix } = makeSyntheticLandmarks(0.2, -0.3, {
    yaw: 0.08,
    pitch: -0.05,
    roll: 0.04,
    fx: 0.48,
    fy: 0.42,
    fs: 0.24,
  });
  const feat = extractGazeFeatures(lm, matrix, []);
  assert(Array.isArray(feat));
  assert.equal(feat.length, FEATURE_DIM);
  assert(feat.every(Number.isFinite));
  assert.equal(feat[0], 1);
  assert(Math.abs(feat[12] - 0.08) < 0.02);
  assert(Math.abs(feat[13] - -0.05) < 0.02);
  assert(Math.abs(feat[14] - 0.04) < 0.02);
  assert(Math.abs(feat[16] - (0.48 - 0.5)) < 0.01);
  assert(Math.abs(feat[17] - (0.42 - 0.5)) < 0.01);

  // MediaPipe neural eyeLook* blendshapes map to bx (feat[7]) and by (feat[8])
  const lookLeftDown = extractGazeFeatures(lm, matrix, [
    { categoryName: "eyeLookOutLeft", score: 0.8 },
    { categoryName: "eyeLookInRight", score: 0.6 },
    { categoryName: "eyeLookDownLeft", score: 0.7 },
    { categoryName: "eyeLookUpLeft", score: 0.1 },
  ]);
  assert(lookLeftDown[7] > 0, `expected positive bx for left look, got ${lookLeftDown[7]}`);
  assert(Math.abs(lookLeftDown[7] - ((0.8 + 0.6) / 2) * 1.5) < 1e-6);
  assert(lookLeftDown[8] > 0, `expected positive by for down look, got ${lookLeftDown[8]}`);
  assert(Math.abs(lookLeftDown[8] - ((0.7 - 0.1) / 2) * 1.5) < 1e-6);

  const lookRightUp = extractGazeFeatures(lm, matrix, [
    { categoryName: "eyeLookOutLeft", score: 0.0 },
    { categoryName: "eyeLookInRight", score: 0.0 },
    { categoryName: "eyeLookInLeft", score: 0.6 },
    { categoryName: "eyeLookOutRight", score: 0.4 },
    { categoryName: "eyeLookUpLeft", score: 0.8 },
    { categoryName: "eyeLookDownLeft", score: 0.0 },
  ]);
  assert(lookRightUp[7] < 0, `expected negative bx for right look, got ${lookRightUp[7]}`);
  assert(lookRightUp[8] < 0, `expected negative by for up look, got ${lookRightUp[8]}`);

  // Single-eye glare fallback & dual-eye glare rejection (including eye-patch centroid indices 18..19)
  const singleGlare = extractGazeFeatures(lm, matrix, [], {
    glareLeft: 0.5,
    glareRight: 0.02,
    eyeLeft: { darkCx: -0.9, darkCy: -0.9 },
    eyeRight: { darkCx: 0.25, darkCy: -0.1 },
  });
  assert(Array.isArray(singleGlare) && singleGlare.length === FEATURE_DIM);
  assert.equal(singleGlare[1], singleGlare[3]);
  assert.equal(singleGlare[2], singleGlare[4]);
  assert(Math.abs(singleGlare[18] - 0.5) < 1e-6);
  assert(Math.abs(singleGlare[19] - -0.2) < 1e-6);

  assert.equal(
    extractGazeFeatures(lm, matrix, [], { glareLeft: 0.6, glareRight: 0.6 }),
    null,
  );

  const pose = extractPoseInfo(lm, matrix);
  assert(pose && typeof pose === "object");
  for (const k of ["yaw", "pitch", "roll", "fx", "fy", "fs"]) {
    assert(Number.isFinite(pose[k]), `pose.${k} should be finite`);
  }
  assert(Math.abs(pose.yaw - 0.08) < 0.02);
  assert(Math.abs(pose.pitch - -0.05) < 0.02);
  assert(Math.abs(pose.roll - 0.04) < 0.02);
  assert(Math.abs(pose.fx - 0.48) < 0.01);
  assert(Math.abs(pose.fy - 0.42) < 0.01);
  assert(Math.abs(pose.fs - 0.24) < 0.01);
  assert.equal(extractPoseInfo(null, matrix), null);
  assert.equal(extractPoseInfo([], matrix), null);
  assert.equal(extractPoseInfo(lm.slice(0, 10), matrix), null);

  assert.equal(
    extractGazeFeatures(lm, matrix, [
      { categoryName: "eyeBlinkLeft", score: 0.9 },
    ]),
    null,
  );
  assert.equal(extractGazeFeatures(lm.slice(0, 100), matrix, []), null);
  assert.equal(extractGazeFeatures(null, matrix, []), null);
});

test("gaze-math: extractPoseInfo matches row-major and column-major 4x4 matrices", () => {
  const { lm } = makeSyntheticLandmarks(0, 0);
  const yaw = 0.21;
  const pitch = -0.14;
  const roll = 0.09;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry(yaw) * Rx(pitch) * Rz(roll)
  const r00 = cy * cr + sy * sp * sr;
  const r01 = -cy * sr + sy * sp * cr;
  const r02 = sy * cp;
  const r10 = cp * sr;
  const r11 = cp * cr;
  const r12 = -sp;
  const r20 = -sy * cr + cy * sp * sr;
  const r21 = sy * sr + cy * sp * cr;
  const r22 = cy * cp;
  const tx = 1.2, ty = -0.7, tz = -42.5;

  const rowMajor = [
    r00, r01, r02, tx,
    r10, r11, r12, ty,
    r20, r21, r22, tz,
    0, 0, 0, 1,
  ];
  const colMajor = [
    r00, r10, r20, 0,
    r01, r11, r21, 0,
    r02, r12, r22, 0,
    tx, ty, tz, 1,
  ];

  const poseRow = extractPoseInfo(lm, rowMajor);
  const poseCol = extractPoseInfo(lm, colMajor);
  assert(poseRow && poseCol);
  assert(Math.abs(poseRow.yaw - poseCol.yaw) < 1e-6);
  assert(Math.abs(poseRow.pitch - poseCol.pitch) < 1e-6);
  assert(Math.abs(poseRow.roll - poseCol.roll) < 1e-6);
});

test("gaze-math: trimAnchorBurst drops gross outlier frames", () => {
  const mk = (mx, my) => {
    const f = new Array(FEATURE_DIM).fill(0);
    f[0] = 1;
    f[5] = mx;
    f[6] = my;
    return f;
  };
  const burst = [
    mk(0.1, 0.1),
    mk(0.11, 0.09),
    mk(0.09, 0.11),
    mk(0.1, 0.12),
    mk(0.12, 0.1),
    mk(0.08, 0.09),
    mk(0.1, 0.08),
    mk(2.5, -2.5),
    mk(-3.0, 2.8),
    mk(4.0, 4.0),
  ];
  const trimmed = trimAnchorBurst(burst, 0.7);
  assert.equal(trimmed.length, 7);
  for (const f of trimmed) {
    assert(Math.hypot(f[5] - 0.1, f[6] - 0.1) < 0.1);
  }
});

test("gaze-math: OneEuroFilter reduces high-frequency jitter while tracking step changes", () => {
  const f = new OneEuroFilter({ minCutoff: 1.0, beta: 0.007, dCutoff: 1.0 });
  const dt = 1 / 60;
  let t = 0;
  let maxDev = 0;
  for (let i = 0; i < 60; i++) {
    t += dt;
    const raw = 0.5 + (i % 2 === 0 ? 0.05 : -0.05);
    const out = f.filter(raw, t);
    if (i >= 30) maxDev = Math.max(maxDev, Math.abs(out - 0.5));
  }
  assert(
    maxDev < 0.025,
    `expected jitter damped below 0.025, got ${maxDev}`,
  );
  let last = 0;
  for (let i = 0; i < 30; i++) {
    t += dt;
    last = f.filter(1.5, t);
  }
  assert(last > 1.35 && last <= 1.5, `expected step tracking >1.35, got ${last}`);
  f.reset();
  assert.equal(f.filter(0.25, 10), 0.25);
});

test("gaze-math: GazeCalibrator handles translation & head invariance, Huber-IRLS outliers, distracted clicks, settings round-trip, and rejects legacy profiles", () => {
  const cal = new GazeCalibrator();
  assert.equal(cal.settings.glassesMode, true);
  const grid = [0.12, 0.5, 0.88];
  for (const gy of grid) {
    for (const gx of grid) {
      const { lm, matrix } = makeSyntheticLandmarks(
        (gx - 0.5) * 2,
        (gy - 0.5) * 2,
        { yaw: (gx - 0.5) * 0.04, pitch: (gy - 0.5) * 0.04 },
      );
      const feat = extractGazeFeatures(lm, matrix, []);
      assert(cal.addAnchor(feat, gx, gy));
    }
  }

  // Varying head pose samples added via addHeadSample while gazing at known anchors
  const poses = [
    { yaw: -0.25, pitch: 0, fx: 0.42, fy: 0.45, fs: 0.18 },
    { yaw: 0.25, pitch: 0, fx: 0.58, fy: 0.45, fs: 0.22 },
    { yaw: 0, pitch: -0.18, fx: 0.5, fy: 0.39, fs: 0.17 },
    { yaw: 0, pitch: 0.18, fx: 0.5, fy: 0.51, fs: 0.25 },
    { yaw: -0.2, pitch: -0.14, fx: 0.44, fy: 0.41, fs: 0.23 },
    { yaw: 0.2, pitch: 0.14, fx: 0.56, fy: 0.49, fs: 0.19 },
    { yaw: -0.15, pitch: 0.15, fx: 0.46, fy: 0.48, fs: 0.24 },
    { yaw: 0.15, pitch: -0.15, fx: 0.54, fy: 0.42, fs: 0.16 },
  ];
  const headTargets = [
    [0.5, 0.5],
    [0.12, 0.12],
    [0.88, 0.88],
    [0.12, 0.88],
    [0.88, 0.12],
  ];
  for (let i = 0; i < poses.length; i++) {
    const p = poses[i];
    for (let j = 0; j < headTargets.length; j++) {
      const [gx, gy] = headTargets[j];
      const { lm, matrix } = makeSyntheticLandmarks(
        (gx - 0.5) * 2,
        (gy - 0.5) * 2,
        p,
      );
      const feat = extractGazeFeatures(lm, matrix, []);
      assert(cal.addHeadSample(feat, gx, gy));
    }
  }

  assert.equal(cal.fit(), true);
  assert.equal(cal.isReady(), true);

  // Chair translation: indices 16/17 encode (fx-0.5, fy-0.5) while pupil/pose features stay invariant.
  const shiftA = makeSyntheticLandmarks(0.25, -0.2, {
    yaw: 0.05,
    pitch: -0.03,
    roll: 0.02,
    fx: 0.5 - 0.18,
    fy: 0.45 - 0.18,
    fs: 0.21,
  });
  const shiftB = makeSyntheticLandmarks(0.25, -0.2, {
    yaw: 0.05,
    pitch: -0.03,
    roll: 0.02,
    fx: 0.5 + 0.18,
    fy: 0.45 + 0.18,
    fs: 0.21,
  });
  const featA = extractGazeFeatures(shiftA.lm, shiftA.matrix, []);
  const featB = extractGazeFeatures(shiftB.lm, shiftB.matrix, []);
  for (let i = 0; i < FEATURE_DIM; i++) {
    if (i === 16 || i === 17) continue;
    assert(
      Math.abs(featA[i] - featB[i]) < 1e-12,
      `feature[${i}] differed across translation: ${featA[i]} vs ${featB[i]}`,
    );
  }
  assert(Math.abs(featA[16] - -0.18) < 0.01);
  assert(Math.abs(featB[16] - 0.18) < 0.01);
  const predA = cal.predict(featA);
  const predB = cal.predict(featB);
  assert(Math.abs(predA.x - predB.x) < 0.04);
  assert(Math.abs(predA.y - predB.y) < 0.04);

  // Held-out moved-head gaze points
  const heldOut = [
    { gx: 0.3, gy: 0.3, yaw: -0.18, pitch: 0.09, fx: 0.45, fy: 0.47, fs: 0.21 },
    { gx: 0.7, gy: 0.3, yaw: 0.16, pitch: -0.11, fx: 0.55, fy: 0.42, fs: 0.19 },
    { gx: 0.3, gy: 0.7, yaw: 0.12, pitch: 0.13, fx: 0.53, fy: 0.48, fs: 0.23 },
    { gx: 0.7, gy: 0.7, yaw: -0.14, pitch: -0.08, fx: 0.47, fy: 0.43, fs: 0.18 },
    { gx: 0.5, gy: 0.25, yaw: 0.22, pitch: -0.14, fx: 0.57, fy: 0.4, fs: 0.24 },
    { gx: 0.25, gy: 0.5, yaw: -0.22, pitch: 0.12, fx: 0.43, fy: 0.49, fs: 0.17 },
  ];
  const calcHeldOutMae = (model) => {
    let errSum = 0;
    for (const pt of heldOut) {
      const { lm, matrix } = makeSyntheticLandmarks(
        (pt.gx - 0.5) * 2,
        (pt.gy - 0.5) * 2,
        pt,
      );
      const pred = model.predict(extractGazeFeatures(lm, matrix, []));
      assert(pred);
      errSum += (Math.abs(pred.x - pt.gx) + Math.abs(pred.y - pt.gy)) / 2;
    }
    return errSum / heldOut.length;
  };
  const mae = calcHeldOutMae(cal);
  assert(mae < 0.04, `expected held-out moved-head MAE < 0.04, got ${mae}`);

  // Cross-validated error & head coverage
  const evalRes = cal.evaluateError();
  assert(evalRes && typeof evalRes === "object");
  assert(Number.isFinite(evalRes.mae) && evalRes.mae < 0.04, `expected evaluateError mae < 0.04, got ${evalRes.mae}`);
  assert(Number.isFinite(evalRes.rmse));
  assert(Number.isFinite(evalRes.samples) && evalRes.samples === 9 + poses.length * headTargets.length);

  const cov = cal.headCoverage();
  assert(cov && typeof cov === "object");
  assert(Number.isFinite(cov.yawSpan) && cov.yawSpan > 0);
  assert(Number.isFinite(cov.pitchSpan) && cov.pitchSpan > 0);
  assert(Number.isFinite(cov.scaleSpan) && cov.scaleSpan > 0);
  assert(cov.score > 50, `expected headCoverage score > 50, got ${cov.score}`);

  // Model-assisted distracted-click rejection
  const extra = makeSyntheticLandmarks(0, 0);
  const centerFeat = extractGazeFeatures(extra.lm, extra.matrix, []);
  const beforeCount = cal.sampleCount();
  assert.equal(cal.addClick(centerFeat, 0.98, 0.98), false);
  assert.equal(cal.sampleCount(), beforeCount);
  assert.equal(cal.addClick(centerFeat, 0.52, 0.48), true);
  assert.equal(cal.sampleCount(), beforeCount + 1);
  assert.equal(cal.fit(), true);

  // Serialize & load round-trip (v6, dim 20, pupilDim 14, dual profiles, settings.glassesMode)
  const snap = cal.serialize();
  assert.equal(snap.version, 6);
  assert.equal(snap.dim, 20);
  assert.equal(snap.pupilDim, 14);
  assert.equal(snap.wx.length, 14);
  assert.equal(snap.wy.length, 14);
  assert.deepEqual(snap.settings, { glassesMode: true });
  assert(snap.profiles && snap.profiles.glasses && snap.profiles.bare);
  const loaded = new GazeCalibrator();
  assert.equal(loaded.load(snap), true);
  assert.equal(loaded.settings.glassesMode, true);
  assert.deepEqual(loaded.predict(centerFeat), cal.predict(centerFeat));

  cal.setSettings({ glassesMode: false });
  const snapOff = cal.serialize();
  assert.equal(snapOff.settings.glassesMode, false);
  const loadedOff = new GazeCalibrator();
  assert.equal(loadedOff.load(snapOff), true);
  assert.equal(loadedOff.settings.glassesMode, false);

  // Legacy v1–v5 profiles rejected
  for (const [version, dim] of [
    [1, 19],
    [2, 27],
    [3, 31],
    [4, 18],
    [5, 20],
    [5, 22],
  ]) {
    assert.equal(
      loaded.load({
        version,
        dim,
        anchors: [{ features: new Array(dim).fill(0.1), x: 0.5, y: 0.5 }],
        clicks: [],
        wx: new Array(dim).fill(0),
        wy: new Array(dim).fill(0),
      }),
      false,
      `expected legacy dim ${dim} profile to be rejected`,
    );
  }

  // Huber-IRLS outlier immunity: 3 corrupted glare-spike outlier anchors keep held-out MAE < 0.05
  const robustCal = new GazeCalibrator();
  robustCal.load(snap);
  for (let i = 0; i < 3; i++) {
    assert(robustCal.addAnchor(centerFeat, 0.99, 0.99));
  }
  assert.equal(robustCal.fit(), true);
  const robustMae = calcHeldOutMae(robustCal);
  assert(
    robustMae < 0.05,
    `expected Huber-IRLS held-out MAE < 0.05 with 3 outliers, got ${robustMae}`,
  );

  // Malformed payloads rejected
  assert.equal(loaded.load(null), false);
  assert.equal(loaded.load({}), false);
  assert.equal(loaded.load({ anchors: [], clicks: [], wx: [1, 2], wy: [1, 2] }), false);
  assert.equal(
    loaded.load({
      anchors: [{ features: new Array(FEATURE_DIM).fill(NaN), x: 0.5, y: 0.5 }],
      clicks: [],
      wx: null,
      wy: null,
    }),
    false,
  );
});

test("gaze-math: paired bare-to-glasses Prior-Regularized Ridge outperforms glasses-only under head movement and switches dual profiles", () => {
  const makeSample = (
    gx,
    gy,
    yaw,
    pitch,
    { tx = 0, ty = 0, glasses = false, noiseX = 0, noiseY = 0 } = {},
  ) => {
    const scale = glasses ? 1.08 : 1.0;
    const offX = glasses ? 0.04 : 0.0;
    const offY = glasses ? -0.03 : 0.0;
    const f = new Array(FEATURE_DIM).fill(0);
    f[0] = 1;
    const px = ((gx - 0.5) * 2.0 + 0.55 * yaw + 0.35 * tx + offX) * scale + noiseX;
    const py = ((gy - 0.5) * 2.0 + 0.45 * pitch + 0.3 * ty + offY) * scale + noiseY;
    f[1] = f[3] = f[5] = px;
    f[2] = f[4] = f[6] = py;
    f[7] = (gx - 0.5) * 1.4;
    f[8] = (gy - 0.5) * 1.4;
    f[9] = px * px;
    f[10] = py * py;
    f[11] = px * py;
    f[12] = yaw;
    f[13] = pitch;
    f[14] = 0;
    f[15] = 0;
    f[16] = tx;
    f[17] = ty;
    f[18] = glasses ? (gx - 0.5) * 0.9 : 0;
    f[19] = glasses ? (gy - 0.5) * 0.9 : 0;
    return f;
  };

  const bareAnchors = [];
  for (const gy of [0.15, 0.5, 0.85]) {
    for (const gx of [0.15, 0.5, 0.85]) {
      bareAnchors.push({ f: makeSample(gx, gy, 0, 0), x: gx, y: gy });
    }
  }
  const bareHeads = [];
  for (const yaw of [-0.22, -0.11, 0.11, 0.22]) {
    for (const pitch of [-0.14, 0, 0.14]) {
      bareHeads.push({
        f: makeSample(0.5, 0.5, yaw, pitch, { tx: yaw * 0.45, ty: pitch * 0.45 }),
        x: 0.5,
        y: 0.5,
      });
    }
  }

  // Scarce, slightly noisy frontal glasses samples (no wide head sweep).
  const glassesAnchors = [
    [0.2, 0.2, 0.01, -0.005, 0.03, 0.01],
    [0.8, 0.2, -0.01, 0.008, -0.02, -0.01],
    [0.5, 0.5, 0.006, 0.006, 0.01, 0.02],
    [0.2, 0.8, -0.008, 0.01, -0.03, 0.0],
    [0.8, 0.8, 0.012, -0.008, 0.02, -0.02],
    [0.5, 0.2, -0.004, -0.006, 0.0, 0.01],
  ].map(([gx, gy, y, p, nx, ny]) => ({
    f: makeSample(gx, gy, y, p, { glasses: true, noiseX: nx, noiseY: ny }),
    x: gx,
    y: gy,
  }));

  const paired = new GazeCalibrator();
  paired.setSettings({ glassesMode: false });
  for (const s of bareAnchors) paired.addAnchor(s.f, s.x, s.y);
  for (const s of bareHeads) paired.addHeadSample(s.f, s.x, s.y);
  assert.equal(paired.fit(), true);

  paired.setSettings({ glassesMode: true });
  for (const s of glassesAnchors) paired.addAnchor(s.f, s.x, s.y);
  assert.equal(paired.fit(), true);
  assert.equal(paired.profileSummary().glassesAdaptedFromBare, true);

  const glassesOnly = new GazeCalibrator();
  glassesOnly.setSettings({ glassesMode: true });
  for (const s of glassesAnchors) glassesOnly.addAnchor(s.f, s.x, s.y);
  assert.equal(glassesOnly.fit(), true);
  assert.equal(glassesOnly.profileSummary().glassesAdaptedFromBare, false);

  const testCases = [
    [0.25, 0.3, 0.22, 0.14, 0.08, 0.06],
    [0.75, 0.3, -0.22, 0.12, -0.09, 0.05],
    [0.3, 0.75, 0.20, -0.15, 0.08, -0.06],
    [0.7, 0.75, -0.20, -0.14, -0.08, -0.05],
    [0.5, 0.5, 0.24, -0.16, 0.1, -0.07],
    [0.5, 0.5, -0.24, 0.16, -0.1, 0.07],
  ];
  const evalMae = (model) =>
    testCases.reduce((sum, [gx, gy, y, p, tx, ty]) => {
      const pred = model.predict(makeSample(gx, gy, y, p, { tx, ty, glasses: true }));
      return sum + Math.hypot(pred.x - gx, pred.y - gy);
    }, 0) / testCases.length;

  const pairedMae = evalMae(paired);
  const onlyMae = evalMae(glassesOnly);
  assert(
    pairedMae < onlyMae,
    `expected paired Prior-Regularized MAE (${pairedMae.toFixed(4)}) < glasses-only (${onlyMae.toFixed(4)})`,
  );

  // Serialization preserves both profiles and adapted metadata
  const round = new GazeCalibrator();
  assert.equal(round.load(paired.serialize()), true);
  assert.deepEqual(round.profileSummary(), {
    active: "glasses",
    hasBare: true,
    hasGlasses: true,
    glassesAdaptedFromBare: true,
  });
  const gPred = round.predict(makeSample(0.5, 0.5, 0, 0, { glasses: true }));
  round.setSettings({ glassesMode: false });
  const bPred = round.predict(makeSample(0.5, 0.5, 0, 0, { glasses: false }));
  assert(Number.isFinite(gPred.x) && Number.isFinite(bPred.x));
  round.reset(false);
  assert.equal(round.hasProfile("bare"), false);
  assert.equal(round.hasProfile("glasses"), true);
});

test("gaze-math: v6 Stage-2 mapper is strictly pupil-only (zero head-pointer cheating)", () => {
  const mk = (gx, gy, yaw, pitch = 0) => {
    const f = new Array(FEATURE_DIM).fill(0);
    f[0] = 1;
    const px = (gx - 0.5) * 2.0;
    const py = (gy - 0.5) * 2.0;
    f[1] = f[3] = f[5] = px;
    f[2] = f[4] = f[6] = py;
    f[7] = (gx - 0.5) * 1.4;
    f[8] = (gy - 0.5) * 1.4;
    f[9] = px * px;
    f[10] = py * py;
    f[11] = px * py;
    f[12] = yaw;
    f[13] = pitch;
    return f;
  };
  const cal = new GazeCalibrator();
  // Anchors have head yaw heavily correlated with target X, and NO head samples.
  for (const gy of [0.15, 0.5, 0.85]) {
    for (const gx of [0.15, 0.5, 0.85]) {
      cal.addAnchor(mk(gx, gy, (gx - 0.5) * 0.25), gx, gy);
    }
  }
  assert.equal(cal.fit(), true);
  // Moving ONLY the head with pupil fixed at center must NOT shift the pointer.
  const leftHead = cal.predict(mk(0.5, 0.5, -0.25));
  const rightHead = cal.predict(mk(0.5, 0.5, 0.25));
  assert.equal(leftHead.x, rightHead.x);
  assert.equal(leftHead.y, rightHead.y);
  // Moving ONLY the pupil with head fixed at 0 must accurately track the full range.
  let errSum = 0;
  const pts = [0.15, 0.3, 0.5, 0.7, 0.85];
  for (const gx of pts) {
    const pred = cal.predict(mk(gx, 0.5, 0));
    errSum += Math.abs(pred.x - gx);
  }
  assert(
    errSum / pts.length < 0.05,
    `expected pupil-only MAE < 0.05, got ${(errSum / pts.length).toFixed(4)}`,
  );
});

test("open_design returns a Turn-1 startup blueprint for stopped multi-service folders", async () => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), "midas-blueprint-"));
  fs.writeFileSync(join(dir, "docker-compose.yml"), "services: {}\n");
  fs.writeFileSync(join(dir, ".env.example"), "API_URL=http://127.0.0.1:8000\n");
  fs.mkdirSync(join(dir, "apps", "web"), { recursive: true });
  fs.writeFileSync(
    join(dir, "apps", "web", "package.json"),
    JSON.stringify({ name: "web", scripts: { dev: "node dev.js" } }),
  );
  fs.mkdirSync(join(dir, "apps", "frontend"), { recursive: true });
  fs.writeFileSync(
    join(dir, "apps", "frontend", "package.json"),
    JSON.stringify({ name: "fe", scripts: { start: "node start.js" } }),
  );
  const client = new Client({ name: "midas-blueprint-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
    }),
  );
  try {
    const live = await probeLocalWebServer();
    const res = await client.callTool({
      name: "open_design",
      arguments: { project: dir, browser: false },
    });
    if (live) {
      assert(!res.isError, res.content?.[0]?.text);
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.status, "open");
      await client.callTool({ name: "close_design" });
    } else {
      assert.equal(res.isError, true);
      const msg = res.content?.[0]?.text || "";
      assert.match(msg, /Startup blueprint:/);
      assert.match(msg, /docker-compose\.yml/);
      assert.match(msg, /\.env\.example \(no \.env\)/);
      assert.match(msg, /apps\/web \(managed:dev, missing node_modules\)/);
      assert.match(msg, /apps\/frontend \(managed:start, missing node_modules\)/);
      assert.match(msg, /parallel lightweight-model micro-subagents/i);
    }
  } finally {
    await client.close();
    fs.rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    });
  }
});

test("gaze-models: profile persistence reads, writes atomically, deletes and rejects invalid payloads", () => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), "midas-gaze-profile-"));
  try {
    assert.equal(readGazeProfile(dir), null);

    const saved = writeGazeProfile({ version: 2, dim: 27, label: "desk" }, dir);
    assert.equal(saved.ok, true);
    assert.equal(typeof saved.updatedAt, "string");
    assert(saved.updatedAt.length > 0);

    const readBack = readGazeProfile(dir);
    assert.equal(readBack.version, 2);
    assert.equal(readBack.dim, 27);
    assert.equal(readBack.label, "desk");
    assert.equal(readBack.updatedAt, saved.updatedAt);

    assert.deepEqual(deleteGazeProfile(dir), { ok: true });
    assert.equal(readGazeProfile(dir), null);

    assert.throws(() => writeGazeProfile(null, dir));
    assert.throws(() => writeGazeProfile("string", dir));
    assert.throws(() => writeGazeProfile(42, dir));
    assert.throws(() => writeGazeProfile([1, 2, 3], dir));
    assert.throws(() => writeGazeProfile({ blob: "x".repeat(600 * 1024) }, dir));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("gaze-models: gazeStatus and readGazeAsset validate temp dir and block traversal", () => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), "midas-gaze-"));
  try {
    const initial = gazeStatus(dir);
    assert.equal(initial.ready, false);
    assert.equal(initial.downloading, false);
    assert.equal(initial.missing.length, 4);
    assert.equal(initial.progress, 0);

    assert.equal(readGazeAsset("../package.json", dir), null);
    assert.equal(readGazeAsset("unknown.js", dir), null);
    assert.equal(readGazeAsset("wasm\\vision_wasm_internal.js", dir), null);

    fs.writeFileSync(join(dir, "vision_bundle.mjs"), "export default 1;\n");
    const asset = readGazeAsset("vision_bundle.mjs", dir);
    assert(asset);
    assert.equal(asset.path, resolve(dir, "vision_bundle.mjs"));
    assert.match(asset.type, /javascript/);
    assert.equal(asset.size, Buffer.byteLength("export default 1;\n"));

    const after = gazeStatus(dir);
    assert.equal(after.ready, false);
    assert.equal(after.missing.length, 3);
    assert.equal(after.progress, 25);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("host: gaze, vision and transcribe routes enforce auth, block traversal, and strip permissions-policy", async () => {
  const tmpModels = fs.mkdtempSync(join(os.tmpdir(), "midas-host-models-"));
  const prevModelsDir = process.env.MIDAS_MODELS_DIR;
  process.env.MIDAS_MODELS_DIR = tmpModels;
  const upstream = http.createServer((req, res) => {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "permissions-policy": "camera=(), microphone=()",
      "content-security-policy": "default-src 'none'; script-src 'self'",
    });
    res.end("<!doctype html><html><head></head><body>ok</body></html>");
  });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  const token = "a".repeat(64);
  const host = await createHost({
    queue: new Queue(),
    token,
    upstream: new URL("http://127.0.0.1:" + upstream.address().port),
  });
  try {
    const hostOrigin = host.url.slice(0, -1);
    const statusNoAuth = await fetch(new URL("/__midas/gaze/status", host.url));
    assert.equal(statusNoAuth.status, 403);

    const statusAuth = await fetch(new URL("/__midas/gaze/status", host.url), {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal(statusAuth.status, 200);
    const statusJson = await statusAuth.json();
    assert.equal(typeof statusJson.ready, "boolean");
    assert(Array.isArray(statusJson.missing));

    const mathRes = await fetch(new URL("/__midas/gaze/math.js", host.url));
    assert.equal(mathRes.status, 200);
    assert.match(mathRes.headers.get("content-type"), /javascript/);
    assert.match(await mathRes.text(), /FEATURE_DIM/);

    const prepRes = await fetch(new URL("/__midas/gaze/preprocess.js", host.url));
    assert.equal(prepRes.status, 200);
    assert.match(prepRes.headers.get("content-type"), /javascript/);
    assert.match(await prepRes.text(), /preprocessEyeRoiPixels/);

    const visionRes = await fetch(new URL("/__midas/vision", host.url));
    assert.equal(visionRes.status, 200);
    assert.match(visionRes.headers.get("content-type"), /text\/html/);
    assert.match(await visionRes.text(), /Midas/);
    const visionCsp = visionRes.headers.get("content-security-policy");
    assert(visionCsp && visionCsp.includes("nonce-"));
    assert(visionCsp.includes("'wasm-unsafe-eval'"));

    const profileNoAuth = await fetch(new URL("/__midas/gaze/profile", host.url));
    assert.equal(profileNoAuth.status, 403);

    const profileEmpty = await fetch(new URL("/__midas/gaze/profile", host.url), {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal(profileEmpty.status, 200);
    assert.deepEqual(await profileEmpty.json(), { profile: null });

    const profilePost = await fetch(new URL("/__midas/gaze/profile", host.url), {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Origin: hostOrigin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ version: 2, dim: 27, test: true }),
    });
    assert.equal(profilePost.status, 200);
    const postJson = await profilePost.json();
    assert.equal(postJson.ok, true);

    const profileGet = await fetch(new URL("/__midas/gaze/profile", host.url), {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal(profileGet.status, 200);
    const gotJson = await profileGet.json();
    assert.equal(gotJson.profile.version, 2);
    assert.equal(gotJson.profile.dim, 27);
    assert.equal(gotJson.profile.test, true);

    const profileDel = await fetch(new URL("/__midas/gaze/profile", host.url), {
      method: "DELETE",
      headers: {
        Authorization: "Bearer " + token,
        Origin: hostOrigin,
      },
    });
    assert.equal(profileDel.status, 200);
    assert.deepEqual(await profileDel.json(), { ok: true });

    const profileAfterDel = await fetch(new URL("/__midas/gaze/profile", host.url), {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal(profileAfterDel.status, 200);
    assert.deepEqual(await profileAfterDel.json(), { profile: null });

    const travRes = await fetch(
      new URL("/__midas/gaze/assets/..%2Fpackage.json", host.url),
    );
    assert.equal(travRes.status, 404);
    const unknownRes = await fetch(
      new URL("/__midas/gaze/assets/nope.js", host.url),
    );
    assert.equal(unknownRes.status, 404);

    const transcribeNoAuth = await fetch(
      new URL("/__midas/transcribe", host.url),
      {
        method: "POST",
        headers: { Origin: hostOrigin },
        body: Buffer.from("fake"),
      },
    );
    assert.equal(transcribeNoAuth.status, 403);

    const pageRes = await fetch(host.url);
    assert.equal(pageRes.status, 200);
    assert.equal(pageRes.headers.get("permissions-policy"), null);
    const csp = pageRes.headers.get("content-security-policy");
    assert(csp && csp.includes("'wasm-unsafe-eval'"));
    assert(csp.includes("connect-src 'self'"));
  } finally {
    if (prevModelsDir === undefined) delete process.env.MIDAS_MODELS_DIR;
    else process.env.MIDAS_MODELS_DIR = prevModelsDir;
    await host.close();
    upstream.closeAllConnections();
    upstream.close();
    fs.rmSync(tmpModels, { recursive: true, force: true });
  }
});

test("MCP: open_design({ vision: true }) opens standalone Vision studio offline", async () => {
  const empty = fs.mkdtempSync(join(os.tmpdir(), "midas-vision-empty-"));
  const tmpModels = fs.mkdtempSync(join(os.tmpdir(), "midas-vision-models-"));
  for (const key of Object.keys(GAZE_ASSETS)) {
    const dest = join(tmpModels, key);
    fs.mkdirSync(dirnameFallback(dest), { recursive: true });
    fs.writeFileSync(dest, "dummy");
  }
  const client = new Client({ name: "midas-vision-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
      env: { ...process.env, MIDAS_MODELS_DIR: tmpModels },
    }),
  );
  try {
    const res = await client.callTool({
      name: "open_design",
      arguments: { project: empty, vision: true, browser: false },
    });
    assert(!res.isError, res.content?.[0]?.text);
    const body = JSON.parse(res.content[0].text);
    assert(body.url.includes("/__midas/vision#midas="), body.url);
    assert(body.visionUrl.endsWith("/__midas/vision"), body.visionUrl);
    const pageRes = await fetch(body.visionUrl);
    assert.equal(pageRes.status, 200, `GET ${body.visionUrl} returned ${pageRes.status}`);
    assert.match(pageRes.headers.get("content-type"), /text\/html/);
    assert.match(await pageRes.text(), /Midas/);
    await client.callTool({ name: "close_design" });
  } finally {
    await client.close();
    fs.rmSync(empty, { recursive: true, force: true });
    fs.rmSync(tmpModels, { recursive: true, force: true });
  }
});

test("runner hasDevScript recognizes start:dev and serve", () => {
  assert.equal(hasDevScript({ scripts: { "start:dev": "node a.js" } }), "start:dev");
  assert.equal(hasDevScript({ scripts: { serve: "node b.js" } }), "serve");
  assert.equal(hasDevScript({ scripts: { build: "tsc" } }), null);
});

test("open_design auto-detects a single frontend subfolder in a monorepo", async () => {
  const mono = fs.mkdtempSync(join(os.tmpdir(), "midas-mono-"));
  fs.mkdirSync(join(mono, "frontend"), { recursive: true });
  fs.writeFileSync(join(mono, "frontend", "index.html"), "<h1>Mono</h1>");
  const client = new Client({ name: "midas-mono-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/server.js"],
    }),
  );
  try {
    const res = await client.callTool({
      name: "open_design",
      arguments: { project: mono, browser: false },
    });
    assert(!res.isError, res.content?.[0]?.text);
    const body = JSON.parse(res.content[0].text);
    assert.equal(body.project, join(mono, "frontend"));
    assert(body.draft, "expected isolated draft for static frontend subfolder");
    const html = await (await fetch(body.url.split("#")[0])).text();
    assert.match(html, /Mono/);
    await client.callTool({ name: "close_design" });
  } finally {
    await client.close();
    fs.rmSync(mono, { recursive: true, force: true });
  }
});

test("createDraftAsync deduplicates case-colliding git index entries", async () => {
  const { createDraftAsync } = await import("../src/draft.js");
  await withProject({ "Button.js": "export const B = 1;", "a.css": "a{}" }, async (dir, at) => {
    const git = (...args) => execFileSync("git", args, { cwd: dir });
    git("init", "-q");
    git("add", "-A");
    const sameName = fs.existsSync(at("BUTTON.js"));
    if (sameName) {
      git("config", "core.ignorecase", "false");
      const sha = git("hash-object", "-w", "Button.js").toString().trim();
      git("update-index", "--add", "--cacheinfo", `100644,${sha},button.js`);
    }
    const d = await createDraftAsync(dir);
    try {
      assert.deepEqual(d.review().files, []);
    } finally {
      d.close();
    }
  });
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
      wsFrame(0x1, Buffer.from(JSON.stringify({ type: "update", updates: [] }))),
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

test("Queue accepts selection.region and recovering; finished edit supports 1-click undo; ensureFresh waits for restarting upstream", async () => {
  // 1. Queue region + recovering
  const q = new Queue();
  q.recovering = true;
  const regSel = {
    viewport: [1280, 720],
    scroll: [0, 0],
    items: [],
    scope: "instance",
    changes: {},
    region: { box: [10, 20, 120, 80], inContainer: [0.1, 0.2] },
  };
  const regId = randomUUID();
  const submitted = q.receive({
    action: "submit",
    id: regId,
    prompt: "add card here",
    selection: regSel,
  });
  assert.equal(submitted.recovering, true);
  assert.deepEqual(q.selection.region, regSel.region);
  assert.equal(q.receive({ action: "poll" }).recovering, true);

  // 2. 1-click undo on finished MCP request
  const project = fs.mkdtempSync(join(os.tmpdir(), "midas-undo-job-"));
  fs.writeFileSync(join(project, "index.html"), "<h1>before</h1>");
  const client = new Client({ name: "midas-undo-test", version: "1" });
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
    const id = randomUUID();
    await post({
      action: "submit",
      id,
      prompt: "change heading",
      selection: {
        viewport: [800, 600],
        scroll: [0, 0],
        items: [],
        scope: "instance",
        changes: {},
      },
    });
    assert.equal((await call("wait_for_request", { seconds: 1 })).id, id);
    fs.writeFileSync(join(draft, "index.html"), "<h1>after</h1>");
    await call("finish_request", { id, feedback: "Updated", success: true });
    const afterFinish = await post({ action: "poll" });
    assert.equal(afterFinish.undoId, id);
    const revBeforeUndo = Number((await fetch(base)).headers.get("x-midas-rev"));
    const undone = await post({ action: "undo", id });
    assert.equal(undone.undoId, undefined);
    assert.equal(
      undone.jobs.find((j) => j.id === id)?.status,
      "undone",
    );
    assert.equal(
      fs.readFileSync(join(draft, "index.html"), "utf8"),
      "<h1>before</h1>",
    );
    const revAfterUndo = Number((await fetch(base)).headers.get("x-midas-rev"));
    assert(revAfterUndo > revBeforeUndo, "undo must bump rev for reload");
    await call("close_design");
  } finally {
    await client.close();
    fs.rmSync(project, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    });
  }

  // 3. ensureFresh waits for temporarily restarting upstream before bumping rev
  const probeSrv = net.createServer();
  await new Promise((ok) => probeSrv.listen(0, "127.0.0.1", ok));
  const restartPort = probeSrv.address().port;
  await new Promise((ok) => probeSrv.close(ok));
  const host = await createHost({
    queue: new Queue(),
    token: "t",
    upstream: new URL("http://127.0.0.1:" + restartPort),
  });
  const ac = new AbortController();
  const lateUpstream = http.createServer((req, res) =>
    res.writeHead(200, { "content-type": "text/html" }).end("<p>back</p>"),
  );
  try {
    const sse = await fetch(new URL("/__midas/events", host.url), {
      headers: { authorization: "Bearer t" },
      signal: ac.signal,
    });
    let buf = "";
    const dec = new TextDecoder();
    const reader = sse.body.getReader();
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
      const m = buf.match(/"rev":(\d+)/g);
      return m ? Number(m.at(-1).split(":")[1]) : -1;
    };
    const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
    while (lastRev() < 0) await pause(15);
    const t0 = Date.now();
    host.ensureFresh(t0);
    await pause(120);
    assert.equal(lastRev(), 0, "must wait while upstream is still down");
    await new Promise((ok) => lateUpstream.listen(restartPort, "127.0.0.1", ok));
    const end = Date.now() + 2000;
    while (lastRev() < 1 && Date.now() < end) await pause(25);
    assert.equal(lastRev(), 1, "must bump rev once upstream answers again");
    assert(Date.now() - t0 >= 120);
    ac.abort();
    await pump;
  } finally {
    ac.abort();
    await host.close();
    lateUpstream.closeAllConnections?.();
    lateUpstream.close();
  }
});
