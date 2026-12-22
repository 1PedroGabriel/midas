import fs from "node:fs";
import { join, dirname, relative, resolve, sep } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";

const ignoredAnywhere = new Set([
  ".git",
  ".codex",
  ".agents",
  ".claude",
  ".cursor",
  ".midas-drafts",
  "node_modules",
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
const secretFile = (name) =>
  name.startsWith(".env") ||
  name === ".npmrc" ||
  name === ".netrc" ||
  name === "credentials.json" ||
  name.startsWith("id_rsa") ||
  /\.(pem|key)$/i.test(name);
const skipped = (key) => {
  const parts = key.split(/[\\/]/).filter(Boolean);
  if (!parts.length) return false;
  if (ignoredRootDirs.has(parts[0])) return true;
  return parts.some((n) => ignoredAnywhere.has(n) || secretFile(n));
};
const hash = (data) => createHash("sha256").update(data).digest("hex");

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

function acquireLock(base) {
  const lockPath = join(base, "session.lock");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, "wx");
      try {
        fs.writeFileSync(
          fd,
          JSON.stringify({ pid: process.pid, time: Date.now() }),
        );
      } finally {
        fs.closeSync(fd);
      }
      return lockPath;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      let pid;
      try {
        pid = JSON.parse(fs.readFileSync(lockPath, "utf8"))?.pid;
      } catch {}
      if (pidAlive(pid))
        throw Error(
          "Draft session is locked by running process " +
            pid +
            ". Close the other Midas session first.",
        );
      if (attempt === 1)
        throw Error("Draft session is locked by another process.");
      fs.rmSync(lockPath, { force: true });
    }
  }
}

function writeTemp(target, data, mode) {
  const tmp = join(
    dirname(target),
    ".midas-tmp-" + process.pid + "-" + randomBytes(6).toString("hex"),
  );
  const fd = fs.openSync(tmp, "wx", mode);
  try {
    fs.writeFileSync(fd, data);
  } catch (e) {
    try {
      fs.closeSync(fd);
    } catch {}
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw e;
  }
  fs.closeSync(fd);
  return tmp;
}

function writeAtomic(target, data, mode) {
  const tmp = writeTemp(target, data, mode);
  try {
    fs.renameSync(tmp, target);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw e;
  }
}

function readBaseline(file) {
  const entries = JSON.parse(fs.readFileSync(file, "utf8"));
  if (
    !Array.isArray(entries) ||
    !entries.every(
      (e) =>
        Array.isArray(e) &&
        e.length === 2 &&
        typeof e[0] === "string" &&
        typeof e[1] === "string",
    )
  )
    throw Error("Invalid baseline");
  return new Map(entries);
}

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
function scan(root, copyTo, skipLinks = false, cache = null) {
  const files = new Map();
  function visit(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const name = entry.name,
        path = join(dir, name),
        key = relative(root, path);
      if (skipped(key)) continue;
      if (entry.isSymbolicLink()) {
        if (!skipLinks) throw Error("Unsupported draft link: " + key);
        continue;
      }
      if (entry.isDirectory()) visit(path);
      if (!entry.isFile()) continue;
      let digest;
      if (cache && !copyTo) {
        const st = fs.lstatSync(path);
        const hit = cache.get(key);
        if (hit && hit.size === st.size && hit.mtimeMs === st.mtimeMs) {
          digest = hit.hash;
        } else {
          digest = hash(fs.readFileSync(path));
          cache.set(key, { size: st.size, mtimeMs: st.mtimeMs, hash: digest });
        }
      } else {
        digest = hash(fs.readFileSync(path));
      }
      files.set(key, digest);
      if (copyTo) {
        const target = join(copyTo, key);
        fs.mkdirSync(dirname(target), { recursive: true });
        fs.copyFileSync(path, target);
      }
    }
  }
  visit(root);
  if (cache && !copyTo) {
    for (const key of cache.keys()) if (!files.has(key)) cache.delete(key);
  }
  return files;
}

