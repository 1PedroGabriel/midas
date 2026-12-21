import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const dir = fs.mkdtempSync(join(tmpdir(), "od-vite-"));
const home = fs.mkdtempSync(join(tmpdir(), "od-user-"));
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  CODEX_HOME: join(home, ".codex"),
};
const cli = resolve("cli.js");
function run(bin, args, cwd = dir, env = process.env) {
  const r = spawnSync(bin, args, {
    cwd,
    env,
    stdio: "inherit",
    shell: process.platform === "win32" && bin === "npm.cmd",
    windowsHide: true,
  });
  assert.equal(r.status, 0);
}
const file = (f) => join(dir, f);
const write = (f, value) => fs.writeFileSync(file(f), value);
const read = (f) => fs.readFileSync(file(f), "utf8");
try {
  run(
    process.execPath,
    [
      "-e",
      "require('node:assert/strict').equal(require('node:os').homedir(),process.env.HOME)",
    ],
    dir,
    env,
  );
  const user = (cmd, ...clients) =>
    run(process.execPath, [cli, cmd, ...clients], dir, env);
  user("install", "codex");
  assert.deepEqual(fs.readdirSync(dir), []);
  assert(!fs.existsSync(join(home, ".claude.json")));
  assert.match(
    fs.readFileSync(join(home, ".codex/config.toml"), "utf8"),
    /mcp_servers.open-designer/,
  );
  fs.writeFileSync(
    join(home, ".claude.json"),
    JSON.stringify({
      other: true,
      mcpServers: { other: { command: "example" } },
    }),
  );
  for (const folder of [".cursor", ".gemini/config"])
    fs.mkdirSync(join(home, folder), { recursive: true });
  user("install");
  user("update");
  user("doctor");
  const configs = [
    ".claude.json",
    ".cursor/mcp.json",
    ".gemini/config/mcp_config.json",
  ];
  for (const config of configs) {
    const server = JSON.parse(fs.readFileSync(join(home, config))).mcpServers[
      "open-designer"
    ];
    assert(fs.existsSync(server.args[0]));
  }
  for (const base of [".agents", ".claude", ".cursor", ".gemini/config"])
    assert(fs.existsSync(join(home, base, "skills/open-designer/SKILL.md")));
  assert.deepEqual(fs.readdirSync(dir), []);
  write(
    "package.json",
    JSON.stringify({
      name: "independent",
      private: true,
      type: "module",
      devDependencies: { vite: "7.3.6" },
    }),
  );
  write(
    "index.html",
    '<meta charset="utf-8"><body><script type="module" src="/main.tsx"></script></body>',
  );
  write(
    "main.tsx",
    "/** @jsx h */\nfunction h(tag:string,props:any,text:string){let el=document.createElement(tag);for(const k in props)el.setAttribute(k,props[k]);el.textContent=text;return el}\ndocument.body.append(<h1>External Vite</h1>)",
  );
  write(
    ".mcp.json",
    '{\n // preserve this\n "mcpServers":{"existing":{"command":"other"}}\n}',
  );
  fs.mkdirSync(file(".codex"));
  write(".codex/config.toml", "# keep\n[features]\nfoo = false\n");
  run(process.platform === "win32" ? "npm.cmd" : "npm", [
    "install",
    "--no-audit",
    "--no-fund",
    "--ignore-scripts",
  ]);
  const snapshot = () =>
    fs
      .readdirSync(dir, { recursive: true })
      .filter((f) => !f.startsWith("node_modules"))
      .sort()
      .map((f) => [f, fs.statSync(file(f)).isFile() ? read(f) : null]);
  const before = snapshot();
  const globalServer = JSON.parse(fs.readFileSync(join(home, ".claude.json")))
    .mcpServers["open-designer"].args[0];
  run(process.execPath, ["tests/browser.js"], process.cwd(), {
    ...process.env,
    OD_PROJECT: dir,
    OD_SERVER: globalServer,
  });
  user("uninstall");
  user("uninstall");
  assert.deepEqual(JSON.parse(fs.readFileSync(join(home, ".claude.json"))), {
    other: true,
    mcpServers: { other: { command: "example" } },
  });
  assert.deepEqual(snapshot(), before);
  console.log("PASS user profiles, no application file changes");
  const invoke = (cmd) => run(process.execPath, [cli, cmd, "--project"]);
  invoke("install");
  const first = read(".mcp.json");
  invoke("update");
  invoke("doctor");
  assert.equal(first, read(".mcp.json"));
  assert.match(first, /preserve this/);
  const runtime = JSON.parse(read(".agents/mcp_config.json")).mcpServers[
    "open-designer"
  ].args[0];
  assert(fs.existsSync(runtime));
  run(process.execPath, ["tests/browser.js"], process.cwd(), {
    ...process.env,
    OD_PROJECT: dir,
    OD_SERVER: runtime,
  });
  run(process.execPath, [file("node_modules/vite/bin/vite.js"), "build"]);
  for (const f of fs.readdirSync(file("dist/assets")))
    assert.doesNotMatch(
      read("dist/assets/" + f),
      /data-od-source|open-designer/,
    );
  invoke("uninstall");
  invoke("uninstall");
  assert.match(read(".mcp.json"), /existing/);
  assert.doesNotMatch(read(".mcp.json"), /open-designer/);
  assert.equal(read(".codex/config.toml"), "# keep\n[features]\nfoo = false\n");
  console.log("PASS second project, install, update, doctor, uninstall");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
}
