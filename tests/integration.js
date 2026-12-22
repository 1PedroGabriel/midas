import fs from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const dir = fs.mkdtempSync(join(tmpdir(), "midas-vite-"));
const home = fs.mkdtempSync(join(tmpdir(), "midas-user-"));
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  CODEX_HOME: join(home, ".codex"),
};
const cli = resolve("cli.js");
const realHome = resolve(homedir()).toLowerCase();
// Every installer run must use a throwaway profile: cleanup deletes runtimes.
const isolated = (e) => {
  for (const key of ["HOME", "USERPROFILE"])
    assert(e[key] && resolve(e[key]).toLowerCase() !== realHome, key);
  return e;
};
function run(bin, args, cwd = dir, env = process.env) {
  if (args.includes(cli)) isolated(env);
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
    /mcp_servers.midas/,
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
      "midas"
    ];
    assert(fs.existsSync(server.args[0]));
  }
  for (const base of [".agents", ".claude", ".cursor", ".gemini/config"])
    assert(fs.existsSync(join(home, base, "skills/midas/SKILL.md")));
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
    .mcpServers["midas"].args[0];
  run(process.execPath, ["tests/browser.js"], process.cwd(), {
    ...process.env,
    MIDAS_PROJECT: dir,
    MIDAS_SERVER: globalServer,
  });
  user("uninstall");
  user("uninstall");
  assert.deepEqual(JSON.parse(fs.readFileSync(join(home, ".claude.json"))), {
    other: true,
    mcpServers: { other: { command: "example" } },
  });
  assert.deepEqual(snapshot(), before);
  // Files and skill folders created only for Midas leave no empty containers.
  for (const f of [
    ".cursor/mcp.json",
    ".gemini/config/mcp_config.json",
    ".claude/skills/midas",
    ".agents/skills/midas",
  ])
    assert(!fs.existsSync(join(home, f)), f);
  console.log("PASS user profiles, no application file changes");
  // An Open Designer (pre-0.4) install is migrated: its managed entries and unmodified skills go.
  const oldRuntime = join(home, ".open-designer/runtime/0123456789abcdef0123");
  const oldServer = join(oldRuntime, "src/server.js");
  const oldSkill = "---\nname: open-designer\n---\nOld skill\n";
  const legacyJson = () => {
    // Recreated each time: install deletes runtimes no config references.
    fs.mkdirSync(join(oldRuntime, "skills/open-designer"), { recursive: true });
    fs.writeFileSync(
      join(oldRuntime, "skills/open-designer/SKILL.md"),
      oldSkill,
    );
    const claude = JSON.parse(fs.readFileSync(join(home, ".claude.json")));
    claude.mcpServers["open-designer"] = { command: "node", args: [oldServer] };
    fs.writeFileSync(join(home, ".claude.json"), JSON.stringify(claude));
  };
  const legacySkill = (base, text = oldSkill) => {
    fs.mkdirSync(join(home, base, "skills/open-designer"), { recursive: true });
    fs.writeFileSync(join(home, base, "skills/open-designer/SKILL.md"), text);
  };
  const approvals = [
    "get_selection",
    "get_pending_requests",
    "wait_for_request",
    "send_feedback",
    "finish_request",
    "review_design",
    "close_design",
    "apply_design",
  ]
    .map(
      (t) =>
        `tools.${t}.approval_mode = "${t === "apply_design" ? "prompt" : "approve"}"\n`,
    )
    .join("");
  fs.appendFileSync(
    join(home, ".codex/config.toml"),
    `# Open Designer managed\n[mcp_servers.open-designer]\ncommand = "node"\nargs = [${JSON.stringify(oldServer)}]\n${approvals}# End Open Designer\n`,
  );
  legacyJson();
  for (const base of [".claude", ".agents"]) legacySkill(base);
  // Cursor has no legacy entry, so its skill cannot be proven ours and stays.
  legacySkill(".cursor", oldSkill + "customized\n");
  user("install", "claude", "codex", "cursor");
  user("doctor", "claude", "codex", "cursor");
  const migrated = JSON.parse(fs.readFileSync(join(home, ".claude.json")));
  assert(!migrated.mcpServers["open-designer"]);
  assert(migrated.mcpServers.midas);
  const codexConfig = fs.readFileSync(join(home, ".codex/config.toml"), "utf8");
  assert.doesNotMatch(codexConfig, /open-designer|Open Designer/);
  assert.match(codexConfig, /# Midas managed\n\[mcp_servers.midas\]/);
  for (const base of [".claude", ".agents"]) {
    assert(!fs.existsSync(join(home, base, "skills/open-designer/SKILL.md")));
    assert(fs.existsSync(join(home, base, "skills/midas/SKILL.md")));
  }
  assert(fs.existsSync(join(home, ".cursor/skills/open-designer/SKILL.md")));
  fs.rmSync(join(home, ".cursor/skills/open-designer"), { recursive: true });
  legacyJson();
  legacySkill(".claude");
  user("uninstall", "claude", "codex", "cursor");
  assert.deepEqual(JSON.parse(fs.readFileSync(join(home, ".claude.json"))), {
    other: true,
    mcpServers: { other: { command: "example" } },
  });
  assert(!fs.existsSync(join(home, ".claude/skills/open-designer/SKILL.md")));
  assert.doesNotMatch(
    fs.readFileSync(join(home, ".codex/config.toml"), "utf8"),
    /mcp_servers/,
  );
  console.log("PASS migration from open-designer");
  const capture = (args, extra = {}) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      env: isolated({ ...env, ...extra }),
      encoding: "utf8",
      windowsHide: true,
    });
  const at = (f) => join(home, f);
  const json = (f) => JSON.parse(fs.readFileSync(at(f)));
  const putJson = (f, value) => {
    fs.mkdirSync(dirname(at(f)), { recursive: true });
    fs.writeFileSync(at(f), JSON.stringify(value));
  };
  // serve imports the server in place when dependencies resolve: no runtime copy.
  const bare = fs.mkdtempSync(join(tmpdir(), "midas-serve-"));
  try {
    const mcp = new Client({ name: "midas-serve", version: "1" });
    await mcp.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve"],
        env: isolated({ ...env, HOME: bare, USERPROFILE: bare }),
      }),
    );
    assert.equal((await mcp.listTools()).tools.length, 9);
    await mcp.close();
    assert.deepEqual(fs.readdirSync(bare), []);
  } finally {
    fs.rmSync(bare, { recursive: true, force: true });
  }
  console.log("PASS serve in place without runtime copy");
  // Old runtimes no config names are deleted; referenced, recent, temporary and
  // linked ones stay.
  const runtimes = at(".midas/runtime");
  const month = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const fake = (base, id, old = true) => {
    const path = join(base, id);
    fs.mkdirSync(path, { recursive: true });
    fs.writeFileSync(join(path, "ready"), "");
    if (old) fs.utimesSync(join(path, "ready"), month, month);
    return path;
  };
  const unused = fake(runtimes, "a".repeat(20));
  const kept = fake(runtimes, "b".repeat(20));
  const recent = fake(runtimes, "e".repeat(20), false);
  const partial = fake(runtimes, "install-123");
  const oldUnused = fake(at(".open-designer/runtime"), "c".repeat(20));
  const outside = fake(home, "outside");
  fs.symlinkSync(outside, join(runtimes, "d".repeat(20)), "junction");
  // A corrupt registry deletes nothing for one run, then is rebuilt.
  fs.writeFileSync(at(".midas/installs.json"), "{not json");
  user("install", "cursor");
  assert(fs.existsSync(unused) && fs.existsSync(oldUnused));
  assert(Array.isArray(json(".midas/installs.json")));
  putJson(".claude.json", {
    ...json(".claude.json"),
    projects: {
      "/app": {
        mcpServers: {
          midas: { command: "node", args: [join(kept, "src/server.js")] },
        },
      },
    },
  });
  user("install", "cursor");
  const current = dirname(
    dirname(json(".cursor/mcp.json").mcpServers.midas.args[0]),
  );
  assert(fs.existsSync(current));
  assert(!fs.existsSync(unused) && !fs.existsSync(oldUnused));
  assert(fs.existsSync(kept) && fs.existsSync(partial));
  assert(fs.existsSync(recent));
  assert(fs.existsSync(join(runtimes, "d".repeat(20), "ready")));
  assert(fs.existsSync(join(outside, "ready")));
  const { projects, ...claudeJson } = json(".claude.json");
  putJson(".claude.json", claudeJson);
  // A --project install in repo A keeps its runtime while repo B installs.
  const repoA = fs.mkdtempSync(join(tmpdir(), "midas-repo-a-"));
  const repoB = fs.mkdtempSync(join(tmpdir(), "midas-repo-b-"));
  try {
    const inRepo = (repo, cmd) =>
      run(process.execPath, [cli, cmd, "claude", "--project"], repo, env);
    inRepo(repoA, "install");
    assert(json(".midas/installs.json").includes(join(repoA, ".mcp.json")));
    // Repo A stays pinned to an older version's runtime.
    const older = fake(runtimes, "f".repeat(20));
    fs.writeFileSync(
      join(repoA, ".mcp.json"),
      JSON.stringify({
        mcpServers: {
          midas: { command: "node", args: [join(older, "src", "server.js")] },
        },
      }),
    );
    const orphan = fake(runtimes, "9".repeat(20));
    inRepo(repoB, "install");
    assert(fs.existsSync(older) && !fs.existsSync(orphan));
    inRepo(repoA, "uninstall");
    assert(!json(".midas/installs.json").includes(join(repoA, ".mcp.json")));
    inRepo(repoB, "install");
    assert(!fs.existsSync(older));
  } finally {
    fs.rmSync(repoA, { recursive: true, force: true });
    fs.rmSync(repoB, { recursive: true, force: true });
  }
  console.log("PASS unused runtime cleanup");
  // npx, npm exec and node cli.js entries written by other tools count as Midas.
  putJson(".cursor/mcp.json", {
    mcpServers: {
      midas: { command: "npx", args: ["-y", "midas-ui@latest", "serve"] },
    },
  });
  putJson(".claude.json", {
    ...json(".claude.json"),
    mcpServers: {
      ...json(".claude.json").mcpServers,
      midas: {
        type: "stdio",
        command: "npx",
        args: ["-y", "midas-ui", "serve"],
        env: {},
      },
    },
  });
  putJson(".gemini/config/mcp_config.json", {
    mcpServers: { midas: { command: "node", args: [cli, "serve"] } },
  });
  fs.appendFileSync(
    at(".codex/config.toml"),
    '[mcp_servers.midas]\ncommand = "npm"\nargs = ["exec", "--yes", "midas-ui", "serve"]\n',
  );
  const all = ["claude", "codex", "cursor", "agy"];
  let r = capture(["doctor", ...all]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.match(/^ok +\w+: npx entry/gm).length, 3);
  assert.match(r.stdout, /^ok +agy: .* runs .*cli\.js$/m);
  assert.match(r.stdout, /^WARN claude: no current skill/m);
  user("install", ...all);
  assert.equal(json(".claude.json").mcpServers.midas.command, "node");
  assert.equal(
    json(".cursor/mcp.json").mcpServers.midas.args[0],
    join(current, "src", "server.js"),
  );
  assert.match(
    fs.readFileSync(at(".codex/config.toml"), "utf8"),
    /# Midas managed\n\[mcp_servers.midas\]\ncommand = "node"/,
  );
  r = capture(["doctor", ...all]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.stdout.match(/^ok +\w+: managed entry/gm).length, 4);
  // A Claude plugin plus a user entry means two servers.
  putJson(".claude/plugins/installed_plugins.json", {
    version: 2,
    plugins: { "midas@midas": [{ scope: "user" }] },
  });
  r = capture(["doctor", "claude"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^WARN claude: the midas@midas plugin and /m);
  fs.rmSync(at(".claude/plugins"), { recursive: true });
  console.log("PASS npx, npm exec and node entries, doctor forms");
  // Expected errors: one line naming the file and the fix, exit 1, no stack.
  const cursorConfig = fs.readFileSync(at(".cursor/mcp.json"));
  putJson(".cursor/mcp.json", {
    mcpServers: { midas: { command: "python", args: ["other.py"] } },
  });
  for (const args of [["install", "cursor"], ["bogus"], ["doctor", "--x"]]) {
    r = capture(args);
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim().split("\n").length, 1, r.stderr);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  }
  r = capture(["install", "cursor"]);
  assert(r.stderr.includes(at(".cursor/mcp.json")));
  assert(r.stderr.includes("then run: npx -y midas-ui install cursor"));
  r = capture(["install", "cursor"], { DEBUG: "midas" });
  assert.match(r.stderr, /\n\s+at /);
  fs.writeFileSync(at(".cursor/mcp.json"), cursorConfig);
  r = capture(["--help"]);
  for (const word of [...all, "doctor", "--project", "claude mcp add midas"])
    assert(r.stdout.includes(word), word);
  console.log("PASS friendly errors and help");
  // After uninstall doctor names agent, file and command; no empty containers remain.
  user("uninstall", ...all);
  r = capture(["doctor", "claude"]);
  assert.equal(r.status, 1);
  assert(
    r.stdout.includes(
      `FAIL claude: no midas entry in ${at(".claude.json")}. Fix: npx -y midas-ui install claude`,
    ),
    r.stdout,
  );
  for (const f of [
    ".cursor/mcp.json",
    ".gemini/config/mcp_config.json",
    ".claude/skills/midas",
    ".cursor/skills/midas",
    ".agents/skills/midas",
    ".gemini/config/skills/midas",
  ])
    assert(!fs.existsSync(at(f)), f);
  assert.deepEqual(json(".claude.json"), {
    other: true,
    mcpServers: { other: { command: "example" } },
  });
  console.log("PASS doctor after uninstall, no empty containers");
  // Isolated profile: the runtime and its cleanup must never reach the real home.
  const invoke = (cmd) =>
    run(process.execPath, [cli, cmd, "--project"], dir, env);
  invoke("install");
  const first = read(".mcp.json");
  invoke("update");
  invoke("doctor");
  assert.equal(first, read(".mcp.json"));
  assert.match(first, /preserve this/);
  const runtime = JSON.parse(read(".agents/mcp_config.json")).mcpServers[
    "midas"
  ].args[0];
  assert(fs.existsSync(runtime));
  run(process.execPath, ["tests/browser.js"], process.cwd(), {
    ...process.env,
    MIDAS_PROJECT: dir,
    MIDAS_SERVER: runtime,
  });
  run(process.execPath, [file("node_modules/vite/bin/vite.js"), "build"]);
  for (const f of fs.readdirSync(file("dist/assets")))
    assert.doesNotMatch(read("dist/assets/" + f), /data-midas-source|midas/);
  invoke("uninstall");
  invoke("uninstall");
  assert.match(read(".mcp.json"), /existing/);
  assert.doesNotMatch(read(".mcp.json"), /midas/);
  assert.equal(read(".codex/config.toml"), "# keep\n[features]\nfoo = false\n");
  console.log("PASS second project, install, update, doctor, uninstall");
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(home, { recursive: true, force: true });
}
