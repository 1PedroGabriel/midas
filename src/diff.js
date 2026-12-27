import fs from "node:fs";
import { execFileSync } from "node:child_process";

const nullDev = process.platform === "win32" ? "NUL" : "/dev/null";
// Unified diff of one file. An undefined path means that side does not exist.
export function diffFile(key, before, after) {
  const origPath = before ?? nullDev;
  const draftPath = after ?? nullDev;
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

// Joins diffs up to a size, cut at a line end.
export function joinDiffs(pieces, maxBytes) {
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
      let slice = Buffer.from(piece, "utf8").subarray(0, room).toString("utf8");
      const nl = slice.lastIndexOf("\n");
      if (nl > 0) slice = slice.slice(0, nl + 1);
      out += slice;
    }
    return out + "\n... (diff truncated at " + maxBytes + " bytes)\n";
  }
  return out;
}
