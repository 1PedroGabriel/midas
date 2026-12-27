import fs from "node:fs";
import { basename, dirname, join } from "node:path";

export const slash = (path) => path.replaceAll("\\", "/");
export const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const midasPackage = (dir) => {
  try {
    return JSON.parse(read(join(dir, "package.json"))).name === "midas-ui";
  } catch {}
};
const midasToolNames = new Set([
  "open_design",
  "get_selection",
  "get_pending_requests",
  "get_diagnostics",
  "wait_for_request",
  "send_feedback",
  "finish_request",
  "review_design",
  "close_design",
  "apply_design",
]);
export const isValidMidasTools = (tools) =>
  tools &&
  typeof tools === "object" &&
  !Array.isArray(tools) &&
  Object.entries(tools).every(
    ([k, v]) =>
      midasToolNames.has(k) &&
      v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.keys(v).length === 1 &&
      (v.approval_mode === "approve" || v.approval_mode === "prompt"),
  );
// Codex asks before apply_design only.
export const approvals = [...midasToolNames]
  .map(
    (tool) =>
      "tools." +
      tool +
      '.approval_mode = "' +
      (tool === "apply_design" ? "prompt" : "approve") +
      '"\n',
  )
  .join("");
// The runtime a managed entry runs.
export const managedRuntime = (found) =>
  found.args?.find((w) => slash(w).includes("/.midas/runtime/")) ||
  found.args?.[0];
// Entries that run Midas: this installer's runtime ("managed"), npx or npm exec
// midas-ui serve ("npx": claude mcp add, Cursor deeplinks, generic JSON) and
// node <midas-ui>/cli.js serve ("node"). Anything else belongs to the user.
export function form(entry, isToml = false) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
  const { type = "stdio", command, args = [], env = {}, tools } = entry;
  const words = [command, ...(Array.isArray(args) ? args : [null])];
  if (
    type !== "stdio" ||
    (tools !== undefined && (!isToml || !isValidMidasTools(tools))) ||
    !env ||
    typeof env !== "object" ||
    Array.isArray(env) ||
    !words.every((w) => typeof w === "string")
  )
    return;
  const bin = (w = "") =>
    w
      .split(/[\\/]/)
      .pop()
      .toLowerCase()
      .replace(/\.(cmd|exe)$/, "");
  if (bin(words[0]) === "cmd" && /^\/c$/i.test(words[1] || ""))
    words.splice(0, 2);
  const [exe, ...rest] = [bin(words[0]), ...words.slice(1)];
  if (
    exe === "node" &&
    rest.length === 1 &&
    slash(rest[0]).includes("/.midas/runtime/")
  )
    return "managed";
  if (
    exe === "node" &&
    rest[1] === "serve" &&
    rest.length === 2 &&
    basename(rest[0]) === "cli.js" &&
    (/\/node_modules\/midas-ui\/cli\.js$/.test(slash(rest[0])) ||
      midasPackage(dirname(rest[0])))
  )
    return "node";
  const npm = exe === "npm" && ["exec", "x"].includes(rest[0]);
  if (exe !== "npx" && !npm) return;
  const spec = rest
    .slice(npm ? 1 : 0)
    .filter((w) => !/^(-y|--yes|-q|--quiet|--)$/.test(w));
  if (
    spec.length === 2 &&
    /^midas-ui(@[\w.^~<>=*-]+)?$/.test(spec[0]) &&
    spec[1] === "serve"
  )
    return "npx";
}
// Removes a hand-written [mcp_servers.<key>] table, its subtables, or inline keys.
export function strip(text, key) {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const quotedKey = String.raw`(?:"${esc}"|'${esc}'|${esc})`;
  const tableRe = new RegExp(
    String.raw`^[ \t]*\[[ \t]*mcp_servers[ \t]*\.[ \t]*${quotedKey}[ \t]*(?:\.[^\]]*)?\][ \t]*(?:#[^\r\n]*)?\r?\n?$`,
  );
  const mcpServersRe =
    /^[ \t]*\[[ \t]*mcp_servers[ \t]*\][ \t]*(?:#[^\r\n]*)?\r?\n?$/;
  const anyHeaderRe = /^[ \t]*\[/;
  const inlineKeyRe = new RegExp(
    String.raw`^[ \t]*${quotedKey}(?:[ \t]*\.[ \t]*[^\s=]+)*[ \t]*=`,
  );
  const topKeyRe = new RegExp(
    String.raw`^[ \t]*mcp_servers[ \t]*\.[ \t]*${quotedKey}(?:[ \t]*\.[ \t]*[^\s=]+)*[ \t]*=`,
  );
  const startMarkerRe = /^[ \t]*# Midas managed[ \t]*\r?\n?$/;
  const endMarkerRe = /^[ \t]*# End Midas[ \t]*\r?\n?$/;
  const lines = text.match(/[^\r\n]*(?:\r?\n|$)/g) || [];
  const out = [];
  // Comments after the table's last key may belong to what follows, so they stay.
  let held = [];
  let quote = null,
    section = "",
    skippingTable = false,
    skippingAssign = false,
    expectEnd = false,
    depth = 0;
  const popMarker = () => {
    expectEnd = true;
    if (out.length && startMarkerRe.test(out.at(-1))) out.pop();
    else if (
      out.length >= 2 &&
      mcpServersRe.test(out.at(-1)) &&
      startMarkerRe.test(out.at(-2))
    )
      out.splice(out.length - 2, 1);
  };
  const scanLine = (line) => {
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote) {
        if (quote === '"""' || quote === "'''") {
          if (line.startsWith(quote, i)) {
            quote = null;
            i += 2;
          } else if (quote === '"""' && c === "\\") i++;
        } else if (c === quote) {
          quote = null;
        } else if (quote === '"' && c === "\\") i++;
        continue;
      }
      if (c === "#") break;
      if (line.startsWith('"""', i) || line.startsWith("'''", i)) {
        quote = line.slice(i, i + 3);
        i += 2;
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") depth = Math.max(0, depth - 1);
    }
  };
  for (const line of lines) {
    if (!line) continue;
    const wasMulti = Boolean(quote);
    if (!wasMulti) {
      if (skippingAssign) {
        scanLine(line);
        if (!quote && depth === 0) skippingAssign = false;
        continue;
      }
      if (expectEnd) {
        expectEnd = false;
        if (endMarkerRe.test(line)) continue;
      }
      if (anyHeaderRe.test(line)) {
        out.push(...held);
        held = [];
        skippingTable = tableRe.test(line);
        if (skippingTable) {
          popMarker();
          section = "midas";
          scanLine(line);
          continue;
        }
        section = mcpServersRe.test(line) ? "mcp_servers" : "other";
      } else if (skippingTable) {
        if (/^[ \t]*(#.*)?\r?\n?$/.test(line)) {
          if (!endMarkerRe.test(line)) held.push(line);
        } else held = [];
        scanLine(line);
        continue;
      } else if (
        (section === "mcp_servers" && inlineKeyRe.test(line)) ||
        (section === "" && topKeyRe.test(line))
      ) {
        popMarker();
        depth = 0;
        scanLine(line);
        if (quote || depth > 0) skippingAssign = true;
        continue;
      }
    }
    scanLine(line);
    if (skippingTable || skippingAssign) continue;
    out.push(line);
  }
  return [...out, ...held].join("");
}
