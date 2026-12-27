import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import { join } from "node:path";
import { build } from "vite";
import {
  hasDevScript,
  detectPackageManager,
  stripAnsi,
  localUrls,
  startDevServer,
} from "../../src/runner.js";
import { withProject } from "../helpers.js";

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

test("runner hasDevScript recognizes start:dev and serve", () => {
  assert.equal(
    hasDevScript({ scripts: { "start:dev": "node a.js" } }),
    "start:dev",
  );
  assert.equal(hasDevScript({ scripts: { serve: "node b.js" } }), "serve");
  assert.equal(hasDevScript({ scripts: { build: "tsc" } }), null);
});
