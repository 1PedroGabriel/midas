import fs from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { parse } from "jsonc-parser";
import { parse as toml } from "smol-toml";
import { read } from "./mcp-entry.js";

// Deletes versioned runtimes that no known config names, except the one running and
// any built in the last 7 days (an agent may still run it until restarted). Known
// configs: ~/.midas/installs.json, which lists every file install wrote, plus the
// user and current-folder ones. Only plain directories inside the two runtime bases.
export function cleanRuntimes({ configs, visible, remove, packageRoot }) {
  const registryFile = join(homedir(), ".midas", "installs.json");
  let raw, registry;
  try {
    raw = read(registryFile);
    // The first run after upgrading seeds the registry with the visible configs.
    registry = raw ? JSON.parse(raw) : visible;
    if (!registry.every((f) => typeof f === "string" && isAbsolute(f))) throw 0;
  } catch {
    console.warn(`Rebuilding unreadable ${registryFile}; old runtimes kept.`);
    registry = null;
  }
  const listed = new Set(registry || []);
  for (const file of configs) listed[remove ? "delete" : "add"](file);
  const refs = [],
    kept = [];
  let blocked = !registry;
  for (const file of new Set([...listed, ...visible])) {
    let text;
    try {
      text = read(file);
      const errors = [];
      if (file.endsWith(".toml")) toml(text);
      else if (text) parse(text, errors, { allowTrailingComma: true });
      if (errors.length) throw 0;
    } catch {
      if (!listed.has(file)) continue;
      console.warn(`Cannot read ${file}; old runtimes kept.`);
      blocked = true;
      kept.push(file);
      continue;
    }
    refs.push(text);
    if (
      listed.has(file) &&
      /[\\/]\.midas[\\/]+runtime[\\/]+[0-9a-f]{20}/.test(text)
    )
      kept.push(file);
  }
  const next = JSON.stringify(kept, null, 2) + "\n";
  const tmp = registryFile + "." + process.pid + ".tmp";
  try {
    if (next !== raw) {
      fs.mkdirSync(dirname(registryFile), { recursive: true });
      fs.writeFileSync(tmp, next, { flag: "wx" });
      fs.renameSync(tmp, registryFile);
    }
  } catch (e) {
    console.warn(
      `Cannot write ${registryFile} (${e.message}); old runtimes kept.`,
    );
    return 0;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  if (blocked) return 0;
  const recent = Date.now() - 7 * 24 * 3600 * 1000;
  let removed = 0;
  const base = join(homedir(), ".midas", "runtime");
  if (!fs.lstatSync(base, { throwIfNoEntry: false })?.isDirectory()) return 0;
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (
      !entry.isDirectory() ||
      !/^[0-9a-f]{20}$/.test(entry.name) ||
      entry.name === basename(packageRoot) ||
      refs.some((text) => text.includes(entry.name))
    )
      continue;
    const dir = join(base, entry.name);
    const built =
      fs.statSync(join(dir, "ready"), { throwIfNoEntry: false }) ||
      fs.lstatSync(dir);
    if (built.mtimeMs > recent) continue;
    try {
      fs.rmSync(dir, { recursive: true });
      removed++;
    } catch (e) {
      console.warn(`Could not remove unused runtime: ${e.message}`);
    }
  }
  return removed;
}
