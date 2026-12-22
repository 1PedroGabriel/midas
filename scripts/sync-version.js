// `npm version` runs this to copy package.json's version into every plugin manifest
// and into server.json (MCP Registry: server and npm package versions).
// With --check it only fails when a manifest is out of sync.
import fs from "node:fs";
const manifests = [
  "plugin.json",
  ".claude-plugin/plugin.json",
  ".claude-plugin/marketplace.json",
  ".cursor-plugin/plugin.json",
  "server.json",
];
const { version } = JSON.parse(fs.readFileSync("package.json", "utf8"));
const check = process.argv.includes("--check");
for (const file of manifests) {
  const text = fs.readFileSync(file, "utf8");
  const next = text.replace(/("version":\s*")[^"]+"/g, "$1" + version + '"');
  if (next === text) continue;
  if (check) throw Error(file + " is not at version " + version);
  fs.writeFileSync(file, next);
}
console.log("Manifests at " + version);
