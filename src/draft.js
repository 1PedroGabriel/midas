import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { applyPlan } from "./apply.js";
import { diffFile, joinDiffs } from "./diff.js";
import { fail, hash, hashFile, lstat, writeAtomic } from "./files.js";
import {
  copyProjectAsync,
  gitIgnored,
  scanAsync,
  scanDraft,
} from "./project.js";
import { openWorkdir, removeWorkdir, restoreFiles } from "./workdir.js";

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

function initDraftBase(project) {
  const { base, unlock } = openWorkdir(project);
  try {
    // A stable path keeps drafts clean across sessions, and its saved baseline
    // (or a fallback session-* baseline) lets a closed or killed session resume pending edits.
    const stable = join(base, "session");
    const baselinePath = (dir) => dir + ".baseline.json";
    const candidates = [stable];
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith("session-trash-")) {
        fs.promises
          .rm(join(base, entry.name), { recursive: true, force: true })
          .catch(() => {});
        continue;
      }
      if (entry.name.startsWith("session-"))
        candidates.push(join(base, entry.name));
    }
    let root,
      saved,
      baseline,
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
    if (!resumed) {
      if (fs.existsSync(stable)) {
        const trash = join(
          base,
          "session-trash-" + process.pid + "-" + randomBytes(3).toString("hex"),
        );
        try {
          fs.renameSync(stable, trash);
          fs.promises
            .rm(trash, { recursive: true, force: true })
            .catch(() => {});
        } catch {
          try {
            fs.rmSync(stable, {
              recursive: true,
              force: true,
              maxRetries: 5,
              retryDelay: 50,
            });
          } catch {}
        }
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
    }
    return { base, root, saved, baseline, resumed, unlock };
  } catch (e) {
    unlock();
    throw e;
  }
}

// Files left untouched in the draft follow the original, so a resumed preview is never stale.
function reconcileRefresh(project, root, draft, listed, baseline) {
  const spelling = new Map([...draft.keys()].map((k) => [k.toLowerCase(), k]));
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
  const current = align(listed);
  const nextBaseline = align(baseline);
  // A file git stopped listing is still there: it was not deleted.
  for (const key of nextBaseline.keys()) {
    if (!current.has(key)) {
      const origPath = join(project, key);
      const st = lstat(origPath);
      if (st?.isFile()) current.set(key, hashFile(origPath, st.size));
    }
  }
  const stale = [
    ...new Set([...nextBaseline.keys(), ...current.keys()]),
  ].filter(
    (key) =>
      draft.get(key) === nextBaseline.get(key) &&
      current.get(key) !== nextBaseline.get(key),
  );
  // Removals first, so a folder can become a file and the reverse.
  for (const key of stale.filter((k) => !current.has(k))) {
    const target = join(root, key);
    nextBaseline.delete(key);
    draft.stats?.delete(key);
    fs.rmSync(target, { force: true });
    try {
      for (let p = dirname(target); p !== root; p = dirname(p)) fs.rmdirSync(p);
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
      nextBaseline.set(key, current.get(key));
      const newSt = lstat(target);
      if (newSt?.isFile())
        draft.stats?.set(key, {
          size: newSt.size,
          mtimeMs: newSt.mtimeMs,
          hash: current.get(key),
        });
      else draft.stats?.delete(key);
    } catch {}
  return nextBaseline;
}

export async function createDraft(project) {
  const init = initDraftBase(project);
  let { baseline } = init,
    usesGit,
    initialStats;
  try {
    if (init.resumed) {
      const [draft, listed] = await Promise.all([
        scanAsync(init.root),
        copyProjectAsync(project),
      ]);
      usesGit = listed.git;
      initialStats = draft.stats;
      baseline = reconcileRefresh(project, init.root, draft, listed, baseline);
    } else {
      baseline = await copyProjectAsync(project, init.root);
      usesGit = baseline.git;
      initialStats = baseline.stats;
    }
    writeAtomic(init.saved, JSON.stringify([...baseline]));
  } catch (e) {
    init.unlock();
    throw e;
  }
  return buildDraftHandle({
    ...init,
    project,
    baseline,
    usesGit,
    initialStats,
  });
}

function buildDraftHandle({
  project,
  base,
  root,
  saved,
  baseline,
  resumed,
  usesGit,
  initialStats,
  unlock,
}) {
  const statCache = initialStats ? new Map(initialStats) : new Map();
  let checked = new Set(),
    ignored = new Set();
  // Cached hashes can miss a same-size edit within one mtime tick: use them only for the panel's count.
  function review(useCache = false) {
    for (const dir of [base, root])
      if (fs.lstatSync(dir).isSymbolicLink())
        throw Error("Invalid draft directory");
    const now = scanDraft(root, statCache, useCache);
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
  function snapshot(plan = review(), knownBlobs) {
    return new Map(
      plan.changes.map(([key, , after]) => [
        key,
        after === undefined
          ? null
          : (knownBlobs?.get(after) ?? fs.readFileSync(join(root, key))),
      ]),
    );
  }
  // Puts the draft back to a snapshot; files outside it go back to the original.
  function restore(before, plan = review()) {
    const now = new Map(plan.changes.map(([key, , after]) => [key, after]));
    return restoreFiles({
      base,
      root,
      keys: new Set([...before.keys(), ...now.keys()]),
      contentOf(key) {
        if (before.has(key)) return before.get(key);
        if (!baseline.has(key)) return null;
        const data = fs.readFileSync(join(project, key));
        if (hash(data) !== baseline.get(key)) throw Error("Original changed");
        return data;
      },
      currentOf: (key) => (now.has(key) ? now.get(key) : baseline.get(key)),
    });
  }
  function apply(revision) {
    const plan = review();
    if (revision !== plan.revision)
      throw fail("changed", "Draft changed. Review again.");
    applyPlan({ project, root, base, baseline, plan });
    try {
      writeAtomic(saved, JSON.stringify([...baseline]));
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
    removeWorkdir(base);
    return {};
  }
  function diff(maxBytes = 49152, plan = review()) {
    // Lazy, so files past the size limit are never compared.
    const pieces = plan.changes
      .values()
      .map(([key, before, after]) =>
        diffFile(
          key,
          before && join(project, key),
          after && join(root, key),
          maxBytes,
        ),
      );
    return joinDiffs(pieces, maxBytes);
  }
  function discard(revision) {
    const plan = review();
    if (revision !== plan.revision)
      throw fail("changed", "Draft changed. Review again.");
    if (!plan.files.length) return { discarded: [] };
    const { restored, kept } = restore(new Map(), plan);
    if (kept.length)
      throw fail("conflict", "Could not restore: " + kept.join(", "), kept[0]);
    return { discarded: restored };
  }
  return {
    root,
    resumed,
    review,
    diff,
    snapshot,
    restore,
    apply,
    discard,
    close,
  };
}
