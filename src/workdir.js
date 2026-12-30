import fs from "node:fs";
import { uptime } from "node:os";
import { dirname, join } from "node:path";
import { hash, hashFile, lstat } from "./files.js";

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

// Opens a project's .midas-drafts folder and locks it for this process.
export function openWorkdir(project) {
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
  return { base, unlock };
}

// Removes the folder only when it holds nothing but our own marker.
export function removeWorkdir(base) {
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

// Puts files back to earlier contents (null: the file did not exist). What it undoes is copied
// to .midas-drafts/cancelled first, because the user may have edited it too.
// Files whose earlier content is gone are kept as they are.
export function restoreFiles({ base, root, keys, contentOf, currentOf }) {
  const restored = [],
    kept = [];
  for (const key of keys) {
    const target = join(root, key);
    try {
      const data = contentOf(key),
        current = currentOf(key);
      if (current === (data === null ? undefined : hash(data))) continue;
      if (current !== undefined) {
        // Each undone version is kept: a.css, a.css.1, a.css.2.
        const first = join(base, "cancelled", key);
        let backup = first;
        let same = false;
        for (let n = 1; ; n++) {
          const bst = lstat(backup);
          if (!bst) break;
          if (bst.isFile() && hashFile(backup, bst.size) === current) {
            same = true;
            break;
          }
          backup = first + "." + n;
        }
        if (!same) {
          fs.mkdirSync(dirname(backup), { recursive: true });
          fs.copyFileSync(target, backup);
        }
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
