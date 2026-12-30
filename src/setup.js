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
import {
  approvals,
  form,
  isValidMidasTools,
  managedRuntime,
  read,
  strip,
} from "./mcp-entry.js";
import { cleanRuntimes } from "./runtimes.js";
const project = process.argv.includes("--project");
const root = project ? process.cwd() : homedir(),
  cmd = process.argv[2] || "install",
  remove = cmd === "uninstall";
const packageRoot = dirname(import.meta.dirname);
const runtimeDir =
  process.env.MIDAS_RUNTIME_ROOT !== undefined
    ? process.env.MIDAS_RUNTIME_ROOT
    : packageRoot;
const name = "midas",
  runtime = join(runtimeDir || packageRoot, "src", "server.js");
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
const requested = process.argv.slice(3).filter((arg) => arg !== "--project");
const detectAgents = () => {
  const pathDirs = [
    ...new Set((process.env.PATH || "").split(delimiter).filter(Boolean)),
  ];
  const exts =
    process.platform === "win32" ? [".exe", ".cmd", ".ps1", ""] : [""];
  return Object.keys(targets).filter(
    (a) =>
      fs.existsSync(targets[a][0]) ||
      fs.existsSync(
        dirname(targets[a][0]) === root
          ? targets[a][1]
          : dirname(targets[a][0]),
      ) ||
      pathDirs.some((dir) =>
        exts.some((ext) => fs.existsSync(join(dir, a + ext))),
      ),
  );
};
const agents = requested.length
  ? [...new Set(requested)]
  : project
    ? Object.keys(targets)
    : detectAgents();
if (!agents.length)
  throw Error(
    "No client detected. Specify a client, for example: npx -y midas-ui install codex",
  );
const rerun = `npx -y midas-ui ${cmd} ${agents.join(" ")}${project ? " --project" : ""}`;
const configs = agents.map((a) => targets[a][0]);
const skillDirs = [...new Set(agents.map((a) => targets[a][1]))];
const skill = read(join(packageRoot, "skills", name, "SKILL.md"));
// Managed entries run <runtime>/src/server.js.
const runtimeRoot = (entry) => dirname(dirname(entry));
const runtimes = join(homedir(), ".midas", "runtime");
const foreign = (file, key) =>
  Error(
    `${file} has a "${key}" MCP entry that does not run Midas. Rename or remove it, then run: ${rerun}`,
  );
const doctor = cmd === "doctor";
const plans = [];
const agentErrors = new Map();
const fileErrors = new Map();
// Doctor lists what is wrong with a file; the other commands stop there.
function problem(file, error) {
  if (!doctor) throw error;
  fileErrors.set(file, error.message);
}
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
    problem(
      file,
      Error(
        `Refusing to follow symlink ${file}. Replace it with a real file, then run: ${rerun}`,
      ),
    );
    continue;
  }
  let next = old;
  if (file.endsWith("toml")) {
    try {
      toml(old);
    } catch (e) {
      problem(
        file,
        Error(
          `Cannot parse ${file} (${e.message.split("\n")[0]}). Fix the file, then run: ${rerun}`,
        ),
      );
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
      problem(file, foreign(file, name));
      continue;
    }
    if (found !== undefined) entries.set(file, [kind, found]);
    if (kind === "managed") priorRuntimes.set(file, managedRuntime(found));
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
        problem(file, foreign(file, name));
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
      problem(
        file,
        Error(
          `Cannot parse ${file} as an MCP configuration. Fix the file, then run: ${rerun}`,
        ),
      );
      continue;
    }
    const found = data.mcpServers?.[name];
    const kind = form(found);
    if (found !== undefined && !kind) {
      problem(file, foreign(file, name));
      continue;
    }
    if (found !== undefined) entries.set(file, [kind, found]);
    if (kind === "managed") priorRuntimes.set(file, managedRuntime(found));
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
      problem(file, Error("Validation failed " + file));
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
  if (kind === "managed") return managedRuntime(found);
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
      problem(
        file,
        Error(
          `${file} differs from the Midas skill. Delete it to accept the current version, then run: ${rerun}`,
        ),
      );
      continue;
    }
  }
  if (remove ? old : old !== skill)
    plans.push([file, remove ? null : skill, old]);
}
if (doctor) {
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
      const runtimeArg = managedRuntime(found);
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
  const removed = cleanRuntimes({
    configs,
    visible: [false, true].flatMap((p) =>
      Object.values(targetsFor(p)).map(([file]) => file),
    ),
    remove,
    packageRoot: remove ? "" : runtimeDir || packageRoot,
  });
  console.log(
    `Midas · ${cmd} OK · ${project ? "project" : "user"} · ${agents.join(", ")} · ${plans.length} changes${removed ? ` · removed ${removed} unused runtime${removed > 1 ? "s" : ""}` : ""}`,
  );
  if (cmd === "install" || cmd === "update") {
    console.log(
      'Restart your agent, open a web project and ask: "Open Midas and wait for visual edits."',
    );
  }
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
