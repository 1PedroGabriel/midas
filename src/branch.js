import fs from "node:fs";
import { join, dirname, resolve, sep } from "node:path";
import { uptime } from "node:os";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";

const secretFile = (name) =>
  (name.startsWith(".env") && !/^\.env\.(example|sample)$/.test(name)) ||
  name === ".npmrc" ||
  name === ".netrc" ||
  name === "credentials.json" ||
  name.startsWith("id_rsa") ||
  /\.(pem|key)$/i.test(name);

const ignoredRel = (key) => {
  const parts = key.split(/[\\/]/).filter(Boolean);
  if (!parts.length) return true;
  if (parts[0] === ".midas-drafts" || parts[0] === ".git") return true;
  return parts.some((p) => p === ".midas-drafts" || secretFile(p));
};

const hash = (data) => createHash("sha256").update(data).digest("hex");
const fail = (code, message, file) =>
  Object.assign(Error(message), { code, file });

function git(cwd, args, opts = {}) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 1 << 26,
    ...opts,
  });
}

function gitOk(cwd, args) {
  try {
    return git(cwd, args).trim();
  } catch {
    return null;
  }
}

function commitIdentityArgs(cwd) {
  const name = gitOk(cwd, ["config", "user.name"]);
  const email = gitOk(cwd, ["config", "user.email"]);
  const extra = [];
  if (!name) extra.push("-c", "user.name=Midas");
  if (!email) extra.push("-c", "user.email=midas@local");
  return extra;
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

function lstat(path) {
  try {
    return fs.lstatSync(path);
  } catch (e) {
    if (e.code !== "ENOENT" && e.code !== "ENOTDIR") throw e;
  }
}

const smallLimit = 1 << 20;
const chunk = Buffer.allocUnsafe(smallLimit);
function hashFile(path, size) {
  if (size !== undefined && size <= smallLimit)
    return hash(fs.readFileSync(path));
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

function inProgressGitOp(gitDir) {
  return [
    "MERGE_HEAD",
    "REBASE_HEAD",
    "CHERRY_PICK_HEAD",
    "REVERT_HEAD",
    "BISECT_LOG",
    "rebase-merge",
    "rebase-apply",
  ].some((f) => fs.existsSync(join(gitDir, f)));
}

// Temporary git branch isolation for external/proxy servers (Docker, Laravel, Rails, etc.).
// Never touches the original branch until the user explicitly incorporates changes.
// Returns null when project is not a git repo root, has no commits, or is mid-rebase/merge.
export function createBranchDraft(project) {
  // Single git rev-parse invocation resolves repo root, git-dir, HEAD commit, and current branch.
  const metaRaw = gitOk(project, [
    "rev-parse",
    "--show-toplevel",
    "--git-dir",
    "HEAD",
    "--abbrev-ref",
    "HEAD",
  ]);
  if (!metaRaw) return null;
  const [top, gitDirRaw, head, abbrev] = metaRaw.split(/\r?\n/);
  if (!top || !gitDirRaw || !head) return null;
  let realProject, realTop;
  try {
    realProject = fs.realpathSync.native(project);
    realTop = fs.realpathSync.native(top);
  } catch {
    return null;
  }
  const same =
    process.platform === "win32"
      ? realProject.toLowerCase() === realTop.toLowerCase()
      : realProject === realTop;
  if (!same) return null;

  const gitDir = resolve(project, gitDirRaw);
  if (inProgressGitOp(gitDir)) return null;

  const base = join(project, ".midas-drafts");
  fs.mkdirSync(base, { recursive: true });
  if (fs.lstatSync(base).isSymbolicLink())
    throw Error("Invalid draft directory");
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

  const statePath = join(base, "branch.json");
  const saveState = (s) =>
    fs.writeFileSync(statePath, JSON.stringify(s, null, 2));

  let state,
    resumed = false;
  try {
    const currentBranch = abbrev && abbrev !== "HEAD" ? abbrev : null;
    if (fs.existsSync(statePath)) {
      try {
        const saved = JSON.parse(fs.readFileSync(statePath, "utf8"));
        if (
          saved?.branch &&
          saved.branch === currentBranch &&
          gitOk(project, ["rev-parse", "--verify", saved.baseCommit])
        ) {
          state = saved;
          resumed = true;
        }
      } catch {}
    }

    if (!resumed) {
      // Avoid nesting temp branches if user manually stayed on an older midas/preview-* branch.
      if (currentBranch?.startsWith("midas/preview-")) {
        unlock();
        return null;
      }
      const branch = "midas/preview-" + randomBytes(3).toString("hex");
      const baseBranch = currentBranch || null;
      const baseHead = head;
      const rawStatus = git(project, [
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
      ]).split("\0");
      const dirtyPaths = [];
      for (let i = 0; i < rawStatus.length; i++) {
        const entry = rawStatus[i];
        if (!entry || entry.length < 4) continue;
        const xy = entry.slice(0, 2);
        const file = entry.slice(3);
        if (file && !ignoredRel(file)) dirtyPaths.push(file);
        if (xy.includes("R") || xy.includes("C")) {
          const orig = rawStatus[++i];
          if (orig && !ignoredRel(orig)) dirtyPaths.push(orig);
        }
      }

      git(project, ["checkout", "-b", branch]);
      let baseCommit = baseHead,
        preexistingCommit = null;
      if (dirtyPaths.length) {
        try {
          git(
            project,
            ["add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"],
            {
              input: dirtyPaths.join("\0"),
              stdio: ["pipe", "pipe", "pipe"],
            },
          );
          const staged = git(project, [
            "diff",
            "--cached",
            "--name-only",
          ]).trim();
          if (staged) {
            git(project, [
              ...commitIdentityArgs(project),
              "commit",
              "--no-verify",
              "-m",
              "midas: pre-existing workspace baseline",
            ]);
            baseCommit = preexistingCommit = git(project, [
              "rev-parse",
              "HEAD",
            ]).trim();
          }
        } catch (e) {
          try {
            git(project, ["checkout", baseBranch || baseHead]);
            git(project, ["branch", "-D", branch]);
          } catch {}
          throw e;
        }
      }
      state = {
        branch,
        baseBranch,
        baseHead,
        baseCommit,
        preexistingCommit,
        hasPreexisting: Boolean(preexistingCommit),
        incorporated: false,
      };
      saveState(state);
    }
  } catch (e) {
    unlock();
    throw e;
  }

  function gitBlob(ref, relPosix) {
    try {
      return execFileSync("git", ["show", ref + ":" + relPosix], {
        cwd: project,
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 1 << 26,
      });
    } catch {
      return null;
    }
  }

  function headMatchesBase() {
    try {
      const refPath = join(gitDir, "refs", "heads", ...state.branch.split("/"));
      return fs.readFileSync(refPath, "utf8").trim() === state.baseCommit;
    } catch {
      return false;
    }
  }

  const zeroOid = /^0+$/;
  function review() {
    const entries = new Map();
    if (headMatchesBase()) {
      // Fast path (1 git process): when HEAD === baseCommit, status lists both tracked and untracked changes.
      const tokens = git(project, [
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
      ]).split("\0");
      for (let i = 0; i < tokens.length; i++) {
        const entry = tokens[i];
        if (!entry || entry.length < 4) continue;
        const xy = entry.slice(0, 2);
        const file = entry.slice(3);
        const isRename = xy.includes("R") || xy.includes("C");
        const orig = isRename ? tokens[++i] : null;
        if (file && !ignoredRel(file)) {
          const isNew = xy === "??" || xy[0] === "A";
          entries.set(file, isNew ? undefined : state.baseCommit);
        }
        if (orig && !ignoredRel(orig)) entries.set(orig, state.baseCommit);
      }
    } else {
      // Fallback when user committed manually on the temporary branch (HEAD !== baseCommit).
      const rawDiff = git(project, [
        "diff",
        "--raw",
        "-z",
        "--no-renames",
        "--no-abbrev",
        state.baseCommit,
      ]);
      const tokens = rawDiff.split("\0");
      for (let i = 0; i + 1 < tokens.length; i += 2) {
        const meta = tokens[i],
          file = tokens[i + 1];
        if (!meta || !file || ignoredRel(file)) continue;
        const parts = meta.split(" ");
        const oldOid = parts[2] || "";
        entries.set(file, zeroOid.test(oldOid) ? undefined : oldOid);
      }
      const untrackedRaw = git(project, [
        "ls-files",
        "--others",
        "--exclude-standard",
        "-z",
      ]);
      for (const file of untrackedRaw.split("\0")) {
        if (!file || ignoredRel(file)) continue;
        if (!entries.has(file)) entries.set(file, undefined);
      }
    }

    const keys = [...entries.keys()].sort();
    const changes = [],
      files = [],
      deleted = [],
      added = [];
    for (const posix of keys) {
      const nativeKey = posix.replaceAll("/", sep);
      const abs = join(project, nativeKey);
      const st = lstat(abs);
      const before = entries.get(posix);
      const after = st?.isFile() ? hashFile(abs, st.size) : undefined;
      if (before === undefined && after === undefined) continue;
      files.push(nativeKey);
      if (after === undefined) deleted.push(nativeKey);
      else if (before === undefined) added.push(nativeKey);
      changes.push([nativeKey, before, after]);
    }
    return {
      files,
      deleted,
      added,
      ignored: [],
      revision: hash(JSON.stringify(changes)),
      changes,
    };
  }

  function diffUntracked(key) {
    const posix = key.replaceAll("\\", "/");
    const nullDev = process.platform === "win32" ? "NUL" : "/dev/null";
    const abs = join(project, key);
    try {
      return git(project, [
        "-c",
        "core.autocrlf=false",
        "diff",
        "--no-index",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "-U3",
        "--",
        nullDev,
        abs,
      ]);
    } catch (e) {
      if (e.status === 1 && typeof e.stdout === "string") {
        let header = true;
        return e.stdout
          .split(/\r?\n/)
          .map((line) => {
            if (line.startsWith("@@ ")) header = false;
            if (!header) return line;
            if (line.startsWith("Binary files "))
              return "Binary file changed: " + posix;
            if (line.startsWith("diff --git "))
              return "diff --git a/" + posix + " b/" + posix;
            if (line.startsWith("--- ")) return "--- /dev/null";
            if (line.startsWith("+++ ")) return "+++ b/" + posix;
            return line;
          })
          .join("\n");
      }
      return "diff --git a/" + posix + " b/" + posix + "\n";
    }
  }

  function diff(maxBytes = 49152, plan = review()) {
    if (!plan.changes.length) return "";
    const tracked = plan.changes
      .filter(([, before]) => before !== undefined)
      .map(([key]) => key.replaceAll("\\", "/"));
    const untracked = plan.changes
      .filter(([, before]) => before === undefined)
      .map(([key]) => key);
    const pieces = [];
    // Chunk tracked pathspecs so Windows 32 KB command-line limits are never hit.
    for (let i = 0; i < tracked.length; i += 100) {
      try {
        const out = git(project, [
          "-c",
          "core.autocrlf=false",
          "diff",
          "--no-color",
          "-U3",
          state.baseCommit,
          "--",
          ...tracked.slice(i, i + 100),
        ]);
        if (out) pieces.push(out);
      } catch {}
    }
    for (const key of untracked) pieces.push(diffUntracked(key));
    let out = "",
      outBytes = 0;
    for (const piece of pieces) {
      const pieceBytes = Buffer.byteLength(piece, "utf8");
      if (outBytes + pieceBytes <= maxBytes) {
        out += piece;
        outBytes += pieceBytes;
        continue;
      }
      const room = maxBytes - outBytes;
      if (room > 0) {
        let slice = Buffer.from(piece, "utf8")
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

  function snapshot(plan = review()) {
    return new Map(
      plan.changes.map(([key, , after]) => [
        key,
        after === undefined ? null : fs.readFileSync(join(project, key)),
      ]),
    );
  }

  function restore(before) {
    const now = new Map(review().changes.map(([key, , after]) => [key, after]));
    const restored = [],
      kept = [];
    for (const key of new Set([...before.keys(), ...now.keys()])) {
      const target = join(project, key);
      const posix = key.replaceAll("\\", "/");
      try {
        let data = null;
        if (before.has(key)) data = before.get(key);
        else data = gitBlob(state.baseCommit, posix);
        const current = now.has(key) ? now.get(key) : undefined;
        if (
          current !== undefined &&
          current !== (data === null ? undefined : hash(data))
        ) {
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
    if (restored.length) {
      try {
        git(
          project,
          [
            "reset",
            "-q",
            "HEAD",
            "--pathspec-from-file=-",
            "--pathspec-file-nul",
          ],
          {
            input: restored.map((k) => k.replaceAll("\\", "/")).join("\0"),
            stdio: ["pipe", "pipe", "pipe"],
          },
        );
      } catch {}
    }
    return { restored, kept };
  }

  function stagePlanFiles(files) {
    if (!files.length) return;
    const posixFiles = files.map((f) => f.replaceAll("\\", "/"));
    git(
      project,
      ["add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul"],
      {
        input: posixFiles.join("\0"),
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
  }

  function apply(revision) {
    const plan = review();
    if (revision !== plan.revision)
      throw fail("changed", "Draft changed. Review again.");
    if (!plan.files.length) return { applied: [] };

    const curBranch = gitOk(project, ["symbolic-ref", "--short", "HEAD"]);
    if (curBranch !== state.branch)
      throw fail(
        "conflict",
        `Expected temporary branch ${state.branch}, found ${curBranch || "detached HEAD"}.`,
      );

    if (state.baseBranch) {
      const curBase = gitOk(project, [
        "rev-parse",
        "--verify",
        state.baseBranch,
      ]);
      if (curBase !== state.baseHead)
        throw fail(
          "conflict",
          `Branch ${state.baseBranch} moved since Midas opened.`,
          state.baseBranch,
        );
    }

    const prevHead = git(project, ["rev-parse", "HEAD"]).trim();
    stagePlanFiles(plan.files);
    git(project, [
      ...commitIdentityArgs(project),
      "commit",
      "--no-verify",
      "-m",
      "Midas: incorporate design changes",
    ]);
    const newHead = git(project, ["rev-parse", "HEAD"]).trim();

    if (!state.hasPreexisting && state.baseBranch) {
      try {
        git(project, ["checkout", state.baseBranch]);
        git(project, ["merge", "--ff-only", state.branch]);
        state.baseHead = git(project, ["rev-parse", "HEAD"]).trim();
        git(project, ["checkout", state.branch]);
      } catch (e) {
        // Roll back the temporary commit so apply() remains atomic and retryable.
        try {
          git(project, ["checkout", state.branch]);
          git(project, ["reset", "--soft", prevHead]);
        } catch {}
        throw fail(
          "conflict",
          `Could not fast-forward ${state.baseBranch}: ${e.message}`,
          state.baseBranch,
        );
      }
    }
    state.baseCommit = newHead;
    state.incorporated = true;
    saveState(state);
    return { applied: plan.files };
  }

  function restoreTreeFromCommit(commitRef) {
    // Applies exact tree of commitRef onto working tree (including deletions) without moving HEAD.
    const deleted = git(project, [
      "diff",
      "--name-only",
      "--diff-filter=D",
      "-z",
      "HEAD",
      commitRef,
    ])
      .split("\0")
      .filter((p) => p && !ignoredRel(p));
    git(project, ["checkout", commitRef, "--", "."]);
    for (const rel of deleted)
      fs.rmSync(join(project, rel.replaceAll("/", sep)), { force: true });
    git(project, ["reset", "HEAD", "--", "."]);
  }

  function close() {
    let plan;
    try {
      plan = review();
    } catch (e) {
      unlock();
      throw e;
    }
    const targetRef = state.baseBranch || state.baseHead;
    const curBranch = gitOk(project, ["symbolic-ref", "--short", "HEAD"]);
    try {
      if (curBranch === state.branch) {
        if (plan.files.length > 0) {
          stagePlanFiles(plan.files);
          git(project, [
            ...commitIdentityArgs(project),
            "commit",
            "--no-verify",
            "-m",
            "Midas: saved unapplied preview changes",
          ]);
        }
        git(project, ["checkout", targetRef]);
        if (state.hasPreexisting || (state.incorporated && !state.baseBranch)) {
          const restoreRef = state.incorporated
            ? state.baseCommit
            : state.preexistingCommit;
          if (restoreRef) restoreTreeFromCommit(restoreRef);
        }
        if (plan.files.length === 0) {
          try {
            git(project, ["branch", "-D", state.branch]);
          } catch {}
        }
      }
    } finally {
      try {
        fs.rmSync(statePath, { force: true });
      } catch {}
      unlock();
      try {
        if (
          fs.readdirSync(base).join() === ".gitignore" &&
          fs.readFileSync(join(base, ".gitignore"), "utf8").trim() === "*"
        ) {
          fs.unlinkSync(join(base, ".gitignore"));
          fs.rmdirSync(base);
        }
      } catch {}
    }

    if (plan.files.length > 0) {
      return {
        branch: state.branch,
        ...(state.baseBranch && { baseBranch: state.baseBranch }),
        note: `Unapplied edits were saved on temporary branch ${state.branch}; ${state.baseBranch || "original HEAD"} was restored untouched.`,
      };
    }
    return {};
  }

  function discard(revision) {
    const plan = review();
    if (revision !== plan.revision)
      throw fail("changed", "Draft changed. Review again.");
    if (!plan.files.length) return { discarded: [] };
    const { restored, kept } = restore(new Map());
    if (kept.length)
      throw fail("conflict", "Could not restore: " + kept.join(", "), kept[0]);
    return { discarded: restored };
  }

  return {
    root: project,
    isBranch: true,
    branch: state.branch,
    baseBranch: state.baseBranch,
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
