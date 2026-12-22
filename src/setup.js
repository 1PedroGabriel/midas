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
const name = "tweakpoint",
  runtime = join(import.meta.dirname, "server.js");
const server = { command: "node", args: [runtime] };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const codexHome =
  !project && process.env.CODEX_HOME && isAbsolute(process.env.CODEX_HOME)
    ? process.env.CODEX_HOME
    : join(root, ".codex");
const targets = {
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
    "No client detected. Specify a client, for example: tweakpoint install codex",
  );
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
  { key: name, label: "Tweakpoint", runtimes: dirname(packageRoot) },
];
const runtimeDir = (key) =>
  key === legacy ? "/.open-designer/runtime/" : "/.tweakpoint/runtime/";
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
      throw Error("Refusing to follow symlink " + path);
  }
}
const marker = "# Tweakpoint managed";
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
  '\n[mcp_servers.tweakpoint]\ncommand = "node"\nargs = [' +
  JSON.stringify(runtime) +
  "]\n" +
  approvals +
  "# End Tweakpoint\n";
const priorRuntimes = new Map();
for (const file of configs) {
  const old = read(file);
  if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())
    throw Error("Symlink: " + file);
  let next = old;
  if (file.endsWith("toml")) {
    for (const { key, label } of brands) {
      const found = toml(next).mcp_servers?.[key];
      if (found) priorRuntimes.set(key + " " + file, found.args?.[0]);
      const re = new RegExp(
        String.raw`# ${label} managed\r?\n\[mcp_servers\.${key}\]\r?\ncommand = "node"\r?\nargs = \[.*\]\r?\n(?:tools\.\w+\.approval_mode = "(?:approve|prompt)"\r?\n)*# End ${label}\r?\n`,
      );
      if (
        found &&
        (!re.test(next) ||
          !equal(
            { ...found },
            {
              command: "node",
              args: [found.args?.[0]],
              ...(found.tools && { tools: toml(approvals).tools }),
            },
          ))
      )
        throw Error("Existing entry in " + file);
      const drop = remove || key === legacy;
      next = found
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
      throw Error("Invalid " + file);
    for (const { key } of brands) {
      const found = data.mcpServers?.[key];
      if (found) priorRuntimes.set(key + " " + file, found.args?.[0]);
      if (found === null || found === false || found === "")
        throw Error("Existing entry in " + file);
      if (
        found &&
        (!equal({ ...found }, { command: "node", args: [found.args?.[0]] }) ||
          !String(found.args[0])
            .replaceAll("\\", "/")
            .includes(runtimeDir(key)))
      )
        throw Error("Existing entry in " + file);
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
      if (!managed) throw Error("Preserving customized skill " + file);
    }
    if (drop ? old : old !== skill)
      plans.push([file, drop ? null : skill, old]);
  }
}
if (cmd === "doctor" && plans.length)
  throw Error("Missing or outdated configuration");
for (const [file, content, previous] of plans) {
  if (read(file) !== previous)
    throw Error("Configuration changed while installing: " + file);
  if (content === null) fs.unlinkSync(file);
  else {
    fs.mkdirSync(dirname(file), { recursive: true });
    const tmp = file + ".tweakpoint-" + process.pid + ".tmp";
    fs.writeFileSync(tmp, content, { mode: 0o600, flag: "wx" });
    try {
      if (read(file) !== previous)
        throw Error("Configuration changed while installing: " + file);
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
}
console.log(
  `Tweakpoint · ${cmd} OK · ${project ? "project" : "user"} · ${agents.join(", ")} · ${plans.length} changes`,
);
if (cmd === "install" || cmd === "update") {
  console.log(
    'Restart your agent, open a web project and ask: "Open Tweakpoint and wait for visual edits."',
  );
}
