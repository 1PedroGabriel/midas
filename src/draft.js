import fs from "node:fs";
import { join, dirname, relative } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const ignored = new Set([
  ".git",
  ".codex",
  ".agents",
  ".claude",
  ".cursor",
  ".open-designer-drafts",
  "node_modules",
  "dist",
  "coverage",
  ".vite",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".turbo",
  ".parcel-cache",
  ".cache",
  ".venv",
  "venv",
  "__pycache__",
]);
const skipped = (key) =>
  key
    .split(/[\\/]/)
    .some((n) => ignored.has(n) || n.startsWith(".env") || n === ".npmrc");
const hash = (data) => createHash("sha256").update(data).digest("hex");

// Files git would keep: tracked plus untracked, minus .gitignore. Null outside a work tree.
function gitFiles(root) {
  try {
    return execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
      { cwd: root, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 },
    )
      .toString()
      .split("\0")
      .filter(Boolean);
  } catch {
    return null;
  }
}

// Copying costs per file, so build output and caches must stay out of the draft.
function copyProject(root, copyTo) {
  const list = gitFiles(root);
  if (!list) return scan(root, copyTo);
  const files = new Map(),
    made = new Set();
  for (const rel of list) {
    if (skipped(rel)) continue;
    const path = join(root, rel);
    // Deleted-but-tracked entries and symlinks are left out, as in a walk.
    if (!fs.lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    const key = relative(root, path),
      target = join(copyTo, key);
    files.set(key, hash(fs.readFileSync(path)));
    if (!made.has(dirname(target))) {
      fs.mkdirSync(dirname(target), { recursive: true });
      made.add(dirname(target));
    }
    fs.copyFileSync(path, target);
  }
  return files;
}

function scan(root, copyTo) {
  const files = new Map();
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      if (skipped(name)) continue;
      const path = join(dir, name),
        key = relative(root, path);
      if (entry.isSymbolicLink()) {
        if (!copyTo) throw Error("Unsupported draft link: " + key);
        continue;
      }
      if (entry.isDirectory()) visit(path);
      if (!entry.isFile()) continue;
      files.set(key, hash(fs.readFileSync(path)));
      if (copyTo) {
        const target = join(copyTo, key);
        fs.mkdirSync(dirname(target), { recursive: true });
        fs.copyFileSync(path, target);
      }
    }
  }
  visit(root);
  return files;
}

export function createDraft(project) {
  const base = join(project, ".open-designer-drafts");
  const created = fs.mkdirSync(base, { recursive: true });
  if (fs.lstatSync(base).isSymbolicLink())
    throw Error("Invalid draft directory");
  if (created)
    fs.writeFileSync(join(base, ".gitignore"), "*\n", { flag: "wx" });
  // A stable path keeps tool caches keyed by root (Vite) warm across sessions.
  const stable = join(base, "session");
  const root = fs.existsSync(stable)
    ? fs.mkdtempSync(join(base, "session-"))
    : (fs.mkdirSync(stable), stable);
  const baseline = copyProject(project, root);
  function review() {
    for (const dir of [base, root])
      if (fs.lstatSync(dir).isSymbolicLink())
        throw Error("Invalid draft directory");
    const now = scan(root);
    const changes = [...new Set([...baseline.keys(), ...now.keys()])]
      .sort()
      .filter((key) => baseline.get(key) !== now.get(key))
      .map((key) => [key, baseline.get(key), now.get(key)]);
    return {
      files: changes.map(([key]) => key),
      revision: hash(JSON.stringify(changes)),
      changes,
    };
  }
  function apply(revision) {
    const plan = review();
    if (revision !== plan.revision) throw Error("Draft changed. Review again.");
    const writes = plan.changes.map(([key, before, after]) => {
      if (!after) throw Error("File deletion unsupported: " + key);
      const target = join(project, key);
      for (let p = target; p !== project; p = dirname(p)) {
        if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
          throw Error("Unsafe link: " + key);
      }
      const old = fs.existsSync(target) ? fs.readFileSync(target) : undefined;
      if ((old && hash(old)) !== before)
        throw Error("Project conflict: " + key);
      const data = fs.readFileSync(join(root, key));
      if (hash(data) !== after) throw Error("Draft changed: " + key);
      return { key, target, old, data, after };
    });
    const touched = [];
    try {
      for (const w of writes) {
        fs.mkdirSync(dirname(w.target), { recursive: true });
        const fd = fs.openSync(w.target, w.old ? "r+" : "wx");
        try {
          touched.push(w);
          fs.ftruncateSync(fd);
          fs.writeFileSync(fd, w.data);
        } finally {
          fs.closeSync(fd);
        }
      }
    } catch (error) {
      for (const w of touched.reverse()) {
        if (w.old) fs.writeFileSync(w.target, w.old);
        else fs.unlinkSync(w.target);
      }
      throw error;
    }
    for (const w of writes) baseline.set(w.key, w.after);
    return { applied: plan.files };
  }
  function close() {
    if (review().files.length) return { draft: root };
    fs.rmSync(root, { recursive: true, force: true });
    if (
      created &&
      fs.readdirSync(base).length === 1 &&
      fs.readFileSync(join(base, ".gitignore"), "utf8") === "*\n"
    ) {
      fs.unlinkSync(join(base, ".gitignore"));
      fs.rmdirSync(base);
    }
    return {};
  }
  return { root, review, apply, close };
}
