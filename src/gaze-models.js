import {
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export const GAZE_ASSETS = {
  "vision_bundle.mjs": {
    url: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/vision_bundle.mjs",
    type: "text/javascript; charset=utf-8",
  },
  "wasm/vision_wasm_internal.js": {
    url: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_internal.js",
    type: "text/javascript; charset=utf-8",
  },
  "wasm/vision_wasm_internal.wasm": {
    url: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm/vision_wasm_internal.wasm",
    type: "application/wasm",
  },
  "face_landmarker.task": {
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    type: "application/octet-stream",
  },
};

const ASSET_KEYS = Object.keys(GAZE_ASSETS);
const activeDownloads = new Map();
const PROFILE_FILE = "profile.json";
const MAX_PROFILE_BYTES = 512 * 1024;

export function gazeDir(customDir) {
  return resolve(customDir || process.env.MIDAS_MODELS_DIR || join(homedir(), ".midas", "models", "gaze"));
}

function regularFileStat(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    const stat = lstatSync(filePath);
    return !stat.isSymbolicLink() && stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

export function gazeStatus(customDir) {
  const dir = gazeDir(customDir);
  const missing = ASSET_KEYS.filter((key) => !regularFileStat(join(dir, key)));
  const ready = missing.length === 0;
  const entry = activeDownloads.get(dir);
  const downloading = Boolean(entry);
  const progress = ready
    ? 100
    : downloading
      ? Math.max(0, Math.min(99, Math.round(entry.progress)))
      : Math.round(((ASSET_KEYS.length - missing.length) / ASSET_KEYS.length) * 100);
  return { ready, downloading, progress, missing };
}

async function downloadAsset(url, dest, onProgress) {
  mkdirSync(dirname(dest), { recursive: true });
  const tmpPath = `${dest}.tmp-${process.pid}`;
  let stream;
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) {
      throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    }
    const contentLength = Number(res.headers.get("content-length"));
    const total = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : 0;
    let received = 0;

    stream = createWriteStream(tmpPath);
    const reader = res.body.getReader();
    await new Promise((resolveStream, rejectStream) => {
      stream.once("error", rejectStream);
      stream.once("finish", resolveStream);

      (async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.byteLength;
            if (!stream.write(value)) {
              await new Promise((resDrain) => stream.once("drain", resDrain));
            }
            if (total > 0) onProgress(Math.min(1, received / total));
          }
          stream.end();
        } catch (err) {
          stream.destroy(err);
        }
      })();
    });

    renameSync(tmpPath, dest);
    onProgress(1);
  } catch (err) {
    if (stream && !stream.destroyed) stream.destroy();
    rmSync(tmpPath, { force: true });
    throw err;
  }
}

export function ensureGazeModels(customDir) {
  const dir = gazeDir(customDir);
  const existing = activeDownloads.get(dir);
  if (existing) return existing.promise;

  const initial = gazeStatus(dir);
  if (initial.ready) return Promise.resolve(initial);

  const missing = initial.missing;
  const doneCount = ASSET_KEYS.length - missing.length;
  const state = { progress: initial.progress, promise: null };

  state.promise = (async () => {
    try {
      for (let i = 0; i < missing.length; i++) {
        const key = missing[i];
        const dest = join(dir, key);
        await downloadAsset(GAZE_ASSETS[key].url, dest, (fraction) => {
          state.progress = ((doneCount + i + fraction) / ASSET_KEYS.length) * 100;
        });
      }
    } finally {
      activeDownloads.delete(dir);
    }
    return gazeStatus(dir);
  })();

  activeDownloads.set(dir, state);
  return state.promise;
}

export function readGazeAsset(relPath, customDir) {
  if (typeof relPath !== "string") return null;
  const key = relPath.replace(/^\/+/, "");
  if (!key || key.includes("\\") || key.includes("..") || !Object.hasOwn(GAZE_ASSETS, key)) {
    return null;
  }
  const dir = gazeDir(customDir);
  const filePath = resolve(dir, key);
  const stat = regularFileStat(filePath);
  if (!stat) return null;
  return { path: filePath, type: GAZE_ASSETS[key].type, size: stat.size };
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function assertNotSymlink(filePath, action) {
  try {
    const stat = lstatSync(filePath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to ${action} symlink gaze profile.`);
    }
  } catch (err) {
    if (err?.code !== "ENOENT") throw err;
  }
}

export function readGazeProfile(customDir) {
  const filePath = join(gazeDir(customDir), PROFILE_FILE);
  if (!regularFileStat(filePath)) return null;
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeGazeProfile(profile, customDir) {
  if (!isPlainObject(profile)) {
    throw new Error("Gaze profile must be a plain JSON object.");
  }
  const updatedAt = new Date().toISOString();
  let payload;
  try {
    payload = JSON.stringify({ ...profile, updatedAt });
  } catch {
    throw new Error("Gaze profile could not be serialized to JSON.");
  }
  if (Buffer.byteLength(payload, "utf8") > MAX_PROFILE_BYTES) {
    throw new Error("Gaze profile exceeds maximum size (512 KB).");
  }

  const dir = gazeDir(customDir);
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, PROFILE_FILE);
  assertNotSymlink(dest, "overwrite");

  const tmpPath = `${dest}.tmp-${process.pid}`;
  try {
    writeFileSync(tmpPath, payload, "utf8");
    renameSync(tmpPath, dest);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }
  return { ok: true, updatedAt };
}

export function deleteGazeProfile(customDir) {
  const dest = join(gazeDir(customDir), PROFILE_FILE);
  assertNotSymlink(dest, "delete");
  rmSync(dest, { force: true });
  return { ok: true };
}
