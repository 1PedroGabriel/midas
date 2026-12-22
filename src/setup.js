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
import { parse as toml } from "smol-toml";
import { isDeepStrictEqual as equal } from "node:util";
const project = process.argv.includes("--project");
const root = project ? process.cwd() : homedir(),
  cmd = process.argv[2] || "install",
  remove = cmd === "uninstall";
const name = "midas",
  runtime = join(import.meta.dirname, "server.js");
const server = { command: "node", args: [runtime] };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const targetsFor = (project) => {
  const root = project ? process.cwd() : homedir();
  const codexHome =
    !project && process.env.CODEX_HOME && isAbsolute(process.env.CODEX_HOME)
      ? process.env.CODEX_HOME
      : join(root, ".codex");
  return {
    codex: [join(codexHome, "config.toml"), join(root, ".agents")],
    claude: [
      join(root, project ? ".mcp.json" : ".claude.json"),
      join(root, ".claude"),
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
// Runtimes before 0.3 kept server.js at the package root, later ones under src/.
const runtimeRoot = (entry) =>
  basename(dirname(entry)) === "src" ? dirname(dirname(entry)) : dirname(entry);
// Before 0.4 the product was "Open Designer". Its managed entries and skills are
// migrated: removed by install, update and uninstall when they match what it wrote.
const legacy = "open-designer";
const brands = [
  {
    key: legacy,
    label: "Open Designer",
    runtimes: join(homedir(), ".open-designer", "runtime"),
  },
  { key: name, label: "Midas", runtimes: dirname(packageRoot) },
];
const runtimeDir = (key) =>
  key === legacy ? "/.open-designer/runtime/" : "/.midas/runtime/";
const slash = (path) => path.replaceAll("\\", "/");
const midasPackage = (dir) => {
  try {
    return JSON.parse(read(join(dir, "package.json"))).name === "midas-ui";
  } catch {}
};
// Entries that run Midas: this installer's runtime ("managed"), npx or npm exec
// midas-ui serve ("npx": claude mcp add, Cursor deeplinks, generic JSON) and
// node <midas-ui>/cli.js serve ("node"). Anything else belongs to the user.
function form(entry, key) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;
  const {
    type = "stdio",
    command,
    args = [],
    env = {},
    tools,
    ...extra
  } = entry;
  const words = [command, ...(Array.isArray(args) ? args : [null])];
  if (
    type !== "stdio" ||
    Object.keys(extra).length ||
    !env ||
    typeof env !== "object" ||
    Object.keys(env).length ||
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
    slash(rest[0]).includes(runtimeDir(key))
  )
    return "managed";
  if (key !== name) return;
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
// Removes a hand-written [mcp_servers.<key>] table and its subtables.
function strip(text, key) {
  const header = new RegExp(
    String.raw`^[ \t]*\[[ \t]*mcp_servers[ \t]*\.[ \t]*"?${key}"?[ \t]*(\.[^\]\r\n]*)?\][^\r\n]*(\r?\n|$)`,
    "m",
  );
  for (let m; (m = header.exec(text));) {
    const after = text.slice(m.index + m[0].length);
    const end = after.search(/^[ \t]*\[/m);
    text = text.slice(0, m.index) + (end < 0 ? "" : after.slice(end));
  }
  return text;
}
const plans = [];
for (const dir of new Set([...skillDirs, ...configs.map((f) => dirname(f))])) {
  for (const path of [
    dir,
    join(dir, "skills"),
    ...brands.flatMap(({ key }) => [
      join(dir, "skills", key),
      join(dir, "skills", key, "SKILL.md"),
    ]),
  ]) {
    if (fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error(
        `Refusing to follow symlink ${path}. Replace it with a real folder, then run: ${rerun}`,
      );
  }
}
const marker = "# Midas managed";
const approvals = [
  "get_selection",
  "get_pending_requests",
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
const block =
  marker +
  '\n[mcp_servers.midas]\ncommand = "node"\nargs = [' +
  JSON.stringify(runtime) +
  "]\n" +
  approvals +
  "# End Midas\n";
const priorRuntimes = new Map();
const entries = new Map();
for (const file of configs) {
  const old = read(file);
  if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())
    throw Error(
      `Refusing to follow symlink ${file}. Replace it with a real file, then run: ${rerun}`,
    );
  let next = old;
  if (file.endsWith("toml")) {
    try {
      toml(old);
    } catch (e) {
      throw Error(
        `Cannot parse ${file} (${e.message.split("\n")[0]}). Fix the file, then run: ${rerun}`,
      );
    }
    for (const { key, label } of brands) {
      const found = toml(next).mcp_servers?.[key];
      const re = new RegExp(
        String.raw`# ${label} managed\r?\n\[mcp_servers\.${key}\]\r?\ncommand = "node"\r?\nargs = \[.*\]\r?\n(?:tools\.\w+\.approval_mode = "(?:approve|prompt)"\r?\n)*# End ${label}\r?\n`,
      );
      const marked =
        found &&
        re.test(next) &&
        equal(
          { ...found },
          {
            command: "node",
            args: [found.args?.[0]],
            ...(found.tools && { tools: toml(approvals).tools }),
          },
        );
      const kind = marked ? "managed" : form(found, key);
      if (found !== undefined && !kind) throw foreign(file, key);
      if (found !== undefined) entries.set(key + " " + file, [kind, found]);
      if (kind === "managed")
        priorRuntimes.set(key + " " + file, found.args?.[0]);
      const drop = remove || key === legacy;
      if (found && !marked) {
        next = strip(next, key);
        if (toml(next).mcp_servers?.[key] !== undefined)
          throw foreign(file, key);
      }
      next = marked
        ? next.replace(re, () => (drop ? "" : block))
        : drop
          ? next
          : next + (next && !next.endsWith("\n") ? "\n" : "") + block;
    }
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
    )
      throw Error(
        `Cannot parse ${file} as an MCP configuration. Fix the file, then run: ${rerun}`,
      );
    for (const { key } of brands) {
      const found = data.mcpServers?.[key];
      const kind = form(found, key);
      if (found !== undefined && !kind) throw foreign(file, key);
      if (found !== undefined) entries.set(key + " " + file, [kind, found]);
      if (kind === "managed")
        priorRuntimes.set(key + " " + file, found.args?.[0]);
      const drop = remove || key === legacy;
      if ((drop && !found) || (!drop && equal(found, server))) continue;
      next = applyEdits(
        next || "{}",
        modify(next || "{}", ["mcpServers", key], drop ? undefined : server, {
          formattingOptions: { insertSpaces: true, tabSize: 2 },
        }),
      );
    }
    if (!remove && !equal(parse(next).mcpServers[name], server))
      throw Error("Validation failed " + file);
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
for (const dir of skillDirs) {
  for (const { key, runtimes } of brands) {
    const file = join(dir, "skills", key, "SKILL.md"),
      old = read(file),
      drop = remove || key === legacy;
    if (old && (key === legacy || old !== skill)) {
      const managed = agents.some((a) => {
        const [config, skillDir] = targets[a];
        const entry = priorRuntimes.get(key + " " + config);
        return (
          skillDir === dir &&
          typeof entry === "string" &&
          dirname(runtimeRoot(resolve(entry))) === runtimes &&
          old === read(join(runtimeRoot(entry), "skills", key, "SKILL.md"))
        );
      });
      if (!managed && key === legacy) {
        // A legacy skill we cannot prove is ours stays; it must not block the new install.
        console.warn("Leaving legacy skill " + file);
        continue;
      }
      if (!managed)
        throw Error(
          `${file} differs from the Midas skill. Delete it to accept the current version, then run: ${rerun}`,
        );
    }
    if (drop ? old : old !== skill)
      plans.push([file, drop ? null : skill, old]);
  }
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
    const fix = (c) =>
      `Fix: npx -y midas-ui ${c} ${a}${project ? " --project" : ""}`;
    const [kind, found] = entries.get(name + " " + file) || [];
    const skillFile = join(dir, "skills", name, "SKILL.md");
    if (a === "claude" && plugin) {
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
    if (entries.has(legacy + " " + file))
      say("FAIL", a, `old open-designer entry in ${file}. ${fix("update")}`);
    if (!kind) say("FAIL", a, `no midas entry in ${file}. ${fix("install")}`);
    else if (kind === "npx")
      say("ok", a, `npx entry in ${file} (fetches midas-ui at each start)`);
    else if (kind === "node") {
      const cli = found.args.find((w) => basename(w) === "cli.js");
      if (fs.existsSync(cli)) say("ok", a, `${file} runs ${cli}`);
      else say("FAIL", a, `${file} runs missing ${cli}. ${fix("install")}`);
    } else if (!fs.existsSync(found.args[0]))
      say("FAIL", a, `${file} runs missing ${found.args[0]}. ${fix("update")}`);
    else if (stale(file))
      say("FAIL", a, `outdated midas entry in ${file}. ${fix("update")}`);
    else say("ok", a, `managed entry in ${file}`);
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
      for (const { key } of brands)
        try {
          fs.rmdirSync(join(dir, "skills", key));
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
      /[\\/]\.(midas|open-designer)[\\/]+runtime[\\/]+[0-9a-f]{20}/.test(text)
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
  for (const base of [
    join(homedir(), ".midas", "runtime"),
    join(homedir(), ".open-designer", "runtime"),
  ]) {
    if (!fs.lstatSync(base, { throwIfNoEntry: false })?.isDirectory()) continue;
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
  }
  return removed;
}
// Claude Code records plugins on disk; Codex, Cursor and AGY are not checked.
function claudePlugin() {
  const plugins = parse(
    read(join(homedir(), ".claude", "plugins", "installed_plugins.json")),
  )?.plugins;
  const enabled =
    parse(read(join(homedir(), ".claude", "settings.json")))?.enabledPlugins ||
    {};
  return Object.keys(plugins || {}).find(
    (id) => id.startsWith(name + "@") && enabled[id] !== false,
  );
}
