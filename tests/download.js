import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import fs from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir, homedir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const dir = fs.mkdtempSync(join(tmpdir(), "midas-download-"));
const source = process.argv.includes("--source");
const filename = source ? "HEAD.tar.gz" : "midas-ui.tgz";
if (source) {
  const root = join(dir, "midas-HEAD");
  fs.mkdirSync(root);
  const pkg = JSON.parse(fs.readFileSync("package.json"));
  for (const file of ["package.json", "package-lock.json", ...pkg.files])
    fs.cpSync(file, join(root, file), { recursive: true });
  execFileSync("tar", ["-czf", filename, "midas-HEAD"], { cwd: dir });
}
const archive = fs.readFileSync(join(source ? dir : "release", filename));
const home = join(dir, "home"),
  cwd = join(dir, "workspace");
fs.mkdirSync(home);
fs.mkdirSync(cwd);
fs.mkdirSync(join(home, ".codex"));
// Every installer run must use a throwaway profile: cleanup deletes runtimes.
const isolated = (e) => {
  for (const key of ["HOME", "USERPROFILE"])
    assert(
      e[key] &&
        resolve(e[key]).toLowerCase() !== resolve(homedir()).toLowerCase(),
      key,
    );
  return e;
};
const env = isolated({
  ...process.env,
  USERPROFILE: home,
  HOME: home,
  CODEX_HOME: join(home, ".codex"),
  npm_config_cache: join(dir, "cache"),
});
const server = createServer((req, res) => {
  if (req.url !== "/" + filename) return res.writeHead(404).end();
  res.writeHead(200, {
    "Content-Type": "application/octet-stream",
    "Content-Length": archive.length,
  });
  res.end(archive);
});
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port + "/" + filename;
  const win = process.platform === "win32";
  async function invoke(...args) {
    const child = spawn(
      win ? "npx.cmd" : "npx",
      ["-y", "--allow-remote=root", url, ...args],
      { cwd, env, stdio: "inherit", shell: win, windowsHide: true },
    );
    const [status] = await once(child, "exit");
    assert.equal(status, 0);
  }
  if (source) {
    await invoke("install", "codex");
    assert(!fs.existsSync(join(home, ".claude.json")));
  } else await invoke();
  await invoke("doctor", "codex");
  assert.deepEqual(fs.readdirSync(cwd), []);
  const cfg = fs.readFileSync(join(home, ".codex/config.toml"), "utf8");
  assert.match(cfg, /mcp_servers.midas/);
  const [runtime] = JSON.parse(cfg.match(/^args = (.*)$/m)[1]);
  assert(fs.existsSync(runtime));
  const mcp = new Client({ name: "midas-download", version: "1" });
  await mcp.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: JSON.parse(cfg.match(/^args = (.*)$/m)[1]),
      env,
    }),
  );
  assert.equal((await mcp.listTools()).tools.length, 9);
  await mcp.close();
  assert(fs.existsSync(join(home, ".agents/skills/midas/SKILL.md")));
  console.log("PASS one-command install from URL in empty workspace");
  // npx serve runs from the npx cache: no runtime copy in a fresh profile.
  const fresh = join(dir, "fresh");
  fs.mkdirSync(fresh);
  const served = new Client({ name: "midas-npx", version: "1" });
  await served.connect(
    new StdioClientTransport({
      command: "npx",
      args: ["-y", "--allow-remote=root", url, "serve"],
      cwd,
      env: isolated({ ...env, HOME: fresh, USERPROFILE: fresh }),
    }),
  );
  assert.equal((await served.listTools()).tools.length, 9);
  await served.close();
  assert.deepEqual(fs.readdirSync(fresh), []);
  console.log("PASS npx serve without runtime copy");
} finally {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
