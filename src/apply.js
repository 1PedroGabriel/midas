import fs from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fail, hash, lstat, writeAtomic, writeTemp } from "./files.js";

// Writes a reviewed plan to the project in one batch. Checks every file first, and
// puts everything back if a write fails.
export function applyPlan({ project, root, base, baseline, plan }) {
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
    const oldHash = old && hash(old);
    if (renamed && oldHash === baseline.get(renamed))
      return load({ key, target, mode, after });
    // The project already has this version, or both sides deleted the file.
    if (oldHash === after) return { key, after, same: true };
    if (oldHash !== before)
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
        if (e.code !== "ENOENT") rollbackErrors.push(w.key + ": " + e.message);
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
      error.message += " (rollback errors: " + rollbackErrors.join("; ") + ")";
    throw error;
  }
  for (const w of writes)
    if (w.after) baseline.set(w.key, w.after);
    else baseline.delete(w.key);
}
