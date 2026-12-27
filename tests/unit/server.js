import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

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
