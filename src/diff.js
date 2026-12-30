import fs from "node:fs";
import { execFileSync } from "node:child_process";

const nullDev = process.platform === "win32" ? "NUL" : "/dev/null";
function pureDiff(label, before, after, maxBytes = 0) {
  const readLines = (file) => {
    let buf;
    if (maxBytes > 0 && (before === undefined || after === undefined)) {
      const cap = maxBytes + 4096;
      const st = fs.statSync(file);
      if (st.size > cap) {
        buf = Buffer.allocUnsafe(cap);
        const fd = fs.openSync(file, "r");
        try {
          const n = fs.readSync(fd, buf, 0, cap, 0);
          buf = buf.subarray(0, n);
        } finally {
          fs.closeSync(fd);
        }
      } else {
        buf = fs.readFileSync(file);
      }
    } else {
      buf = fs.readFileSync(file);
    }
    if (buf.includes(0)) return null;
    if (!buf.length) return [];
    const text = buf.toString("utf8");
    const lines = text.split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    return lines;
  };
  const oldLines = before === undefined ? [] : readLines(before);
  const newLines = after === undefined ? [] : readLines(after);
  if (oldLines === null || newLines === null)
    return "Binary file changed: " + label + "\n";
  // Trim unchanged prefix/suffix when comparing two files so small edits stay compact.
  let start = 0;
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    start < oldEnd &&
    start < newEnd &&
    oldLines[start] === newLines[start]
  )
    start++;
  while (
    oldEnd > start &&
    newEnd > start &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }
  const ctxStart = Math.max(0, start - 3);
  const ctxOldEnd = Math.min(oldLines.length, oldEnd + 3);
  const ctxNewEnd = Math.min(newLines.length, newEnd + 3);
  const oldCount = ctxOldEnd - ctxStart;
  const newCount = ctxNewEnd - ctxStart;
  const oldPos = oldLines.length ? ctxStart + 1 : 0;
  const newPos = newLines.length ? ctxStart + 1 : 0;
  const body = [];
  for (let i = ctxStart; i < start; i++) body.push(" " + oldLines[i]);
  for (let i = start; i < oldEnd; i++) body.push("-" + oldLines[i]);
  for (let i = start; i < newEnd; i++) body.push("+" + newLines[i]);
  for (let i = oldEnd; i < ctxOldEnd; i++) body.push(" " + oldLines[i]);
  const header =
    "diff --git a/" +
    label +
    " b/" +
    label +
    "\n--- " +
    (before === undefined ? "/dev/null" : "a/" + label) +
    "\n+++ " +
    (after === undefined ? "/dev/null" : "b/" + label) +
    "\n@@ -" +
    oldPos +
    "," +
    oldCount +
    " +" +
    newPos +
    "," +
    newCount +
    " @@\n";
  return header + (body.length ? body.join("\n") + "\n" : "");
}

// Unified diff of one file. An undefined path means that side does not exist.
export function diffFile(key, before, after, maxBytes = 0) {
  const label = key.replaceAll("\\", "/");
  // Pure additions and deletions need no git subprocess spawn.
  if (before === undefined || after === undefined)
    return pureDiff(label, before, after, maxBytes);
  const origPath = before ?? nullDev;
  const draftPath = after ?? nullDev;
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
        .filter(
          (line, idx) => !(header && line.startsWith("index ") && idx > 0),
        )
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
    return pureDiff(label, before, after);
  }
}

// Joins diffs up to a size, cut at a line end (with optional per-file cap).
export function joinDiffs(pieces, maxBytes, perFileMax = 0) {
  let out = "",
    outBytes = 0;
  for (let piece of pieces) {
    if (perFileMax > 0 && Buffer.byteLength(piece, "utf8") > perFileMax) {
      let cut = Buffer.from(piece, "utf8")
        .subarray(0, perFileMax)
        .toString("utf8");
      const nl = cut.lastIndexOf("\n");
      if (nl > 0) cut = cut.slice(0, nl + 1);
      piece = cut + "... (file diff truncated at " + perFileMax + " bytes)\n";
    }
    const pieceBytes = Buffer.byteLength(piece, "utf8");
    if (outBytes + pieceBytes <= maxBytes) {
      out += piece;
      outBytes += pieceBytes;
      continue;
    }
    const room = maxBytes - outBytes;
    if (room > 0) {
      let slice = Buffer.from(piece, "utf8").subarray(0, room).toString("utf8");
      const nl = slice.lastIndexOf("\n");
      if (nl > 0) slice = slice.slice(0, nl + 1);
      out += slice;
    }
    return out + "\n... (diff truncated at " + maxBytes + " bytes)\n";
  }
  return out;
}
