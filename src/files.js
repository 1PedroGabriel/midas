import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { dirname, join } from "node:path";

export const secretFile = (name) =>
  (name.startsWith(".env") && !/^\.env\.(example|sample)$/.test(name)) ||
  name === ".npmrc" ||
  name === ".netrc" ||
  name === "credentials.json" ||
  name.startsWith("id_rsa") ||
  /\.(pem|key)$/i.test(name);
export const hash = (data) => createHash("sha256").update(data).digest("hex");
export const smallLimit = 1 << 20;
// In chunks: readFileSync refuses files over 2 GiB. Allocated lazily on first >1 MiB file.
let chunk;
export function hashFile(path, size) {
  if (size !== undefined && size <= smallLimit)
    return hash(fs.readFileSync(path));
  chunk ||= Buffer.allocUnsafe(smallLimit);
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
export function lstat(path) {
  try {
    return fs.lstatSync(path);
  } catch (e) {
    if (e.code !== "ENOENT" && e.code !== "ENOTDIR") throw e;
  }
}
export const fail = (code, message, file) =>
  Object.assign(Error(message), { code, file });

export function writeTemp(target, data, mode) {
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

export function writeAtomic(target, data, mode) {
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
