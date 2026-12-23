import fs from "node:fs";
import {
  join,
  delimiter,
  dirname,
  resolve,
  isAbsolute,
  basename,
} from "node:path";
import { homedir } from "node:os";
import { parse, modify, applyEdits } from "jsonc-parser";
import { parse as toml, stringify } from "smol-toml";
import { isDeepStrictEqual as equal } from "node:util";
const project = process.argv.includes("--project");
const root = project ? process.cwd() : homedir(),
  cmd = process.argv[2] || "install",
  remove = cmd === "uninstall";
const name = "midas",
  runtime = join(import.meta.dirname, "server.js");
const server = { command: "node", args: [runtime] };
// wait_for_request blocks until the user sends something (see wait.js).
const toolTimeout = 3600;
const timeoutKey = (file) =>
  file.endsWith(".toml")
    ? "tool_timeout_sec"
    : basename(file) === "mcp_config.json" && "timeoutSeconds";
// The user's own keys stay, also a timeout that is long enough (negative means none).
function serverFor(file, found = {}) {
  const { command, args, tools, ...own } = found;
  const key = timeoutKey(file),
    long = own[key] < 0 || own[key] >= toolTimeout;
  return { ...own, ...server, ...(key && !long && { [key]: toolTimeout }) };
}
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
function claudeConfigDir() {
  const dir = process.env.CLAUDE_CONFIG_DIR;
  return dir && isAbsolute(dir) ? dir : undefined;
}
const targetsFor = (project) => {
  const root = project ? process.cwd() : homedir();
  const codexHome =
    !project && process.env.CODEX_HOME && isAbsolute(process.env.CODEX_HOME)
      ? process.env.CODEX_HOME
      : join(root, ".codex");
  const claudeHome = !project && claudeConfigDir();
  return {
    codex: [join(codexHome, "config.toml"), join(root, ".agents")],
    claude: [
      join(claudeHome || root, project ? ".mcp.json" : ".claude.json"),
      claudeHome || join(root, ".claude"),
    ],
    cursor: [join(root, ".cursor", "mcp.json"), join(root, ".cursor")],
    agy: project
      ? [join(root, ".agents", "mcp_config.json"), join(root, ".agents")]
      : [
          join(root, ".gemini", "config", "mcp_config.json"),
          join(root, ".gemini", "config"),
        ],
  };
};
const targets = targetsFor(project);
const detected = Object.keys(targets).filter(
  (a) =>
    fs.existsSync(targets[a][0]) ||
    fs.existsSync(
      dirname(targets[a][0]) === root ? targets[a][1] : dirname(targets[a][0]),
    ) ||
    (process.env.PATH || "")
      .split(delimiter)
      .some((dir) =>
        ["", ".cmd", ".exe", ".ps1"].some((ext) =>
          fs.existsSync(join(dir, a + ext)),
        ),
      ),
);
const requested = process.argv.slice(3).filter((arg) => arg !== "--project");
const agents = requested.length
  ? [...new Set(requested)]
  : project
    ? Object.keys(targets)
    : detected;
if (!agents.length)
  throw Error(
    "No client detected. Specify a client, for example: npx -y midas-ui install codex",
  );
