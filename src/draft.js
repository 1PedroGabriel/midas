import fs from "node:fs";
import { join, dirname, relative, resolve, sep } from "node:path";
import { uptime } from "node:os";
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
const secretFile = (name) =>
  (name.startsWith(".env") && !/^\.env\.(example|sample)$/.test(name)) ||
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
// In chunks: readFileSync refuses files over 2 GiB.
const chunk = Buffer.allocUnsafe(1 << 20);
function hashFile(path) {
  const sum = createHash("sha256"),
    fd = fs.openSync(path, "r");
  try {
    for (let n; (n = fs.readSync(fd, chunk, 0, chunk.length, null));)
      sum.update(chunk.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
  return sum.digest("hex");
}
// A missing file, also when a parent folder became a file.
function lstat(path) {
  try {
    return fs.lstatSync(path);
  } catch (e) {
    if (e.code !== "ENOENT" && e.code !== "ENOTDIR") throw e;
  }
}
const fail = (code, message, file) =>
  Object.assign(Error(message), { code, file });

// What the draft lacks: secrets, which the app may need, and build folders kept in git.
export function omittedFiles(project) {
  const committed = new Set(
    (gitFiles(project, [...ignoredRootDirs]) ?? []).map(
      (f) => f.split("/")[0] + "/",
    ),
  );
  return fs
    .readdirSync(project, { withFileTypes: true })
    .filter((e) => e.isFile() && secretFile(e.name))
    .map((e) => e.name)
    .concat([...committed]);
}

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
      let pid, time;
      try {
        ({ pid, time } = JSON.parse(fs.readFileSync(lockPath, "utf8")));
      } catch {}
      // After a reboot the pid belongs to some other program.
      const beforeBoot = time < Date.now() - uptime() * 1000 - 60000;
      if (!beforeBoot && pidAlive(pid))
        throw Error(
          "Draft session is locked by running process " +
            pid +
            ". Close the other Midas session first. If there is none, delete " +
            lockPath +
            ".",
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

// Which of these files git ignores in the project.
function gitIgnored(root, keys) {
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
function copyProject(root, copyTo) {
  const list = gitFiles(root);
  // An empty list means that a parent repository ignores this folder.
  if (!list?.length) return scan(root, copyTo, true);
  const files = new Map(),
    made = new Set(),
    realRoot = fs.realpathSync.native(root);
  files.git = true;
  for (const rel of list) {
    if (skipped(rel)) continue;
    const path = join(root, rel);
    // Deleted-but-tracked entries and symlinks are left out, as in a walk.
    if (!fs.lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    // Git can list one file under two spellings; only the name on disk counts.
    let key = relative(realRoot, fs.realpathSync.native(path));
    if (key.startsWith("..")) key = relative(root, path);
    if (files.has(key)) continue;
    files.set(key, hashFile(path));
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
          digest = hashFile(path);
          cache.set(key, { size: st.size, mtimeMs: st.mtimeMs, hash: digest });
        }
      } else {
        digest = hashFile(path);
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
  let root, saved, baseline, resumed, usesGit;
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
      usesGit = baseline.git;
    }
    writeAtomic(saved, JSON.stringify([...baseline]));
  } catch (e) {
    unlock();
    throw e;
  }
  const statCache = new Map();
  let checked = new Set(),
    ignored = new Set();
  const persist = () => writeAtomic(saved, JSON.stringify([...baseline]));
  // Files left untouched in the draft follow the original, so a resumed preview is never stale.
  function refresh() {
    const draft = scan(root),
      spelling = new Map([...draft.keys()].map((k) => [k.toLowerCase(), k]));
    // Where names ignore case, "Src/a.js" and "src/a.js" are one file: use the draft's name,
    // or the other one would look deleted.
    const align = (files) =>
      new Map(
        [...files].map(([key, value]) => {
          const same = spelling.get(key.toLowerCase());
          return same && !draft.has(key) && lstat(join(root, key))
            ? [same, value]
            : [key, value];
        }),
      );
    const listed = copyProject(project);
    usesGit = listed.git;
    const current = align(listed);
    baseline = align(baseline);
    // A file git stopped listing is still there: it was not deleted.
    for (const key of baseline.keys())
      if (!current.has(key) && lstat(join(project, key))?.isFile())
        current.set(key, hashFile(join(project, key)));
    const stale = [...new Set([...baseline.keys(), ...current.keys()])].filter(
      (key) =>
        draft.get(key) === baseline.get(key) &&
        current.get(key) !== baseline.get(key),
    );
    // Removals first, so a folder can become a file and the reverse.
    for (const key of stale.filter((k) => !current.has(k))) {
      const target = join(root, key);
      baseline.delete(key);
      fs.rmSync(target, { force: true });
      try {
        for (let p = dirname(target); p !== root; p = dirname(p))
          fs.rmdirSync(p);
      } catch {}
    }
    for (const key of stale.filter((k) => current.has(k)))
      try {
        const target = join(root, key),
          st = lstat(target);
        fs.mkdirSync(dirname(target), { recursive: true });
        // A failed copy must leave the old file: a missing one would look deleted.
        const tmp = join(dirname(target), ".midas-tmp-" + process.pid);
        try {
          fs.copyFileSync(join(project, key), tmp);
          if (st) fs.chmodSync(target, st.mode | 0o200);
          fs.renameSync(tmp, target);
        } finally {
          fs.rmSync(tmp, { force: true });
        }
        baseline.set(key, current.get(key));
      } catch {}
  }
  // Cached hashes can miss a same-size edit within one mtime tick: use them only for the panel's count.
  function review(useCache = false) {
    for (const dir of [base, root])
      if (fs.lstatSync(dir).isSymbolicLink())
        throw Error("Invalid draft directory");
    const now = scan(root, undefined, false, useCache ? statCache : null);
    // Files the dev server generates and git ignores are not edits to apply.
    const added = usesGit
      ? [...now.keys()].filter((k) => !baseline.has(k))
      : [];
    if (!useCache || added.some((k) => !checked.has(k))) {
      checked = new Set(added);
      ignored = added.length ? gitIgnored(project, added) : new Set();
    }
    for (const key of ignored) now.delete(key);
    const changes = [...new Set([...baseline.keys(), ...now.keys()])]
      .sort()
      .filter((key) => baseline.get(key) !== now.get(key))
      .map((key) => [key, baseline.get(key), now.get(key)]);
    return {
      files: changes.map(([key]) => key),
      deleted: changes.filter(([, , after]) => !after).map(([key]) => key),
      added: changes.filter(([, before]) => !before).map(([key]) => key),
      ignored: [...ignored],
      revision: hash(JSON.stringify(changes)),
      changes,
    };
  }
  // Contents of the edited files (null when deleted); the others still match the baseline.
  function snapshot(plan = review()) {
    return new Map(
      plan.changes.map(([key, , after]) => [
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
          // Each undone version is kept: a.css, a.css.1, a.css.2.
          const first = join(base, "cancelled", key);
          let backup = first;
          for (let n = 1; lstat(backup) && hashFile(backup) !== current; n++)
            backup = first + "." + n;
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
    if (revision !== plan.revision)
      throw fail("changed", "Draft changed. Review again.");
    const projectRoot = resolve(project),
      prefix = projectRoot.endsWith(sep) ? projectRoot : projectRoot + sep;
    const writes = plan.changes.map(([key, before, after]) => {
      const target = resolve(projectRoot, key);
      if (!target.startsWith(prefix)) throw Error("Invalid draft path: " + key);
      for (
        let p = target;
        p !== projectRoot && p !== dirname(p);
        p = dirname(p)
      ) {
        if (lstat(p)?.isSymbolicLink()) throw Error("Unsafe link: " + key);
      }
      const st = lstat(target);
      if (st?.isDirectory()) {
        // Fine when the draft replaced that folder by this file.
        if (!plan.deleted.some((k) => k.startsWith(key + sep)))
          throw Error("Target is a directory: " + key);
        return load({ key, target, after });
      }
      const old = st ? fs.readFileSync(target) : undefined;
      const mode = st ? st.mode & 0o777 : undefined;
      // Renamed only in letter case: where names ignore case, the target is the old file.
      const renamed =
        st &&
        !before &&
        plan.deleted.find(
          (k) =>
            k.toLowerCase() === key.toLowerCase() &&
            lstat(resolve(projectRoot, k))?.ino === st.ino,
        );
      if (renamed && hash(old) === baseline.get(renamed))
        return load({ key, target, mode, after });
      // The project already has this version, or both sides deleted the file.
      if ((old && hash(old)) === after) return { key, after, same: true };
      if ((old && hash(old)) !== before)
        throw fail("conflict", "Project conflict: " + key, key);
      return after
        ? load({ key, target, old, mode, after })
        : { key, target, old, mode };
    });
    // Deletions first, so a name can be reused by a file or a folder.
    writes.sort((a, b) => Boolean(a.after) - Boolean(b.after));
    function load(w) {
      const data = fs.readFileSync(join(root, w.key));
      if (hash(data) !== w.after)
        throw fail("changed", "Draft changed: " + w.key);
      return { ...w, data };
    }
    function removeEmpty(dir) {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!e.isDirectory())
          throw Error("Target is a directory: " + relative(projectRoot, dir));
        removeEmpty(join(dir, e.name));
      }
      fs.rmdirSync(dir);
    }
    const createdDirs = [],
      createdTemps = [],
      committed = [];
    function ensureDir(dir) {
      const missing = [];
      let p = dir;
      while (p !== projectRoot && p !== dirname(p)) {
        const st = lstat(p);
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
        if (w.same) continue;
        if (!w.after) {
          fs.unlinkSync(w.target);
          committed.push(w);
          continue;
        }
        ensureDir(dirname(w.target));
        const tmp = writeTemp(w.target, w.data, w.mode);
        createdTemps.push(tmp);
        for (
          let p = dirname(w.target);
          p !== projectRoot && p !== dirname(p);
          p = dirname(p)
        ) {
          if (lstat(p)?.isSymbolicLink()) throw Error("Unsafe link: " + w.key);
        }
        const cur = lstat(w.target);
        if (cur?.isSymbolicLink()) throw Error("Unsafe link: " + w.key);
        if (cur?.isDirectory()) removeEmpty(w.target);
        else if (w.old === undefined && cur)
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
        if (w.old !== undefined) continue;
        try {
          fs.unlinkSync(w.target);
        } catch (e) {
          if (e.code !== "ENOENT")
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
      // Old contents last, when no new folder is in their way.
      for (const w of committed) {
        if (w.old === undefined) continue;
        try {
          fs.mkdirSync(dirname(w.target), { recursive: true });
          writeAtomic(w.target, w.old, w.mode);
        } catch (e) {
          const copy = join(base, "recovered", w.key);
          fs.mkdirSync(dirname(copy), { recursive: true });
          fs.writeFileSync(copy, w.old);
          rollbackErrors.push(
            w.key + ": " + e.message + ", its content is in " + copy,
          );
        }
      }
      if (rollbackErrors.length)
        error.message +=
          " (rollback errors: " + rollbackErrors.join("; ") + ")";
      throw error;
    }
    for (const w of writes)
      if (w.after) baseline.set(w.key, w.after);
      else baseline.delete(w.key);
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
    // A terminal open in the draft blocks its removal on Windows. Nothing is pending, and
    // without the baseline the next session starts clean.
    try {
      fs.rmSync(saved, { force: true, maxRetries: 5, retryDelay: 50 });
      fs.rmSync(root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 50,
      });
    } catch {}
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
        [
          "-c",
          "core.autocrlf=false",
          "-c",
          "core.safecrlf=false",
          "diff",
          "--no-index",
          "--no-ext-diff",
          "--no-textconv",
          "--no-color",
          "-U3",
          "--",
          origPath,
          draftPath,
        ],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
          maxBuffer: 4 * 1024 * 1024,
        },
      );
      return (
        out ||
        "diff --git a/" +
          label +
          " b/" +
          label +
          "\n(only line endings changed)\n"
      );
    } catch (e) {
      if (e.status === 1 && typeof e.stdout === "string") {
        const lines = e.stdout.split(/\r?\n/);
        // Only the header names files: "--- x" further down is a removed "-- x" line.
        let header = true;
        return lines
          .map((line) => {
            if (line.startsWith("@@ ")) header = false;
            if (!header) return line;
            if (line.startsWith("Binary files "))
              return "Binary file changed: " + label;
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
