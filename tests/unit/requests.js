import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Queue } from "../../src/queue.js";
import { createHost } from "../../src/host.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { withProject, withMidas, pause } from "../helpers.js";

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
    fs.rmSync(project, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    });
  }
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
    const revBeforeUndo = Number(
      (await fetch(base)).headers.get("x-midas-rev"),
    );
    const undone = await post({ action: "undo", id });
    assert.equal(undone.undoId, undefined);
    assert.equal(undone.jobs.find((j) => j.id === id)?.status, "undone");
    assert.equal(
      fs.readFileSync(join(draft, "index.html"), "utf8"),
      "<h1>before</h1>",
    );
    const revAfterUndo = Number((await fetch(base)).headers.get("x-midas-rev"));
    assert.equal(
      revAfterUndo > revBeforeUndo,
      true,
      "undo must bump rev for reload",
    );
    // finish_request({ wait: true }) finishes and immediately claims the next request in one call,
    // and compacts empty selection fields.
    const nextA = randomUUID();
    const nextB = randomUUID();
    await post({
      action: "submit",
      id: nextA,
      prompt: "first chained",
      selection: {
        viewport: [800, 600],
        scroll: [0, 0],
        items: [
          {
            source: null,
            component: null,
            tag: "h1",
            path: "body > h1:nth-child(1)",
            classes: "",
            box: [0, 0, 100, 20],
            styles: {},
            variables: {},
            parents: [],
            scroll: [],
            related: [],
          },
        ],
        scope: "instance",
        changes: {},
      },
    });
    const claimedA = await call("wait_for_request", { seconds: 1 });
    assert.equal(claimedA.id, nextA);
    assert.equal("changes" in claimedA.selection, false);
    assert.equal("source" in claimedA.selection.items[0], false);
    assert.equal("styles" in claimedA.selection.items[0], false);
    assert.equal("feedback" in claimedA, false);
    const chained = call("finish_request", {
      id: nextA,
      feedback: "Done A",
      wait: true,
    });
    await pause(50);
    await post({
      action: "submit",
      id: nextB,
      prompt: "second chained",
      selection: {
        viewport: [800, 600],
        scroll: [0, 0],
        items: [],
        scope: "instance",
        changes: {},
      },
    });
    const claimedB = await chained;
    assert.equal(claimedB.ok, true);
    assert.equal(claimedB.id, nextB);
    assert.equal(claimedB.prompt, "second chained");
    await call("finish_request", { id: nextB, feedback: "Done B" });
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
    await new Promise((ok) =>
      lateUpstream.listen(restartPort, "127.0.0.1", ok),
    );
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
