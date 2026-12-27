import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Queue } from "../src/queue.js";
import { createHost } from "../src/host.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export const tail = 'src="/__midas/overlay.js"></script></body>';
export async function withHost(opts, run) {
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

export async function withProject(files, run, git = false) {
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
export async function withMidas(project, run) {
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
export const pause = (ms) => new Promise((r) => setTimeout(r, ms));
