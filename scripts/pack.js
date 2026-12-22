import fs from "node:fs";
import { zipSync, unzipSync } from "fflate";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const pkg = JSON.parse(fs.readFileSync("package.json"));
const expand = (f) =>
  fs.statSync(f).isDirectory()
    ? fs
        .readdirSync(f, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => join(e.parentPath, e.name).replaceAll("\\", "/"))
    : [f];
const paths = [
  ...pkg.files.flatMap(expand),
  "package.json",
  "package-lock.json",
  "plugin.json",
  "mcp.json",
  "mcp_config.json",
  ".agents/plugins/marketplace.json",
  ".claude-plugin/icon.png",
  ".claude-plugin/plugin.json",
  ".claude-plugin/marketplace.json",
  ".cursor-plugin/plugin.json",
  "server.json",
  "README.md",
  "README.pt-BR.md",
  "ARCHITECTURE.md",
  "SECURITY.md",
  "CHANGELOG.md",
  "CONTRIBUTING.md",
  "INSTALL.md",
];
const entries = {};
for (const file of paths) {
  assert(!/^tests\//.test(file));
  const bytes = fs.readFileSync(file);
  assert.doesNotMatch(
    bytes.toString(),
    /[A-Z]:[\\/]+Users[\\/]|\/Users\/[^/]+\//i,
  );
  entries[file] = bytes;
}
fs.mkdirSync("release", { recursive: true });
const filename = "release/" + pkg.name + "-" + pkg.version + ".zip";
fs.writeFileSync(filename, zipSync(entries, { level: 9 }));
assert.deepEqual(
  Object.keys(unzipSync(fs.readFileSync(filename))),
  Object.keys(entries),
);
console.log(filename);
const stage = fs.mkdtempSync(join(tmpdir(), "midas-package-"));
try {
  for (const file of pkg.files)
    fs.cpSync(file, join(stage, file), { recursive: true });
  for (const file of ["README.md", "README.pt-BR.md"])
    fs.copyFileSync(file, join(stage, file));
  fs.copyFileSync("package-lock.json", join(stage, "runtime-lock.json"));
  const { scripts, workspaces, devDependencies, ...manifest } = pkg;
  manifest.files = [...pkg.files, "runtime-lock.json"];
  fs.writeFileSync(
    join(stage, "package.json"),
    JSON.stringify(manifest, null, 2),
  );
  const run = spawnSync(
    process.platform === "win32" ? "npm.cmd" : "npm",
    ["pack", "--ignore-scripts"],
    { cwd: stage, shell: process.platform === "win32", stdio: "inherit" },
  );
  assert.equal(run.status, 0);
  fs.copyFileSync(
    join(stage, pkg.name + "-" + pkg.version + ".tgz"),
    resolve("release/" + pkg.name + ".tgz"),
  );
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
