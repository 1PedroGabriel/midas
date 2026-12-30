import fs from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join, relative, sep } from "node:path";
import { promisify } from "node:util";
import { hash, hashFile, secretFile, smallLimit } from "./files.js";
const execFileAsync = promisify(execFile);
const realpathNative = promisify(fs.realpath.native);

const ignoredAnywhere = new Set([
  ".git",
  ".codex",
  ".agents",
  ".claude",
  ".cursor",
  ".midas-drafts",
  "node_modules",
  "vendor",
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
const ignoredRootDirs = new Set([
  "dist",
  "coverage",
  "build",
  "out",
  ".astro",
  ".angular",
]);
const skipped = (key) => {
  const parts = key.split(/[\\/]/).filter(Boolean);
  if (!parts.length) return false;
  if (ignoredRootDirs.has(parts[0])) return true;
  return parts.some((n) => ignoredAnywhere.has(n) || secretFile(n));
};
async function hashAndCopyFileAsync(srcPath, dstPath, st) {
  const mode = st ? (st.mode & 0o777) | 0o200 : undefined;
  if (!st || st.size <= smallLimit) {
    const buf = await fs.promises.readFile(srcPath);
    if (dstPath)
      await fs.promises.writeFile(
        dstPath,
        buf,
        mode !== undefined ? { mode } : undefined,
      );
    return hash(buf);
  }
  const sum = createHash("sha256"),
    buf = Buffer.allocUnsafe(smallLimit),
    srcFh = await fs.promises.open(srcPath, "r"),
    dstFh = dstPath ? await fs.promises.open(dstPath, "w", mode) : null;
  try {
    for (;;) {
      const { bytesRead } = await srcFh.read(buf, 0, buf.length, null);
      if (!bytesRead) break;
      const view = buf.subarray(0, bytesRead);
      sum.update(view);
      if (dstFh) await dstFh.write(view);
    }
  } finally {
    await srcFh.close();
    if (dstFh) await dstFh.close();
  }
  return sum.digest("hex");
}
async function runPool(items, concurrency, fn) {
  let i = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (i < items.length) await fn(items[i++]);
    },
  );
  await Promise.all(workers);
}

// What the draft lacks: secrets, which the app may need, and build folders kept in git.
export function omittedFiles(project) {
  const present = [...ignoredRootDirs].filter((d) =>
    fs.existsSync(join(project, d)),
  );
  const committed = present.length
    ? new Set(
        (gitFiles(project, present) ?? []).map((f) => f.split("/")[0] + "/"),
      )
    : new Set();
  return fs
    .readdirSync(project, { withFileTypes: true })
    .filter((e) => e.isFile() && secretFile(e.name))
    .map((e) => e.name)
    .concat([...committed]);
}

// Files git would keep: tracked plus untracked, minus .gitignore. Null outside a work tree.
function gitFiles(root, paths = []) {
  try {
    return execFileSync(
      "git",
      [
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "-z",
        "--",
        ...paths,
      ],
      { cwd: root, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 },
    )
      .toString()
      .split("\0")
      .filter(Boolean);
  } catch {
    return null;
  }
}

async function gitFilesAsync(root, paths = []) {
  try {
    const { stdout } = await execFileAsync(
      "git",
      [
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "-z",
        "--",
        ...paths,
      ],
      { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 },
    );
    return stdout.split("\0").filter(Boolean);
  } catch {
    return null;
  }
}

// Which of these files git ignores in the project.
export function gitIgnored(root, keys) {
  try {
    return new Set(
      execFileSync("git", ["check-ignore", "-z", "--stdin"], {
        cwd: root,
        input: keys.map((k) => k.replaceAll("\\", "/")).join("\0"),
        stdio: ["pipe", "pipe", "ignore"],
        maxBuffer: 1 << 28,
      })
        .toString()
        .split("\0")
        .filter(Boolean)
        .map((k) => k.replaceAll("/", sep)),
    );
  } catch {
    // Exit code 1 means none.
    return new Set();
  }
}

