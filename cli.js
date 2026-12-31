#!/usr/bin/env node
import fs from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const [command = "install", ...options] = process.argv.slice(2);
const help = `Usage: npx -y midas-ui [command] [agents...] [--project]

Commands:
  install    Configure Midas for agents (default)
  update     Refresh the runtime, MCP entry and skill
  doctor     Check the configuration without changing it
  uninstall  Remove the MCP entry and skill
  telemetry  View or toggle opt-in anonymous telemetry (status|on|off)
  serve      Run the MCP server on stdio (what agents launch)

Agents: claude, codex, cursor, agy. Default: every detected agent.

Flags:
  --project  Use workspace configuration in the current directory
  -h, --help Show this help

Without the installer, point your agent at npx (no skill is installed):
  claude mcp add midas --scope user -- npx -y midas-ui serve
  codex mcp add midas -- npx -y midas-ui serve
  { "mcpServers": { "midas": { "command": "npx", "args": ["-y", "midas-ui", "serve"] } } }

Set DEBUG=midas to print stack traces.`;
try {
  if (
    command === "--help" ||
    command === "-h" ||
    options.includes("--help") ||
    options.includes("-h")
  ) {
    console.log(help);
    process.exit(0);
  }
  if (
    ![
      "install",
      "update",
      "uninstall",
      "doctor",
      "serve",
      "telemetry",
    ].includes(command)
  )
    throw Error(`Unknown command "${command}". Run: npx -y midas-ui --help`);
  const bad =
    command === "serve"
      ? options[0]
      : command === "telemetry"
        ? options.length > 1 ||
          (options[0] && !["status", "on", "off"].includes(options[0]))
          ? options[options.length > 1 ? 1 : 0]
          : undefined
        : options.find(
            (o) =>
              !["--project", "codex", "claude", "cursor", "agy"].includes(o),
          );
  if (bad) throw Error(`Unknown option "${bad}". Run: npx -y midas-ui --help`);
  if (command === "telemetry") {
    const { setTelemetryEnabled, telemetryStatus } =
      await import("./src/telemetry.js");
    const sub = options[0] || "status";
    if (sub === "on") {
      setTelemetryEnabled(true);
      console.log(
        "Anonymous telemetry enabled (sends only session_started, request_sent, and version).",
      );
    } else if (sub === "off") {
      setTelemetryEnabled(false);
      console.log("Anonymous telemetry disabled.");
    } else {
      const s = telemetryStatus();
      const label = s.state === "prompt" ? "not set (off by default)" : s.state;
      console.log(
        `Telemetry: ${label} (source: ${s.source}${s.endpointConfigured ? "" : ", no endpoint configured"}).`,
      );
      console.log(
        "Override anytime with DO_NOT_TRACK=1, MIDAS_TELEMETRY=0, or `midas-ui telemetry on|off`.",
      );
    }
    process.exit(0);
  }
  const src = import.meta.dirname;
  const pkg = JSON.parse(fs.readFileSync(join(src, "package.json"), "utf8"));
  const resolves = Object.keys(pkg.dependencies).every((dep) => {
    try {
      return import.meta.resolve(dep);
    } catch {}
  });
  // npx, global installs, checkouts with node_modules and managed runtimes already
  // have the dependencies. Only a bare copy (a git plugin clone) needs the runtime,
  // and doctor/uninstall never need to materialize a fresh npm ci runtime.
  if (command === "serve" && resolves) {
    await import("./src/server.js");
  } else if ((command === "doctor" || command === "uninstall") && resolves) {
    if (command === "doctor") {
      try {
        const dest = runtimePlan(src).dest;
        process.env.MIDAS_RUNTIME_ROOT = fs.existsSync(dest)
          ? fs.realpathSync(dest)
          : dest;
      } catch {
        process.env.MIDAS_RUNTIME_ROOT = src;
      }
    } else {
      process.env.MIDAS_RUNTIME_ROOT = "";
    }
    await import("./src/setup.js");
  } else {
    await import(
      pathToFileURL(
        join(
          runtime(src),
          "src",
          command === "serve" ? "server.js" : "setup.js",
        ),
      )
    );
  }
} catch (e) {
  if (/\bmidas\b/.test(process.env.DEBUG || "")) console.error(e);
  else console.error("midas-ui: " + e.message);
  process.exit(1);
}
function runtimePlan(src) {
  // npm strips package-lock.json from tarballs. Release builds store it under a different name.
  const lock = ["runtime-lock.json", "package-lock.json"].find((f) =>
    fs.existsSync(join(src, f)),
  );
  if (!lock)
    throw Error(
      `Missing runtime-lock.json (or package-lock.json) in ${src}. Reinstall midas-ui, then run: npx -y midas-ui ${command}`,
    );
  const files = [
    "package.json",
    lock,
    // Runtime modules only: the inspector ships prebuilt in src/overlay.js.
    ...fs
      .readdirSync(join(src, "src"))
      .filter((f) => f.endsWith(".js"))
      .sort()
      .map((f) => "src/" + f),
    "skills/midas/SKILL.md",
  ];
  const hash = createHash("sha256");
  for (const file of files) hash.update(fs.readFileSync(join(src, file)));
  const base = join(homedir(), ".midas", "runtime");
  const dest = join(base, hash.digest("hex").slice(0, 20));
  return { lock, files, base, dest };
}
// Agent configs need a path that survives npx cache pruning: a versioned copy.
function runtime(src) {
  const { lock, files, base, dest } = runtimePlan(src);
  if (fs.existsSync(join(dest, "ready"))) return dest;
  fs.mkdirSync(base, { recursive: true });
  const tmp = fs.mkdtempSync(join(base, "install-"));
  try {
    for (const file of files) fs.cpSync(join(src, file), join(tmp, file));
    if (lock !== "package-lock.json")
      fs.renameSync(join(tmp, lock), join(tmp, "package-lock.json"));
    const npmArgs = [
      "ci",
      "--workspaces=false",
      "--omit=dev",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
    ];
    const npmCli = [
      process.env.npm_execpath,
      join(
        dirname(process.execPath),
        "node_modules",
        "npm",
        "bin",
        "npm-cli.js",
      ),
    ].find((p) => p && /[\\/]npm-cli\.js$/i.test(p) && fs.existsSync(p));
    const result = npmCli
      ? spawnSync(process.execPath, [npmCli, ...npmArgs], {
          cwd: tmp,
          stdio: ["ignore", 2, 2],
          windowsHide: true,
        })
      : process.platform === "win32"
        ? spawnSync(
            "npm.cmd ci --workspaces=false --omit=dev --ignore-scripts --no-audit --no-fund",
            {
              cwd: tmp,
              stdio: ["ignore", 2, 2],
              shell: true,
              windowsHide: true,
            },
          )
        : spawnSync("npm", npmArgs, {
            cwd: tmp,
            stdio: ["ignore", 2, 2],
            windowsHide: true,
          });
    if (result.status !== 0)
      throw Error(
        `npm ci failed while preparing ${dest}. Check access to the npm registry, then run: npx -y midas-ui ${command}`,
      );
    fs.writeFileSync(join(tmp, "ready"), "");
    try {
      fs.renameSync(tmp, dest);
    } catch (e) {
      if (!fs.existsSync(join(dest, "ready"))) throw e;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return dest;
}
