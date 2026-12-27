import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { probeLocalWebServer } from "../../src/runner.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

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
    fs.rmSync(project, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 50,
    });
  }
});

// A temp project, optionally a git repository, removed at the end.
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

test("open_design returns a Turn-1 startup blueprint for stopped multi-service folders", async () => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), "midas-blueprint-"));
  fs.writeFileSync(join(dir, "docker-compose.yml"), "services: {}\n");
  fs.writeFileSync(
    join(dir, ".env.example"),
    "API_URL=http://127.0.0.1:8000\n",
  );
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
      assert.match(
        msg,
        /apps\/frontend \(managed:start, missing node_modules\)/,
      );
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
