import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import { join } from "node:path";
import { Queue } from "../../src/queue.js";
import { Diagnostics } from "../../src/diagnostics.js";
import { createHost, projectPort } from "../../src/host.js";
import { inject } from "../../src/inject.js";
import { loopback, parseLocalTarget } from "../../src/local.js";
import { tail, withHost, withProject, pause } from "../helpers.js";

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
  const parsed = parseLocalTarget("http://localhost:3000/dashboard?tab=1#sec");
  assert.equal(parsed.upstream.origin, "http://localhost:3000");
  assert.equal(parsed.startPath, "/dashboard?tab=1");
  assert.throws(() => parseLocalTarget("http://user:pass@localhost:3000/"));
  assert.throws(() => parseLocalTarget("https://localhost:3000/dashboard"));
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

test("projectPort is deterministic and createHost falls back when preferredPort is busy", async () => {
  const p1 = projectPort("/tmp/demo-app");
  const p2 = projectPort("/tmp/demo-app");
  assert.equal(p1, p2);
  assert(p1 >= 45000 && p1 < 50000);
  await withProject({ "index.html": "<p>ok</p>" }, async (dir) => {
    const first = await createHost({
      queue: new Queue(),
      token: "t1",
      root: dir,
      preferredPort: p1,
    });
    const second = await createHost({
      queue: new Queue(),
      token: "t2",
      root: dir,
      preferredPort: p1,
    });
    try {
      assert.equal(Number(new URL(first.url).port), p1);
      assert.notEqual(new URL(second.url).port, new URL(first.url).port);
    } finally {
      await second.close();
      await first.close();
    }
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

test("host: transcribe route enforces auth and strips permissions-policy", async () => {
  const upstream = http.createServer((req, res) => {
    res
      .writeHead(200, {
        "content-type": "text/html",
        "permissions-policy": "camera=(), microphone=()",
        "content-security-policy": "default-src 'none'",
      })
      .end("<!doctype html><html><body>hi</body></html>");
  });
  await new Promise((ok) => upstream.listen(0, "127.0.0.1", ok));
  const token = "a".repeat(64);
  const host = await createHost({
    queue: new Queue(),
    token,
    upstream: new URL("http://127.0.0.1:" + upstream.address().port),
  });
  try {
    const hostOrigin = new URL(host.url).origin;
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
    assert(csp && csp.includes("connect-src 'self'"));
    assert(!csp.includes("'wasm-unsafe-eval'"));
  } finally {
    await host.close();
    upstream.closeAllConnections();
    upstream.close();
  }
});
