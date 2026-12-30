import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const NO_WHISPER_ERROR =
  "No local Whisper binary found (install whisper-cli or whisper).";

const PY_FASTER_WHISPER = [
  "import sys",
  "from faster_whisper import WhisperModel",
  "audio_path = sys.argv[1]",
  "lang = None if sys.argv[2] == 'auto' else sys.argv[2]",
  "model = WhisperModel('base', compute_type='int8')",
  "segments, _ = model.transcribe(audio_path, language=lang)",
  "sys.stdout.write(' '.join(s.text.strip() for s in segments if s.text.strip()))",
].join("\n");

function extForContentType(contentType) {
  const raw = String(contentType || "")
    .toLowerCase()
    .split(";")[0]
    .trim();
  if (raw.includes("ogg") || raw.includes("opus")) return ".ogg";
  if (raw.includes("wav") || raw.includes("wave")) return ".wav";
  if (raw.includes("mp4")) return ".mp4";
  if (raw.includes("m4a") || raw.includes("aac")) return ".m4a";
  return ".webm";
}

function sanitizeLang(lang) {
  const part = String(lang || "")
    .trim()
    .split(/[-_]/)[0]
    .toLowerCase();
  return /^[a-z]{2}$/.test(part) ? part : "auto";
}

async function findOnPath(name) {
  const pathEnv = process.env.PATH || process.env.Path || "";
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const isWin = process.platform === "win32";
  // Only native executables can run with shell: false on Windows.
  const exts = isWin
    ? (process.env.PATHEXT || ".EXE;.COM")
        .split(";")
        .map((e) => e.toLowerCase())
        .filter((e) => e === ".exe" || e === ".com")
    : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        const st = await fs.promises.stat(candidate);
        if (!st.isFile()) continue;
        if (!isWin) await fs.promises.access(candidate, fs.constants.X_OK);
        return candidate;
      } catch {}
    }
  }
  return null;
}

function hasFasterWhisper(pythonBin) {
  return new Promise((resolve) => {
    execFile(
      pythonBin,
      ["-c", "import faster_whisper"],
      {
        timeout: 5000,
        windowsHide: true,
        shell: false,
      },
      (err) => resolve(!err),
    );
  });
}

async function modelFile() {
  const model = process.env.MIDAS_WHISPER_MODEL;
  if (!model) return null;
  try {
    await fs.promises.access(model);
    return model;
  } catch {
    return null;
  }
}

async function detectEngine() {
  const [cppBin, cliBin, model] = await Promise.all([
    findOnPath("whisper-cli").then((b) => b || findOnPath("whisper-cpp")),
    findOnPath("whisper"),
    modelFile(),
  ]);
  if (cppBin && model) return { kind: "cpp", bin: cppBin };
  if (cliBin) return { kind: "whisper", bin: cliBin };
  for (const name of ["python3", "python"]) {
    const pyBin = await findOnPath(name);
    if (pyBin && (await hasFasterWhisper(pyBin)))
      return { kind: "faster_whisper", bin: pyBin };
  }
  // Surface whisper-cli/cpp even without a model so transcribe() returns an actionable error.
  if (cppBin) return { kind: "cpp", bin: cppBin };
  return null;
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      {
        timeout: TIMEOUT_MS,
        windowsHide: true,
        shell: false,
        maxBuffer: 4 * 1024 * 1024,
        encoding: "utf8",
      },
      (err, stdout) => {
        if (err) return reject(err);
        resolve(stdout || "");
      },
    );
  });
}

async function readFirstTxt(dir, baseName) {
  const preferred = path.join(dir, baseName + ".txt");
  try {
    return await fs.promises.readFile(preferred, "utf8");
  } catch {}
  const entries = await fs.promises.readdir(dir);
  const first = entries.find((f) => f.endsWith(".txt"));
  return first ? fs.promises.readFile(path.join(dir, first), "utf8") : "";
}

export function createTranscriber() {
  let cached;
  let pending;
  function detect() {
    if (cached !== undefined) return Promise.resolve(cached);
    pending ??= detectEngine().then((res) => {
      cached = res;
      return res;
    });
    return pending;
  }

  return {
    available() {
      return Boolean(cached);
    },

    async transcribe(buffer, contentType, lang) {
      let data = buffer;
      if (data instanceof Uint8Array && !Buffer.isBuffer(data))
        data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      if (!Buffer.isBuffer(data)) return { error: "Invalid audio buffer." };
      if (data.length === 0) return { error: "Audio buffer is empty." };
      if (data.length > MAX_AUDIO_BYTES)
        return { error: "Audio exceeds 10 MB limit." };

      const engine = await detect();
      if (!engine) return { error: NO_WHISPER_ERROR };

      const language = sanitizeLang(lang);
      const ext = extForContentType(contentType);
      const tmpDir = await fs.promises.mkdtemp(
        path.join(os.tmpdir(), "midas-whisper-"),
      );
      const audioPath = path.join(tmpDir, "audio" + ext);

      try {
        await fs.promises.writeFile(audioPath, data);

        if (engine.kind === "cpp") {
          const model = await modelFile();
          if (!model)
            return {
              error:
                "whisper-cli requires MIDAS_WHISPER_MODEL set to an existing model file.",
            };
          const outBase = path.join(tmpDir, "out");
          const stdout = await run(engine.bin, [
            "-m",
            model,
            "-f",
            audioPath,
            "-l",
            language,
            "-nt",
            "-otxt",
            "-of",
            outBase,
          ]);
          let txt = stdout;
          try {
            txt = await fs.promises.readFile(outBase + ".txt", "utf8");
          } catch {}
          return { text: txt.trim() };
        }

        if (engine.kind === "whisper") {
          const args = [
            "--output_format",
            "txt",
            "--output_dir",
            tmpDir,
            ...(language !== "auto" ? ["--language", language] : []),
            audioPath,
          ];
          await run(engine.bin, args);
          return { text: (await readFirstTxt(tmpDir, "audio")).trim() };
        }

        const stdout = await run(engine.bin, [
          "-c",
          PY_FASTER_WHISPER,
          audioPath,
          language,
        ]);
        return { text: stdout.trim() };
      } catch (err) {
        const msg = err?.killed
          ? "Transcription timed out."
          : err?.message || "Transcription failed.";
        return { error: msg };
      } finally {
        await fs.promises
          .rm(tmpDir, { recursive: true, force: true })
          .catch(() => {});
      }
    },
  };
}