const rerun = `npx -y midas-ui ${cmd} ${agents.join(" ")}${project ? " --project" : ""}`;
const configs = agents.map((a) => targets[a][0]);
const skillDirs = [...new Set(agents.map((a) => targets[a][1]))];
const packageRoot = dirname(import.meta.dirname);
const skill = read(join(packageRoot, "skills", name, "SKILL.md"));
// Managed entries run <runtime>/src/server.js.
const runtimeRoot = (entry) => dirname(dirname(entry));
const runtimes = dirname(packageRoot);
const slash = (path) => path.replaceAll("\\", "/");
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
const isValidMidasTools = (tools) =>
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
// Entries that run Midas: this installer's runtime ("managed"), npx or npm exec
// midas-ui serve ("npx": claude mcp add, Cursor deeplinks, generic JSON) and
// node <midas-ui>/cli.js serve ("node"). Anything else belongs to the user.
function form(entry, isToml = false) {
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
const foreign = (file, key) =>
  Error(
    `${file} has a "${key}" MCP entry that does not run Midas. Rename or remove it, then run: ${rerun}`,
  );
// Removes a hand-written [mcp_servers.<key>] table, its subtables, or inline keys.
function strip(text, key) {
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
const doctor = cmd === "doctor";
const plans = [];
const agentErrors = new Map();
const fileErrors = new Map();
for (const a of agents) {
  const [configFile, skillDir] = targets[a];
  const checkDirs = [
    dirname(configFile),
    skillDir,
    join(skillDir, "skills"),
    join(skillDir, "skills", name),
    join(skillDir, "skills", name, "SKILL.md"),
    configFile,
    ...(a === "agy" && !project ? [dirname(skillDir)] : []),
  ];
  for (const path of new Set(checkDirs)) {
    if (fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
      const err = Error(
        `Refusing to follow symlink ${path}. Replace it with a real ${path === configFile || path.endsWith("SKILL.md") ? "file" : "folder"}, then run: ${rerun}`,
      );
      if (!doctor) throw err;
      if (!agentErrors.has(a)) agentErrors.set(a, err.message);
      break;
    }
  }
}
const marker = "# Midas managed";
const approvals = [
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
]
  .map(
    (tool) =>
      "tools." +
      tool +
      '.approval_mode = "' +
      (tool === "apply_design" ? "prompt" : "approve") +
      '"\n',
  )
  .join("");
// Keys the user added to the entry, as lines of the managed table.
const own = (values, prefix = "") =>
  Object.entries(values)
    .map(([k, v]) => {
      const key = prefix + (/^[\w-]+$/.test(k) ? k : JSON.stringify(k));
      return v && v.constructor === Object
        ? own(v, key + ".")
        : key + stringify({ k: v }).trim().slice(1) + "\n";
    })
    .join("");
const block = ({ command, args, ...rest }) =>
  marker +
  '\n[mcp_servers.midas]\ncommand = "node"\nargs = [' +
  JSON.stringify(runtime) +
  "]\n" +
  own(rest) +
  approvals +
  "# End Midas\n";
const priorRuntimes = new Map();
const entries = new Map();
for (const file of configs) {
  const old = read(file);
  if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()) {
    const err = Error(
      `Refusing to follow symlink ${file}. Replace it with a real file, then run: ${rerun}`,
    );
    if (!doctor) throw err;
    fileErrors.set(file, err.message);
    continue;
  }
  let next = old;
  if (file.endsWith("toml")) {
    try {
      toml(old);
    } catch (e) {
      const err = Error(
        `Cannot parse ${file} (${e.message.split("\n")[0]}). Fix the file, then run: ${rerun}`,
      );
      if (!doctor) throw err;
      fileErrors.set(file, err.message);
      continue;
    }
    const found = toml(next).mcp_servers?.[name];
    const re =
      /# Midas managed\r?\n\[mcp_servers\.midas\]\r?\ncommand = "node"\r?\nargs = \[.*\]\r?\n(?:tool_timeout_sec = -?\d+\r?\n)?(?:tools\.\w+\.approval_mode = "(?:approve|prompt)"\r?\n)*# End Midas\r?\n/;
    const marked =
      found &&
      re.test(next) &&
      found.command === "node" &&
      found.args?.length === 1 &&
      isValidMidasTools(found.tools ?? {}) &&
      Object.keys(found).every((k) =>
        ["command", "args", "tool_timeout_sec", "tools"].includes(k),
      );
    const kind = marked ? "managed" : form(found, true);
    if (found !== undefined && !kind) {
      const err = foreign(file, name);
      if (!doctor) throw err;
      fileErrors.set(file, err.message);
      continue;
    }
    if (found !== undefined) entries.set(file, [kind, found]);
    if (kind === "managed")
      priorRuntimes.set(
        file,
        found.args?.find((w) => slash(w).includes("/.midas/runtime/")) ||
          found.args?.[0],
      );
    const wanted = serverFor(file, found);
    if (
      !remove &&
      found &&
      equal({ ...found }, { ...wanted, tools: toml(approvals).tools })
    )
      continue;
    if (found && !marked) {
      next = strip(next, name);
      if (toml(next).mcp_servers?.[name] !== undefined) {
        const err = foreign(file, name);
        if (!doctor) throw err;
        fileErrors.set(file, err.message);
        continue;
      }
    }
    next = marked
      ? next.replace(re, () => (remove ? "" : block(wanted)))
      : remove
        ? next
        : next + (next && !next.endsWith("\n") ? "\n" : "") + block(wanted);
    toml(next);
  } else {
    const errors = [],
      data = parse(old || "{}", errors, { allowTrailingComma: true });
    if (
      errors.length ||
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      (data.mcpServers !== undefined &&
        (!data.mcpServers ||
          typeof data.mcpServers !== "object" ||
          Array.isArray(data.mcpServers)))
    ) {
      const err = Error(
        `Cannot parse ${file} as an MCP configuration. Fix the file, then run: ${rerun}`,
      );
      if (!doctor) throw err;
      fileErrors.set(file, err.message);
      continue;
    }
    const found = data.mcpServers?.[name];
    const kind = form(found);
    if (found !== undefined && !kind) {
      const err = foreign(file, name);
      if (!doctor) throw err;
      fileErrors.set(file, err.message);
      continue;
    }
    if (found !== undefined) entries.set(file, [kind, found]);
    if (kind === "managed")
      priorRuntimes.set(
        file,
        found.args?.find((w) => slash(w).includes("/.midas/runtime/")) ||
          found.args?.[0],
      );
    const wanted = serverFor(file, found);
    if (remove ? found : !equal(found, wanted))
      next = applyEdits(
        next || "{}",
        modify(
          next || "{}",
          ["mcpServers", name],
          remove ? undefined : wanted,
          {
            formattingOptions: { insertSpaces: true, tabSize: 2 },
          },
        ),
      );
    if (!remove && !equal(parse(next).mcpServers[name], wanted)) {
      const err = Error("Validation failed " + file);
      if (!doctor) throw err;
      fileErrors.set(file, err.message);
      continue;
    }
    // Uninstall leaves no empty container: a file holding only "mcpServers": {} goes.
    if (
      remove &&
      old !== next &&
      !Object.keys(parse(next).mcpServers).length &&
      applyEdits(next, modify(next, ["mcpServers"], undefined, {})).replace(
        /\s/g,
        "",
      ) === "{}"
    )
      next = null;
  }
  if (old !== next) plans.push([file, next, old]);
}
const managedRuntimeArg = (found) =>
  found.args?.find((w) => slash(w).includes("/.midas/runtime/")) ||
  found.args?.[0];
const readEntry = (file) => {
  try {
    if (
      !fs.existsSync(file) ||
      fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()
    )
      return;
    const text = read(file);
    if (!text) return;
    const isToml = file.endsWith(".toml");
    let found;
    if (isToml) found = toml(text).mcp_servers?.[name];
    else {
      const errors = [];
      const data = parse(text, errors, { allowTrailingComma: true });
      if (
        errors.length ||
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
      )
        return;
      found = data.mcpServers?.[name];
    }
    return [form(found, isToml), found];
  } catch {}
};
const readPriorRuntime = (file) => {
  if (priorRuntimes.has(file)) return priorRuntimes.get(file);
  const [kind, found] = readEntry(file) || [];
  if (kind === "managed") return managedRuntimeArg(found);
};
for (const dir of skillDirs) {
  const file = join(dir, "skills", name, "SKILL.md"),
    old = read(file);
  // Codex and Antigravity share a project's skill folder: keep it while one still uses it.
  if (
    remove &&
    Object.keys(targets).some(
      (a) =>
        !agents.includes(a) &&
        targets[a][1] === dir &&
        readEntry(targets[a][0])?.[0],
    )
  )
    continue;
  if (old && old !== skill) {
    // An older skill is ours only when it matches the runtime an agent sharing this skillDir ran before.
    const managed = Object.keys(targets).some((a) => {
      const [config, skillDir] = targets[a];
      if (skillDir !== dir) return false;
      const entry = readPriorRuntime(config);
      return (
        typeof entry === "string" &&
        dirname(runtimeRoot(resolve(entry))) === runtimes &&
        old === read(join(runtimeRoot(entry), "skills", name, "SKILL.md"))
      );
    });
    if (!managed) {
      const err = Error(
        `${file} differs from the Midas skill. Delete it to accept the current version, then run: ${rerun}`,
      );
      if (!doctor) throw err;
      fileErrors.set(file, err.message);
      continue;
    }
  }
  if (remove ? old : old !== skill)
    plans.push([file, remove ? null : skill, old]);
}
if (cmd === "doctor") {
  let problems = 0;
  const say = (level, agent, text) => {
    if (level === "FAIL") problems++;
    console.log(`${level.padEnd(4)} ${agent}: ${text}`);
  };
  const stale = (file) => plans.some(([path]) => path === file);
  const plugin = !project && agents.includes("claude") && claudePlugin();
  for (const a of agents) {
    const [file, dir] = targets[a];
    if (agentErrors.has(a)) {
      say("FAIL", a, agentErrors.get(a));
      continue;
    }
    const fix = (c) =>
      `Fix: npx -y midas-ui ${c} ${a}${project ? " --project" : ""}`;
    const [kind, found] = entries.get(file) || [];
    const skillFile = join(dir, "skills", name, "SKILL.md");
    if (a === "claude" && plugin && !fileErrors.has(file)) {
      if (!kind) {
        say("ok", a, `provided by the ${plugin} plugin`);
        continue;
      }
      say(
        "WARN",
        a,
        `the ${plugin} plugin and ${file} both start Midas. Keep one: npx -y midas-ui uninstall claude, or /plugin uninstall ${plugin}`,
      );
    }
    if (fileErrors.has(file)) {
      say("FAIL", a, fileErrors.get(file));
    } else if (!kind)
      say("FAIL", a, `no midas entry in ${file}. ${fix("install")}`);
    else if (kind === "npx")
      say("ok", a, `npx entry in ${file} (fetches midas-ui at each start)`);
    else if (kind === "node") {
      const cli = found.args.find((w) => basename(w) === "cli.js");
      if (fs.existsSync(cli)) say("ok", a, `${file} runs ${cli}`);
      else say("FAIL", a, `${file} runs missing ${cli}. ${fix("install")}`);
    } else {
      const runtimeArg =
        found.args.find((w) => slash(w).includes("/.midas/runtime/")) ||
        found.args[0];
      if (!fs.existsSync(runtimeArg))
        say("FAIL", a, `${file} runs missing ${runtimeArg}. ${fix("update")}`);
      else if (
        file.endsWith(".toml")
          ? stale(file)
          : resolve(runtimeArg) !== resolve(runtime) ||
            // wait.js counts on this timeout.
            (timeoutKey(file) &&
              found[timeoutKey(file)] !==
                serverFor(file, found)[timeoutKey(file)])
      )
        say("FAIL", a, `outdated midas entry in ${file}. ${fix("update")}`);
      else say("ok", a, `managed entry in ${file}`);
    }
    if (fileErrors.has(skillFile)) {
      say("FAIL", a, fileErrors.get(skillFile));
      continue;
    }
    if (!stale(skillFile)) continue;
    if (kind === "npx" || kind === "node")
      say(
        "WARN",
        a,
        `no current skill at ${skillFile}, so /midas is unavailable. Optional ${fix("install")}`,
      );
    else
      say(
        "FAIL",
        a,
        `skill missing or outdated at ${skillFile}. ${fix(kind ? "update" : "install")}`,
      );
  }
  console.log(
    `Midas · doctor ${problems ? `found ${problems} problem${problems > 1 ? "s" : ""}` : "OK"} · ${project ? "project" : "user"} · ${agents.join(", ")}`,
  );
  if (problems) process.exitCode = 1;
} else {
  // Skills first: if a config then fails, its old entry still proves the skill is ours.
  const isSkill = ([file]) => basename(file) === "SKILL.md";
  plans.sort((a, b) => isSkill(b) - isSkill(a));
  for (const [file, content, previous] of plans) {
    if (read(file) !== previous)
      throw Error(
        `${file} changed while Midas was writing it. Run again: ${rerun}`,
      );
    if (content === null) fs.unlinkSync(file);
    else {
      fs.mkdirSync(dirname(file), { recursive: true });
      const tmp = file + ".midas-" + process.pid + ".tmp";
      fs.writeFileSync(tmp, content, { mode: 0o600, flag: "wx" });
      try {
        if (read(file) !== previous)
          throw Error(
            `${file} changed while Midas was writing it. Run again: ${rerun}`,
          );
        fs.renameSync(tmp, file);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    }
  }
  // Empty skill folders go; rmdir refuses non-empty ones. Symlinks were refused above.
  if (remove)
    for (const dir of skillDirs)
      try {
        fs.rmdirSync(join(dir, "skills", name));
      } catch {}
  const removed = cleanRuntimes();
  console.log(
    `Midas · ${cmd} OK · ${project ? "project" : "user"} · ${agents.join(", ")} · ${plans.length} changes${removed ? ` · removed ${removed} unused runtime${removed > 1 ? "s" : ""}` : ""}`,
  );
  if (cmd === "install" || cmd === "update") {
    console.log(
      'Restart your agent, open a web project and ask: "Open Midas and wait for visual edits."',
    );
  }
}
// Deletes versioned runtimes that no known config names, except the one running and
// any built in the last 7 days (an agent may still run it until restarted). Known
// configs: ~/.midas/installs.json, which lists every file install wrote, plus the
// user and current-folder ones. Only plain directories inside the two runtime bases.
function cleanRuntimes() {
  const registryFile = join(homedir(), ".midas", "installs.json");
  const visible = [false, true].flatMap((p) =>
    Object.values(targetsFor(p)).map(([file]) => file),
  );
  let raw, registry;
  try {
    raw = read(registryFile);
    // The first run after upgrading seeds the registry with the visible configs.
    registry = raw ? JSON.parse(raw) : visible;
    if (!registry.every((f) => typeof f === "string" && isAbsolute(f))) throw 0;
  } catch {
    console.warn(`Rebuilding unreadable ${registryFile}; old runtimes kept.`);
    registry = null;
  }
  const listed = new Set(registry || []);
  for (const file of configs) listed[remove ? "delete" : "add"](file);
  const refs = [],
    kept = [];
  let blocked = !registry;
  for (const file of new Set([...listed, ...visible])) {
    let text;
    try {
      text = read(file);
      const errors = [];
      if (file.endsWith(".toml")) toml(text);
      else if (text) parse(text, errors, { allowTrailingComma: true });
      if (errors.length) throw 0;
    } catch {
      if (!listed.has(file)) continue;
      console.warn(`Cannot read ${file}; old runtimes kept.`);
      blocked = true;
      kept.push(file);
      continue;
    }
    refs.push(text);
    if (
      listed.has(file) &&
      /[\\/]\.midas[\\/]+runtime[\\/]+[0-9a-f]{20}/.test(text)
    )
      kept.push(file);
  }
  const next = JSON.stringify(kept, null, 2) + "\n";
  const tmp = registryFile + "." + process.pid + ".tmp";
  try {
    if (next !== raw) {
      fs.mkdirSync(dirname(registryFile), { recursive: true });
      fs.writeFileSync(tmp, next, { flag: "wx" });
      fs.renameSync(tmp, registryFile);
    }
  } catch (e) {
    console.warn(
      `Cannot write ${registryFile} (${e.message}); old runtimes kept.`,
    );
    return 0;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  if (blocked) return 0;
  const recent = Date.now() - 7 * 24 * 3600 * 1000;
  let removed = 0;
  const base = join(homedir(), ".midas", "runtime");
  if (!fs.lstatSync(base, { throwIfNoEntry: false })?.isDirectory()) return 0;
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (
      !entry.isDirectory() ||
      !/^[0-9a-f]{20}$/.test(entry.name) ||
      entry.name === basename(packageRoot) ||
      refs.some((text) => text.includes(entry.name))
    )
      continue;
    const dir = join(base, entry.name);
    const built =
      fs.statSync(join(dir, "ready"), { throwIfNoEntry: false }) ||
      fs.lstatSync(dir);
    if (built.mtimeMs > recent) continue;
    try {
      fs.rmSync(dir, { recursive: true });
      removed++;
    } catch (e) {
      console.warn(`Could not remove unused runtime: ${e.message}`);
    }
  }
  return removed;
}
// Claude Code records plugins on disk; Codex, Cursor and AGY are not checked.
function claudePlugin() {
  const isSymlink = (p) => {
    try {
      return Boolean(
        fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink(),
      );
    } catch {
      return true;
    }
  };
  const readJson = (file) => {
    try {
      if (isSymlink(file)) return;
      const text = read(file);
      if (!text) return;
      const errors = [];
      const data = parse(text, errors, { allowTrailingComma: true });
      if (
        errors.length ||
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
      )
        return;
      return data;
    } catch {
      return;
    }
  };
  const claudeDir = claudeConfigDir() || join(homedir(), ".claude");
  const pluginsDir = join(claudeDir, "plugins");
  if (isSymlink(claudeDir) || isSymlink(pluginsDir)) return;
  const plugins = readJson(join(pluginsDir, "installed_plugins.json"))?.plugins;
  if (!plugins || typeof plugins !== "object" || Array.isArray(plugins)) return;
  const enabledData = readJson(
    join(claudeDir, "settings.json"),
  )?.enabledPlugins;
  const enabled =
    enabledData &&
    typeof enabledData === "object" &&
    !Array.isArray(enabledData)
      ? enabledData
      : {};
  return Object.keys(plugins).find((id) => {
    if (!id.startsWith(name + "@") || enabled[id] === false) return false;
    const v = plugins[id];
    return Array.isArray(v) ? v.length > 0 : Boolean(v);
  });
}
