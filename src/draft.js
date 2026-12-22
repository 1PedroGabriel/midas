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
  ".tweakpoint-drafts",
  ".open-designer-drafts", // left behind by pre-0.4 (Open Designer) sessions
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
// Without copyTo it only hashes the project's files.
function copyProject(root, copyTo) {
  const list = gitFiles(root);
  if (!list) return scan(root, copyTo, true);
  const files = new Map(),
    made = new Set();
  for (const rel of list) {
    if (skipped(rel)) continue;
    const path = join(root, rel);
    // Deleted-but-tracked entries and symlinks are left out, as in a walk.
    if (!fs.lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    const key = relative(root, path);
    files.set(key, hash(fs.readFileSync(path)));
    if (!copyTo) continue;
    const target = join(copyTo, key);
    if (!made.has(dirname(target))) {
      fs.mkdirSync(dirname(target), { recursive: true });
      made.add(dirname(target));
    }
    fs.copyFileSync(path, target);
  }
  return files;
}

// Originals may contain links (skipped); a draft must not (refused).
function scan(root, copyTo, skipLinks = false) {
  const files = new Map();
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name;
      if (skipped(name)) continue;
      const path = join(dir, name),
        key = relative(root, path);
      if (entry.isSymbolicLink()) {
        if (!skipLinks) throw Error("Unsupported draft link: " + key);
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
  const base = join(project, ".tweakpoint-drafts");
  fs.mkdirSync(base, { recursive: true });
  if (fs.lstatSync(base).isSymbolicLink())
    throw Error("Invalid draft directory");
  // Keep drafts out of version control even if the folder predates this marker.
  if (!fs.existsSync(join(base, ".gitignore")))
    fs.writeFileSync(join(base, ".gitignore"), "*\n");
  // A stable path keeps tool caches keyed by root (Vite) warm across sessions,
  // and its saved baseline lets a closed or killed session resume its pending edits.
  const stable = join(base, "session"),
    saved = join(base, "session.baseline.json");
  let root, baseline;
  const resumed = fs.existsSync(stable) && fs.existsSync(saved);
  if (resumed) {
    root = stable;
    baseline = new Map(JSON.parse(fs.readFileSync(saved, "utf8")));
    refresh();
  } else {
    root = fs.existsSync(stable)
      ? fs.mkdtempSync(join(base, "session-"))
      : (fs.mkdirSync(stable), stable);
    baseline = copyProject(project, root);
  }
  const persist = () => {
    if (root === stable) fs.writeFileSync(saved, JSON.stringify([...baseline]));
  };
  persist();
  // Files left untouched in the draft follow the original, so a resumed preview is never stale.
  function refresh() {
    const draft = scan(root),
      current = copyProject(project);
    for (const key of new Set([...baseline.keys(), ...current.keys()])) {
      if (draft.get(key) !== baseline.get(key)) continue;
      if (current.get(key) === baseline.get(key)) continue;
      const target = join(root, key);
      if (current.has(key)) {
        fs.mkdirSync(dirname(target), { recursive: true });
        fs.copyFileSync(join(project, key), target);
        baseline.set(key, current.get(key));
      } else {
        fs.rmSync(target, { force: true });
        baseline.delete(key);
      }
    }
  }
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
    persist();
    return { applied: plan.files };
  }
  function close() {
    if (review().files.length) return { draft: root };
    fs.rmSync(root, { recursive: true, force: true });
    if (root === stable) fs.rmSync(saved, { force: true });
    // Remove the folder only when it holds nothing but our own marker.
    if (
      fs.readdirSync(base).join() === ".gitignore" &&
      fs.readFileSync(join(base, ".gitignore"), "utf8") === "*\n"
    ) {
      fs.unlinkSync(join(base, ".gitignore"));
      fs.rmdirSync(base);
    }
    return {};
  }
  return { root, resumed, review, apply, close };
}
