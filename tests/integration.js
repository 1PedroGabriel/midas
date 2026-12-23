import fs from "node:fs";
import { tmpdir, homedir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const dir = fs.realpathSync.native(
  fs.mkdtempSync(join(tmpdir(), "midas-vite-")),
);
const home = fs.realpathSync.native(
  fs.mkdtempSync(join(tmpdir(), "midas-user-")),
);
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
  const codexCfg = fs.readFileSync(join(home, ".codex/config.toml"), "utf8");
  assert.match(codexCfg, /mcp_servers\.midas/);
  assert.match(codexCfg, /^tool_timeout_sec = 3600$/m);
  assert.match(codexCfg, /tools\.open_design\.approval_mode = "approve"/);
  assert.match(codexCfg, /tools\.apply_design\.approval_mode = "prompt"/);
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
    assert.equal((await mcp.listTools()).tools.length, 10);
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
  const outside = fake(home, "outside");
  fs.symlinkSync(outside, join(runtimes, "d".repeat(20)), "junction");
  // A corrupt registry deletes nothing for one run, then is rebuilt.
  fs.writeFileSync(at(".midas/installs.json"), "{not json");
  user("install", "cursor");
  assert(fs.existsSync(unused));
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
  assert(!fs.existsSync(unused));
  assert(fs.existsSync(kept) && fs.existsSync(partial));
  assert(fs.existsSync(recent));
  assert(fs.existsSync(join(runtimes, "d".repeat(20), "ready")));
  assert(fs.existsSync(join(outside, "ready")));
  const { projects, ...claudeJson } = json(".claude.json");
  putJson(".claude.json", claudeJson);
  // A --project install in repo A keeps its runtime while repo B installs.
  const repoA = fs.realpathSync.native(
    fs.mkdtempSync(join(tmpdir(), "midas-repo-a-")),
  );
  const repoB = fs.realpathSync.native(
    fs.mkdtempSync(join(tmpdir(), "midas-repo-b-")),
  );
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
  // A Claude plugin plus a user entry means two servers, unless disabled.
  putJson(".claude/plugins/installed_plugins.json", {
    version: 2,
    plugins: { "midas@midas": [{ scope: "user" }] },
  });
  r = capture(["doctor", "claude"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^WARN claude: the midas@midas plugin and /m);
  putJson(".claude/settings.json", {
    enabledPlugins: { "midas@midas": false },
  });
  r = capture(["doctor", "claude"]);
  assert.equal(r.status, 0);
  assert.doesNotMatch(r.stdout, /^WARN claude: the midas@midas plugin/m);
  fs.rmSync(at(".claude/plugins"), { recursive: true });
  fs.rmSync(at(".claude/settings.json"));
  console.log("PASS npx, npm exec and node entries, doctor forms");
  // Expected errors: one line naming the file and the fix, exit 1, no stack.
  const cursorConfig = fs.readFileSync(at(".cursor/mcp.json"));
  putJson(".cursor/mcp.json", {
    mcpServers: { midas: { command: "python", args: ["other.py"] } },
  });
  for (const args of [
    ["install", "cursor"],
    ["bogus"],
    ["doctor", "--x"],
    ["serve", "--project"],
  ]) {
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
  // doctor reports FAIL cleanly (no crash) for foreign, corrupt, missing target, modified skill and symlinks.
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL cursor:/m);
  fs.writeFileSync(at(".cursor/mcp.json"), "{bad json");
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL cursor:/m);
  putJson(".cursor/mcp.json", {
    mcpServers: {
      midas: {
        command: "node",
        args: [join(home, "missing", "cli.js"), "serve"],
      },
    },
  });
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL cursor:/m);
  putJson(".cursor/mcp.json", {
    mcpServers: {
      midas: {
        command: "node",
        args: [
          join(home, ".midas", "runtime", "0".repeat(20), "src", "server.js"),
        ],
      },
    },
  });
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL cursor:/m);
  fs.writeFileSync(at(".cursor/mcp.json"), cursorConfig);
  const cursorSkill = at(".cursor/skills/midas/SKILL.md");
  const origSkill = fs.readFileSync(cursorSkill, "utf8");
  fs.writeFileSync(cursorSkill, "# custom modified skill\n");
  assert.equal(capture(["install", "cursor"]).status, 1);
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL cursor:/m);
  fs.writeFileSync(cursorSkill, origSkill);
  // cmd /c wrapper around node runtime passes doctor without false missing-file FAIL.
  putJson(".cursor/mcp.json", {
    mcpServers: {
      midas: {
        command: "cmd",
        args: ["/c", "node", join(current, "src", "server.js")],
      },
    },
  });
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  fs.writeFileSync(at(".cursor/mcp.json"), cursorConfig);
  // Symlinked skill folder is refused on install and reported FAIL by doctor.
  const outsideSkill = fs.mkdtempSync(join(tmpdir(), "midas-skill-link-"));
  try {
    fs.rmSync(at(".cursor/skills/midas"), { recursive: true, force: true });
    fs.symlinkSync(outsideSkill, at(".cursor/skills/midas"), "junction");
    assert.equal(capture(["install", "cursor"]).status, 1);
    r = capture(["doctor", "cursor"]);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /^FAIL cursor:/m);
  } finally {
    fs.rmSync(at(".cursor/skills/midas"), { recursive: true, force: true });
    fs.rmSync(outsideSkill, { recursive: true, force: true });
  }
  user("install", "cursor");
  // An update keeps the comments after the block, a longer timeout and the user's own keys.
  const codexFile = at(".codex/config.toml");
  const codexNow = fs.readFileSync(codexFile, "utf8");
  fs.writeFileSync(
    codexFile,
    codexNow
      .replace("tool_timeout_sec = 3600", "tool_timeout_sec = 7200")
      .replace("# End Midas\n", "startup_timeout_sec = 30\n# End Midas\n") +
      '# my profiles\n[profiles.work]\nmodel = "y"\n',
  );
  assert.equal(capture(["doctor", "codex"]).status, 0);
  fs.writeFileSync(
    codexFile,
    fs
      .readFileSync(codexFile, "utf8")
      .replace(/runtime([\\/]+)\w{20}/, "runtime$1" + "0".repeat(20)),
  );
  user("update", "codex");
  const codexKept = fs.readFileSync(codexFile, "utf8");
  assert.match(codexKept, /^tool_timeout_sec = 7200$/m);
  assert.match(codexKept, /^startup_timeout_sec = 30$/m);
  assert.match(codexKept, /# my profiles\n\[profiles\.work\]/);
  assert.equal(capture(["doctor", "codex"]).status, 0);
  fs.writeFileSync(codexFile, codexNow);
  // Inline TOML [mcp_servers]\nmidas = {...} and single-quoted [mcp_servers.'midas'] with # End Midas are stripped cleanly.
  const codexBefore = fs.readFileSync(at(".codex/config.toml"), "utf8");
  fs.writeFileSync(
    at(".codex/config.toml"),
    '[mcp_servers]\nmidas = { command = "npx", args = ["-y", "midas-ui", "serve"] }\n',
  );
  user("install", "codex");
  const codexAfter = fs.readFileSync(at(".codex/config.toml"), "utf8");
  assert.match(codexAfter, /# Midas managed\r?\n\[mcp_servers\.midas\]/);
  assert.doesNotMatch(codexAfter, /^midas = \{/m);
  fs.writeFileSync(
    at(".codex/config.toml"),
    '# Midas managed\n[mcp_servers.\'midas\']\ncommand = "npx"\nargs = ["-y", "midas-ui", "serve"]\n# End Midas\n[features]\nkeep = true\n',
  );
  user("uninstall", "codex");
  const codexStripped = fs.readFileSync(at(".codex/config.toml"), "utf8");
  assert.doesNotMatch(codexStripped, /midas|End Midas|Midas managed/i);
  assert.match(codexStripped, /\[features\]\r?\nkeep = true/);
  fs.writeFileSync(at(".codex/config.toml"), codexBefore);
  // JSON MCP entry with arbitrary `tools` property is rejected as foreign.
  putJson(".cursor/mcp.json", {
    mcpServers: {
      midas: {
        command: "npx",
        args: ["-y", "midas-ui", "serve"],
        tools: { open_design: { approval_mode: "approve" } },
      },
    },
  });
  r = capture(["doctor", "cursor"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^FAIL cursor:/m);
  fs.writeFileSync(at(".cursor/mcp.json"), cursorConfig);
  for (const helpArgs of [["--help"], ["install", "--help"]]) {
    r = capture(helpArgs);
    assert.equal(r.status, 0);
    for (const word of [
      ...all,
      "doctor",
      "--project",
      "claude mcp add midas --scope user",
    ])
      assert(r.stdout.includes(word), word);
  }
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
