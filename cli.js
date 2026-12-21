#!/usr/bin/env node
import fs from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
const [command = "install", ...options] = process.argv.slice(2);
if (command === "--help" || command === "-h") {
  console.log(
    "open-designer [install|update|doctor|uninstall] [codex claude cursor agy] [--project]\nDefault: install for detected agents in the current user profile.",
  );
  process.exit(0);
}
if (!["install", "update", "uninstall", "doctor", "serve"].includes(command))
  throw Error("Use install, update, uninstall, doctor or serve");
if (
  options.some(
    (o) => !["--project", "codex", "claude", "cursor", "agy"].includes(o),
  )
)
  throw Error("Unknown option. Run open-designer --help.");
const src = import.meta.dirname;
// npm strips package-lock.json from tarballs. Release builds store it under a different name.
const lock = fs.existsSync(join(src, "runtime-lock.json"))
  ? "runtime-lock.json"
  : "package-lock.json";
const files = [
  "package.json",
  lock,
  // Runtime modules only: the inspector ships prebuilt in src/overlay.js.
  ...[
    "server",
    "host",
    "vite",
    "instrument",
    "queue",
    "draft",
    "setup",
    "overlay",
  ].map((m) => "src/" + m + ".js"),
  "skills/open-designer/SKILL.md",
];
const hash = createHash("sha256");
for (const file of files) hash.update(fs.readFileSync(join(src, file)));
const base = join(homedir(), ".open-designer", "runtime");
const dest = join(base, hash.digest("hex").slice(0, 20));
if (!fs.existsSync(join(dest, "ready"))) {
  fs.mkdirSync(base, { recursive: true });
  const tmp = fs.mkdtempSync(join(base, "install-"));
  try {
    for (const file of files) fs.cpSync(join(src, file), join(tmp, file));
    if (lock !== "package-lock.json")
      fs.renameSync(join(tmp, lock), join(tmp, "package-lock.json"));
    const result = spawnSync(
      process.platform === "win32" ? "npm.cmd" : "npm",
      [
        "ci",
        "--workspaces=false",
        "--omit=dev",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
      ],
      {
        cwd: tmp,
        stdio: ["ignore", 2, 2],
        shell: process.platform === "win32",
        windowsHide: true,
      },
    );
    if (result.status !== 0) throw Error("Dependency installation failed");
    fs.writeFileSync(join(tmp, "ready"), "");
    try {
      fs.renameSync(tmp, dest);
    } catch (e) {
      if (!fs.existsSync(join(dest, "ready"))) throw e;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
await import(
  pathToFileURL(
    join(dest, command === "serve" ? "src/server.js" : "src/setup.js"),
  )
);
