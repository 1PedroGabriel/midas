import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { Queue } from "../../src/queue.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const execFileAsync = promisify(execFile);

test("telemetry stays off by default, honors env overrides, sends exact payload when opted in, and fails silently", async () => {
  const home = fs.mkdtempSync(join(os.tmpdir(), "midas-tel-home-"));
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      received.push({
        method: req.method,
        url: req.url,
        body: JSON.parse(Buffer.concat(chunks).toString("utf8")),
      });
      res.writeHead(204).end();
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const endpoint = `http://127.0.0.1:${server.address().port}/v1/event`;
  const runInline = async (code, extraEnv = {}) =>
    (
      await execFileAsync(
        process.execPath,
        ["--input-type=module", "-e", code],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            HOME: home,
            USERPROFILE: home,
            DO_NOT_TRACK: "",
            MIDAS_TELEMETRY: "",
            MIDAS_TELEMETRY_ENDPOINT: endpoint,
            ...extraEnv,
          },
        },
      )
    ).stdout;
  const cli = async (sub, extraEnv = {}) =>
    (
      await execFileAsync(process.execPath, ["cli.js", "telemetry", sub], {
        encoding: "utf8",
        env: {
          ...process.env,
          HOME: home,
          USERPROFILE: home,
          DO_NOT_TRACK: "",
          MIDAS_TELEMETRY: "",
          MIDAS_TELEMETRY_ENDPOINT: endpoint,
          ...extraEnv,
        },
      })
    ).stdout;
  try {
    // Unset preference with endpoint configured -> prompt (not sending yet).
    const initial = JSON.parse(
      await runInline(
        `import * as t from "./src/telemetry.js"; console.log(JSON.stringify({ s: t.telemetryStatus(), sent: t.sendTelemetry("session_started", "0.5.0") }));`,
      ),
    );
    assert.equal(initial.s.state, "prompt");
    assert.equal(initial.sent, false);
    assert.equal(received.length, 0);

    // Without any endpoint configured, default state is off (never prompts).
    const noEndpoint = JSON.parse(
      await runInline(
        `import * as t from "./src/telemetry.js"; console.log(JSON.stringify(t.telemetryStatus()));`,
        { MIDAS_TELEMETRY_ENDPOINT: "" },
      ),
    );
    assert.equal(noEndpoint.state, "off");

    // DO_NOT_TRACK=1 and MIDAS_TELEMETRY=0 suppress prompting and sending.
    for (const env of [{ DO_NOT_TRACK: "1" }, { MIDAS_TELEMETRY: "0" }]) {
      const blocked = JSON.parse(
        await runInline(
          `import * as t from "./src/telemetry.js"; console.log(JSON.stringify({ s: t.telemetryStatus(), sent: t.sendTelemetry("session_started", "0.5.0") }));`,
          env,
        ),
      );
      assert.equal(blocked.s.state, "off");
      assert.equal(blocked.s.source, "env");
      assert.equal(blocked.sent, false);
    }

    // CLI opt-in persists preference and sends exact { event, version } only.
    assert.match(await cli("on"), /enabled/i);
    assert.match(await cli("status"), /Telemetry: on/i);
    assert.equal(
      (
        await runInline(
          `import { sendTelemetry } from "./src/telemetry.js"; sendTelemetry("session_started", "0.5.0"); sendTelemetry("request_sent", "0.5.0"); sendTelemetry("unknown_event", "0.5.0"); await new Promise((r) => setTimeout(r, 200)); console.log("ok");`,
        )
      ).trim(),
      "ok",
    );
    for (let i = 0; i < 40 && received.length < 2; i++)
      await new Promise((r) => setTimeout(r, 25));
    assert.equal(received.length, 2);
    assert.deepEqual(received[0], {
      method: "POST",
      url: "/v1/event",
      body: { event: "session_started", version: "0.5.0" },
    });
    assert.deepEqual(received[1], {
      method: "POST",
      url: "/v1/event",
      body: { event: "request_sent", version: "0.5.0" },
    });

    // Dead endpoint fails silently without throwing.
    assert.equal(
      (
        await runInline(
          `import { sendTelemetry } from "./src/telemetry.js"; console.log(sendTelemetry("session_started", "0.5.0")); await new Promise((r) => setTimeout(r, 200));`,
          { MIDAS_TELEMETRY_ENDPOINT: "http://127.0.0.1:1/v1/event" },
        )
      ).trim(),
      "true",
    );

    // CLI opt-out persists off.
    assert.match(await cli("off"), /disabled/i);
    assert.match(await cli("status"), /Telemetry: off/i);

    // Queue supports close and telemetry actions cleanly.
    const q = new Queue();
    let closed = false,
      pref = null;
    q.telemetry = "prompt";
    q.onClose = () => (closed = true);
    q.onTelemetry = (v) => (pref = v);
    const poll = q.receive({ action: "poll" });
    assert.equal(poll.telemetry, "prompt");
    q.receive({ action: "telemetry", enabled: false });
    assert.equal(pref, false);
    const closing = q.receive({ action: "close" });
    assert.equal(closing.closing, true);
    await new Promise((r) => setImmediate(r));
    assert.equal(closed, true);

    // End-to-end MCP: browser close action wakes wait_for_request with status: "closed",
    // and route URLs open at startPath.
    const project = fs.mkdtempSync(join(os.tmpdir(), "midas-close-test-"));
    const upstream = http.createServer((req, res) =>
      res
        .writeHead(200, { "content-type": "text/html" })
        .end("<body>ok</body>"),
    );
    await new Promise((ok) => upstream.listen(0, "127.0.0.1", ok));
    const client = new Client({ name: "midas-close-test", version: "1" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["src/server.js"],
        env: {
          ...process.env,
          HOME: home,
          USERPROFILE: home,
          DO_NOT_TRACK: "",
          MIDAS_TELEMETRY: "",
          MIDAS_TELEMETRY_ENDPOINT: endpoint,
        },
      }),
    );
    try {
      const opened = JSON.parse(
        (
          await client.callTool({
            name: "open_design",
            arguments: {
              project,
              url: `http://127.0.0.1:${upstream.address().port}/dashboard?tab=1`,
              browser: false,
            },
          })
        ).content[0].text,
      );
      const [baseUrl, hash] = opened.url.split("#midas=");
      assert.match(baseUrl, /\/dashboard\?tab=1$/);
      const origin = new URL(baseUrl).origin;
      const rpc = (body) =>
        fetch(origin + "/__midas", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: origin,
            Authorization: "Bearer " + hash,
          },
          body: JSON.stringify(body),
        }).then((r) => r.json());
      const waiting = client.callTool({
        name: "wait_for_request",
        arguments: { seconds: 10 },
      });
      await new Promise((r) => setTimeout(r, 80));
      const closeRes = await rpc({ action: "close" });
      assert.equal(closeRes.closing, true);
      const waitRes = JSON.parse((await waiting).content[0].text);
      assert.equal(waitRes.status, "closed");
    } finally {
      await client.close();
      upstream.closeAllConnections();
      upstream.close();
      fs.rmSync(project, { recursive: true, force: true });
    }
  } finally {
    server.closeAllConnections();
    server.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