// Copying costs per file, so build output and caches must stay out of the draft.
// Without copyTo it only hashes the project's files.
export async function copyProjectAsync(root, copyTo) {
  const list = await gitFilesAsync(root);
  // An empty list means that a parent repository ignores this folder.
  if (!list?.length) return scanAsync(root, copyTo, true);
  const files = new Map(),
    stats = new Map(),
    made = new Set(),
    realRoot = fs.realpathSync.native(root),
    work = [];
  files.git = true;
  files.stats = stats;
  const candidates = list.filter((rel) => !skipped(rel));
  // Only call realpathNative on files with case-colliding spellings in the git index.
  const lowerCounts = new Map();
  for (const rel of candidates) {
    const low = rel.toLowerCase();
    lowerCounts.set(low, (lowerCounts.get(low) || 0) + 1);
  }
  const resolved = new Array(candidates.length);
  await runPool(
    candidates.map((rel, idx) => ({ rel, idx })),
    32,
    async ({ rel, idx }) => {
      const path = join(root, rel);
      let st;
      try {
        st = await fs.promises.lstat(path);
      } catch {
        return;
      }
      if (!st.isFile()) return;
      let key;
      if (lowerCounts.get(rel.toLowerCase()) > 1) {
        key = relative(realRoot, await realpathNative(path));
        if (key.startsWith("..")) key = relative(root, path);
      } else {
        key = rel.replaceAll("/", sep);
      }
      resolved[idx] = { path, key, st };
    },
  );
  const seen = new Set();
  for (const item of resolved) {
    if (!item || seen.has(item.key)) continue;
    seen.add(item.key);
    if (copyTo) {
      const target = join(copyTo, item.key);
      const dir = dirname(target);
      if (!made.has(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        made.add(dir);
      }
      work.push({ ...item, target });
    } else {
      work.push({ ...item, target: null });
    }
  }
  const cachedAt = Date.now();
  await runPool(work, 32, async ({ path, key, st, target }) => {
    const digest = await hashAndCopyFileAsync(path, target, st);
    files.set(key, digest);
    if (target) {
      const dstSt = await fs.promises.lstat(target).catch(() => null);
      if (dstSt?.isFile())
        stats.set(key, {
          size: dstSt.size,
          mtimeMs: dstSt.mtimeMs,
          hash: digest,
          cachedAt,
        });
    }
  });
  return files;
}

// The draft's files. A cache of unchanged sizes and times is trusted only when trustCache is set.
export function scanDraft(root, cache, trustCache) {
  const files = new Map();
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name),
        key = relative(root, path);
      if (skipped(key)) continue;
      if (entry.isSymbolicLink()) throw Error("Unsupported draft link: " + key);
      if (entry.isDirectory()) visit(path);
      if (!entry.isFile()) continue;
      const st = fs.lstatSync(path);
      const hit = trustCache ? cache.get(key) : null;
      if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) {
        files.set(key, hit.hash);
        continue;
      }
      const digest = hashFile(path, st.size);
      cache.set(key, { size: st.size, mtimeMs: st.mtimeMs, hash: digest });
      files.set(key, digest);
    }
  }
  visit(root);
  for (const key of cache.keys()) if (!files.has(key)) cache.delete(key);
  return files;
}

// Originals may contain links (skipped); a draft must not (refused).
export async function scanAsync(root, copyTo, skipLinks = false) {
  const files = new Map(),
    stats = new Map(),
    made = copyTo ? new Set() : null,
    work = [];
  files.stats = stats;
  async function collect(dir) {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const path = join(dir, entry.name),
        key = relative(root, path);
      if (skipped(key)) continue;
      if (entry.isSymbolicLink()) {
        if (!skipLinks) throw Error("Unsupported draft link: " + key);
        continue;
      }
      if (entry.isDirectory()) {
        await collect(path);
        continue;
      }
      if (!entry.isFile()) continue;
      let target = null;
      if (copyTo) {
        target = join(copyTo, key);
        const parent = dirname(target);
        if (!made.has(parent)) {
          await fs.promises.mkdir(parent, { recursive: true });
          made.add(parent);
        }
      }
      work.push({ path, key, target });
    }
  }
  await collect(root);
  const cachedAt = Date.now();
  await runPool(work, 16, async ({ path, key, target }) => {
    const st = await fs.promises.lstat(path);
    const digest = await hashAndCopyFileAsync(path, target, st);
    files.set(key, digest);
    const refSt = target
      ? await fs.promises.lstat(target).catch(() => null)
      : st;
    if (refSt?.isFile())
      stats.set(key, {
        size: refSt.size,
        mtimeMs: refSt.mtimeMs,
        hash: digest,
        cachedAt,
      });
  });
  return files;
}