export function createDraft(project) {
  const base = join(project, ".midas-drafts");
  fs.mkdirSync(base, { recursive: true });
  if (fs.lstatSync(base).isSymbolicLink())
    throw Error("Invalid draft directory");
  // Keep drafts out of version control even if the folder predates this marker.
  if (!fs.existsSync(join(base, ".gitignore")))
    fs.writeFileSync(join(base, ".gitignore"), "*\n");
  const lockPath = acquireLock(base);
  let locked = true;
  const unlock = () => {
    if (!locked) return;
    locked = false;
    try {
      fs.unlinkSync(lockPath);
    } catch {}
  };
  let root, saved, baseline, resumed;
  try {
    // A stable path keeps drafts clean across sessions, and its saved baseline
    // (or a fallback session-* baseline) lets a closed or killed session resume pending edits.
    const stable = join(base, "session");
    const baselinePath = (dir) => dir + ".baseline.json";
    const candidates = [stable];
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith("session-"))
        candidates.push(join(base, entry.name));
    }
    resumed = false;
    for (const dir of candidates) {
      const bf = baselinePath(dir);
      if (!fs.existsSync(dir) || !fs.existsSync(bf)) continue;
      try {
        baseline = readBaseline(bf);
        root = dir;
        saved = bf;
        resumed = true;
        break;
      } catch {}
    }
    if (resumed) {
      refresh();
    } else {
      if (fs.existsSync(stable)) {
        try {
          fs.rmSync(stable, {
            recursive: true,
            force: true,
            maxRetries: 5,
            retryDelay: 50,
          });
        } catch {}
      }
      fs.rmSync(baselinePath(stable), {
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
      root = fs.existsSync(stable)
        ? fs.mkdtempSync(join(base, "session-"))
        : (fs.mkdirSync(stable), stable);
      saved = baselinePath(root);
      baseline = copyProject(project, root);
    }
    writeAtomic(saved, JSON.stringify([...baseline]));
  } catch (e) {
    unlock();
    throw e;
  }
  const statCache = new Map();
  const persist = () => writeAtomic(saved, JSON.stringify([...baseline]));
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
  // Cached hashes can miss a same-size edit within one mtime tick: use them only for the panel's count.
  function review(useCache = false) {
    for (const dir of [base, root])
      if (fs.lstatSync(dir).isSymbolicLink())
        throw Error("Invalid draft directory");
    const now = scan(root, undefined, false, useCache ? statCache : null);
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
  // Contents of the edited files (null when deleted); the others still match the baseline.
  function snapshot() {
    return new Map(
      review().changes.map(([key, , after]) => [
        key,
        after === undefined ? null : fs.readFileSync(join(root, key)),
      ]),
    );
  }
  // Puts the draft back to a snapshot. What it undoes is copied to .midas-drafts/cancelled first,
  // because the user may have edited the draft too. Files whose earlier content is gone are kept as they are.
  function restore(before) {
    const now = new Map(review().changes.map(([key, , after]) => [key, after]));
    const restored = [],
      kept = [];
    for (const key of new Set([...before.keys(), ...now.keys()])) {
      const target = join(root, key);
      try {
        let data = null;
        if (before.has(key)) data = before.get(key);
        else if (baseline.has(key)) {
          data = fs.readFileSync(join(project, key));
          if (hash(data) !== baseline.get(key)) throw Error("Original changed");
        }
        const current = now.has(key) ? now.get(key) : baseline.get(key);
        if (current === (data === null ? undefined : hash(data))) continue;
        if (current !== undefined) {
          const backup = join(base, "cancelled", key);
          fs.mkdirSync(dirname(backup), { recursive: true });
          fs.copyFileSync(target, backup);
        }
        if (data === null) fs.rmSync(target, { force: true });
        else {
          fs.mkdirSync(dirname(target), { recursive: true });
          fs.writeFileSync(target, data);
        }
        restored.push(key);
      } catch {
        kept.push(key);
      }
    }
    return { restored, kept };
  }
  function apply(revision) {
    const plan = review();
    if (revision !== plan.revision) throw Error("Draft changed. Review again.");
    const projectRoot = resolve(project),
      prefix = projectRoot.endsWith(sep) ? projectRoot : projectRoot + sep;
    const writes = plan.changes.map(([key, before, after]) => {
      if (!after) throw Error("File deletion unsupported: " + key);
      const target = resolve(projectRoot, key);
      if (!target.startsWith(prefix)) throw Error("Invalid draft path: " + key);
      for (
        let p = target;
        p !== projectRoot && p !== dirname(p);
        p = dirname(p)
      ) {
        if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
          throw Error("Unsafe link: " + key);
      }
      const st = fs.lstatSync(target, { throwIfNoEntry: false });
      if (st?.isDirectory()) throw Error("Target is a directory: " + key);
      const old = st ? fs.readFileSync(target) : undefined;
      const mode = st ? st.mode & 0o777 : undefined;
      if ((old && hash(old)) !== before)
        throw Error("Project conflict: " + key);
      const data = fs.readFileSync(join(root, key));
      if (hash(data) !== after) throw Error("Draft changed: " + key);
      return { key, target, old, mode, data, after };
    });
    const createdDirs = [],
      createdTemps = [],
      committed = [];
    function ensureDir(dir) {
      const missing = [];
      let p = dir;
      while (p !== projectRoot && p !== dirname(p)) {
        const st = fs.lstatSync(p, { throwIfNoEntry: false });
        if (st) {
          if (st.isSymbolicLink())
            throw Error("Unsafe link: " + relative(projectRoot, p));
          if (!st.isDirectory()) {
            const err = Error("Not a directory: " + p);
            err.code = "ENOTDIR";
            throw err;
          }
          break;
        }
        missing.push(p);
        p = dirname(p);
      }
      for (const d of missing.reverse()) {
        fs.mkdirSync(d);
        createdDirs.push(d);
      }
    }
    try {
      for (const w of writes) {
        ensureDir(dirname(w.target));
        const tmp = writeTemp(w.target, w.data, w.mode);
        createdTemps.push(tmp);
        for (
          let p = dirname(w.target);
          p !== projectRoot && p !== dirname(p);
          p = dirname(p)
        ) {
          if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
            throw Error("Unsafe link: " + w.key);
        }
        const cur = fs.lstatSync(w.target, { throwIfNoEntry: false });
        if (cur?.isSymbolicLink()) throw Error("Unsafe link: " + w.key);
        if (cur?.isDirectory()) throw Error("Target is a directory: " + w.key);
        if (w.old === undefined && cur)
          throw Error("Project conflict: " + w.key);
        fs.renameSync(tmp, w.target);
        createdTemps.pop();
        committed.push(w);
      }
    } catch (error) {
      const rollbackErrors = [];
      for (const tmp of createdTemps.reverse()) {
        try {
          fs.unlinkSync(tmp);
        } catch (e) {
          if (e.code !== "ENOENT") rollbackErrors.push(tmp + ": " + e.message);
        }
      }
      for (const w of committed.reverse()) {
        try {
          if (w.old !== undefined) writeAtomic(w.target, w.old, w.mode);
          else fs.unlinkSync(w.target);
        } catch (e) {
          if (e.code !== "ENOENT" || w.old !== undefined)
            rollbackErrors.push(w.key + ": " + e.message);
        }
      }
      for (const d of createdDirs.reverse()) {
        try {
          fs.rmdirSync(d);
        } catch (e) {
          if (e.code !== "ENOENT" && e.code !== "ENOTEMPTY")
            rollbackErrors.push(d + ": " + e.message);
        }
      }
      if (rollbackErrors.length)
        error.message +=
          " (rollback errors: " + rollbackErrors.join("; ") + ")";
      throw error;
    }
    for (const w of writes) baseline.set(w.key, w.after);
    try {
      persist();
    } catch (error) {
      throw Object.assign(
        Error("Failed to update draft baseline: " + error.message),
        { applied: plan.files },
      );
    }
    return { applied: plan.files };
  }
  function close() {
    let hasPending;
    try {
      hasPending = review().files.length > 0;
    } catch (e) {
      unlock();
      throw e;
    }
    if (hasPending) {
      unlock();
      return { draft: root };
    }
    fs.rmSync(saved, { force: true, maxRetries: 5, retryDelay: 50 });
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 50,
    });
    unlock();
    // Remove the folder only when it holds nothing but our own marker.
    try {
      if (
        fs.readdirSync(base).join() === ".gitignore" &&
        fs.readFileSync(join(base, ".gitignore"), "utf8").trim() === "*"
      ) {
        fs.unlinkSync(join(base, ".gitignore"));
        fs.rmdirSync(base);
      }
    } catch {}
    return {};
  }
  function diffFile(key, before, after) {
    const nullDev = process.platform === "win32" ? "NUL" : "/dev/null";
    const origPath = before === undefined ? nullDev : join(project, key);
    const draftPath = after === undefined ? nullDev : join(root, key);
    const label = key.replaceAll("\\", "/");
    try {
      const out = execFileSync(
        "git",
        ["diff", "--no-index", "--no-color", "-U3", "--", origPath, draftPath],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
          maxBuffer: 4 * 1024 * 1024,
        },
      );
      return out;
    } catch (e) {
      if (e.status === 1 && typeof e.stdout === "string") {
        const lines = e.stdout.split(/\r?\n/);
        return lines
          .map((line) => {
            if (line.startsWith("diff --git "))
              return "diff --git a/" + label + " b/" + label;
            if (line.startsWith("--- ") && before !== undefined)
              return "--- a/" + label;
            if (line.startsWith("+++ ") && after !== undefined)
              return "+++ b/" + label;
            return line;
          })
          .join("\n");
      }
      // Pure-JS fallback when git is unavailable.
      const readLines = (file) => {
        const buf = fs.readFileSync(file);
        if (buf.includes(0)) return null;
        return buf.toString("utf8").split(/\r?\n/);
      };
      const oldLines = before === undefined ? [] : readLines(origPath);
      const newLines = after === undefined ? [] : readLines(draftPath);
      if (oldLines === null || newLines === null)
        return "Binary file changed: " + label + "\n";
      const header =
        "diff --git a/" +
        label +
        " b/" +
        label +
        "\n--- " +
        (before === undefined ? "/dev/null" : "a/" + label) +
        "\n+++ " +
        (after === undefined ? "/dev/null" : "b/" + label) +
        "\n@@ -1," +
        oldLines.length +
        " +1," +
        newLines.length +
        " @@\n";
      return (
        header +
        oldLines.map((l) => "-" + l).join("\n") +
        (oldLines.length && newLines.length ? "\n" : "") +
        newLines.map((l) => "+" + l).join("\n") +
        "\n"
      );
    }
  }
  function diff(maxBytes = 49152) {
    const plan = review();
    if (!plan.changes.length) return "";
    let out = "";
    for (const [key, before, after] of plan.changes) {
      const chunk = diffFile(key, before, after);
      if (Buffer.byteLength(out + chunk, "utf8") <= maxBytes) {
        out += chunk;
        continue;
      }
      const room = maxBytes - Buffer.byteLength(out, "utf8");
      if (room > 0) {
        let slice = Buffer.from(chunk, "utf8")
          .subarray(0, room)
          .toString("utf8");
        const nl = slice.lastIndexOf("\n");
        if (nl > 0) slice = slice.slice(0, nl + 1);
        out += slice;
      }
      out += "\n... (diff truncated at " + maxBytes + " bytes)\n";
      break;
    }
    return out;
  }
  return { root, resumed, review, diff, snapshot, restore, apply, close };
}
