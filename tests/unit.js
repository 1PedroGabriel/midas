import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import zlib from "node:zlib";
import { join, resolve } from "node:path";
import { build } from "vite";
import { execFileSync } from "node:child_process";
import { Queue } from "../src/queue.js";
import { instrument, instrumentHtml } from "../src/instrument.js";
import { createHost } from "../src/host.js";
import { toHex } from "../src/inspector/fields.js";
import { createDraft } from "../src/draft.js";

test("JSX elements get source and component", () => {
  const src = instrument("function Card(){return <button/>}", "Card.tsx");
  assert.match(src, /Card.tsx:1:24/);
  assert.match(src, /data-od-component="Card"/);
});

test("HTML elements get line and column, skipping head, comments and scripts", () => {
  const html = instrumentHtml(
    '<!doctype html>\n<html><body>\n  <main><!-- <p> --><script>"<b>"</script>\n<h1>Oi</h1></main></body></html>',
    "a b.html",
  );
  assert.match(html, /<main data-od-source="a%20b.html:3:3">/);
  assert.match(html, /<h1 data-od-source="a%20b.html:4:1">/);
  assert.doesNotMatch(html, /<(html|p|b) data-od-source/);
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

test("color swatches skip transparent and non-rgb values", () => {
  assert.equal(toHex("rgb(17, 136, 68)"), "#118844");
  assert.equal(toHex("rgba(0, 0, 0, 0)"), null);
  assert.equal(toHex("oklch(0.7 0.1 200)"), null);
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
      /data-od-source|data-od-component|__open_designer|open-designer/,
    );
});

const tail = 'src="/__open_designer/overlay.js"></script></body>';
async function withHost(opts, run) {
  const host = await createHost({ queue: new Queue(), token: "t", ...opts });
  const get = (p, init) =>
    fetch(new URL(p, host.url), { redirect: "manual", ...init });
  try {
    assert.equal(
      (await get("/__open_designer", { method: "POST", body: "{}" })).status,
      403,
    );
    assert.match(
      await (await get("/__open_designer/overlay.js")).text(),
      /open-designer/,
    );
    await run(get);
  } finally {
    await host.close();
  }
}

test("static host serves instrumented HTML and hides private files", async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), "od-host-"));
  fs.writeFileSync(join(tmp, "index.html"), "<body><h1>Static</h1></body>");
  fs.writeFileSync(join(tmp, ".env"), "SECRET=1");
  try {
    await withHost({ root: tmp }, async (get) => {
      const page = await (await get("/")).text();
      assert(page.endsWith(tail));
      assert.match(page, /<h1 data-od-source="index.html:1:7">/);
      assert.equal((await get("/.env")).status, 404);
      assert.equal((await get("/..%2f..%2fetc/hosts")).status, 404);
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("proxy injects HTML only, rewrites redirects and survives bad encodings", async () => {
  const upstream = http
    .createServer((req, res) => {
      const self = "http://127.0.0.1:" + upstream.address().port;
      if (req.url === "/go")
        return res.writeHead(302, { location: self + "/" }).end();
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
      res.writeHead(200, {
        "content-type": req.url === "/" ? "text/html" : "text/plain",
      });
      res.end(
        req.url === "/"
          ? "<body><p>" + req.headers.host + "</p></body>"
          : "raw",
      );
    })
    .listen(0, "127.0.0.1");
  await new Promise((ok) => upstream.once("listening", ok));
  const url = new URL("http://127.0.0.1:" + upstream.address().port);
  try {
    await withHost({ upstream: url }, async (get) => {
      const page = await (await get("/")).text();
      assert(page.endsWith(tail));
      assert.match(page, new RegExp("<p>" + url.host));
      assert.equal(await (await get("/x")).text(), "raw");
      assert.equal((await get("/go")).headers.get("location"), "/");
      assert.equal((await get("/cached")).status, 304);
      assert.equal(await (await get("/", { method: "HEAD" })).text(), "");
      assert.equal((await get("/broken")).status, 200);
      assert(
        (await (await get("/zipped")).text()).startsWith("<body>z<script"),
      );
    });
  } finally {
    upstream.close();
  }
});

test("plugin manifests match package.json version", () => {
  execFileSync(process.execPath, ["scripts/sync-version.js", "--check"]);
});

test("an unapplied draft resumes and follows untouched originals", () => {
  const project = fs.mkdtempSync(join(os.tmpdir(), "od-draft-"));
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
    assert(!fs.existsSync(join(project, ".open-designer-drafts")));
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});
