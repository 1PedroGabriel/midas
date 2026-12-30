import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { hasDevScript, probeLocalWebServer } from "./runner.js";

// Managed draft when a dev/start script or explicit command exists; static for plain HTML folders.
function detectMode(root, command) {
  if (command) return { mode: "managed" };
  let pkg = {};
  try {
    pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  } catch {}
  const script = hasDevScript(pkg);
  if (script) return { mode: "managed", script };
  if (
    existsSync(resolve(root, "index.html")) ||
    existsSync(resolve(root, "index.htm"))
  )
    return { mode: "static" };
}
// Auto-picks a single frontend subfolder in common monorepo layouts.
const webSubfolderCandidates = [
  "web",
  "frontend",
  "client",
  "app",
  "apps/web",
  "packages/web",
  "apps/frontend",
  "packages/frontend",
  "ui",
  "site",
  "portal",
  "dashboard",
];
function listWebSubfolders(root) {
  const hits = [];
  for (const rel of webSubfolderCandidates) {
    const sub = resolve(root, rel);
    if (!statSync(sub, { throwIfNoEntry: false })?.isDirectory()) continue;
    const found = detectMode(sub, undefined);
    if (found) hits.push({ rel, root: sub, ...found });
  }
  return hits;
}
function detectWebSubfolder(root) {
  const hits = listWebSubfolders(root);
  return hits.length === 1 ? hits[0] : null;
}
const manifestFiles = [
  "docker-compose.yml",
  "docker-compose.yaml",
  "compose.yml",
  "compose.yaml",
  "package.json",
  "composer.json",
  "Gemfile",
  "pyproject.toml",
  "manage.py",
  "go.mod",
  "Cargo.toml",
  "Makefile",
];
function missingEnvHint(dir) {
  if (existsSync(resolve(dir, ".env"))) return null;
  for (const ex of [".env.example", ".env.sample"]) {
    if (existsSync(resolve(dir, ex))) return ex + " (no .env)";
  }
  return null;
}
function inspectProjectHints(root, subs) {
  const hints = [];
  for (const f of manifestFiles) {
    if (existsSync(resolve(root, f))) hints.push(f);
  }
  if (
    hints.includes("package.json") &&
    !existsSync(resolve(root, "node_modules"))
  )
    hints.push("missing node_modules");
  const rootEnv = missingEnvHint(root);
  if (rootEnv) hints.push(rootEnv);
  for (const sub of subs) {
    const parts = [sub.mode + (sub.script ? ":" + sub.script : "")];
    if (
      existsSync(resolve(sub.root, "package.json")) &&
      !existsSync(resolve(sub.root, "node_modules"))
    )
      parts.push("missing node_modules");
    const subEnv = missingEnvHint(sub.root);
    if (subEnv) parts.push(subEnv);
    hints.push(sub.rel + " (" + parts.join(", ") + ")");
  }
  return hints;
}
// How to show a project: attach to a running server, run its dev script, or serve its files.
export async function detectTarget(root, { command, upstream }) {
  if (upstream) return { mode: "proxy", root, upstream };
  const own = detectMode(root, command);
  if (own) return { ...own, root };
  const subs = listWebSubfolders(root);
  if (subs.length === 1)
    return { mode: subs[0].mode, script: subs[0].script, root: subs[0].root };
  const hasManifest =
    subs.length > 0 || manifestFiles.some((f) => existsSync(resolve(root, f)));
  const live = hasManifest ? await probeLocalWebServer() : null;
  if (live) return { mode: "proxy", root, upstream: live, probed: true };
  const hints = inspectProjectHints(root, subs);
  throw Error(
    "Midas cannot serve " +
      root +
      " directly (no dev/start script or index.html found)." +
      (hints.length ? " Startup blueprint: " + hints.join(", ") + "." : "") +
      " Launch parallel lightweight-model micro-subagents (flash_lite/flash/haiku) in ONE turn: one for containers/Docker/backend and one for .env/deps/frontend dev server, then call open_design with the local url once it answers.",
  );
}
