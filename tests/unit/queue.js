import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { Queue } from "../../src/queue.js";
import { waitSeconds } from "../../src/wait.js";
import { createHost } from "../../src/host.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { pause } from "../helpers.js";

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
    let after;
    for (const end = Date.now() + 10000; ; await pause(100)) {
      after = await call("get_diagnostics");
      if (!after.devServer.running || Date.now() > end) break;
    }
    assert.equal(after.devServer.running, false);
    assert.match(after.devServer.restart, /close_design/);
    assert(after.problems.some((x) => /exited with code 3/.test(x.message)));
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
});
