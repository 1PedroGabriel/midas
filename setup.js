import fs from "node:fs";
import { join, delimiter, dirname, resolve, isAbsolute } from "node:path";
import { homedir } from "node:os";
import { createRequire } from "node:module";
import { parse, modify, applyEdits } from "jsonc-parser";
import { parse as toml } from "smol-toml";
import { isDeepStrictEqual as equal } from "node:util";
const project = process.argv.includes("--project");
const root = project ? process.cwd() : homedir(),
  cmd = process.argv[2] || "install",
  remove = cmd === "uninstall";
const name = "open-designer",
  runtime = join(import.meta.dirname, "server.js");
const server = { command: "node", args: [runtime] };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
const pkg = project ? JSON.parse(read("package.json") || "{}") : {};
const deps = { ...pkg.dependencies, ...pkg.devDependencies };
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
    "No client detected. Specify a client, for example: open-designer install codex",
  );
const configs = agents.map((a) => targets[a][0]);
const skillDirs = [...new Set(agents.map((a) => targets[a][1]))];
const pm =
  pkg.packageManager?.split("@")[0] ||
  Object.entries({
    "pnpm-lock.yaml": "pnpm",
    "yarn.lock": "yarn",
    "bun.lock": "bun",
    "bun.lockb": "bun",
  }).find(([f]) => fs.existsSync(f))?.[1] ||
  "npm";
if (project) {
  const framework =
    ["react", "preact", "vue", "svelte", "solid-js"].find((k) => deps[k]) ||
    "Vite";
  console.log(framework, pm, process.platform);
}
if (project && !remove)
  createRequire(join(root, "package.json")).resolve("vite/package.json");
const skill = read(join(import.meta.dirname, "skills/open-designer/SKILL.md"));
const plans = [];
for (const dir of new Set([...skillDirs, ...configs.map((f) => dirname(f))])) {
  for (const path of [
    dir,
    join(dir, "skills"),
    join(dir, "skills", name),
    join(dir, "skills", name, "SKILL.md"),
  ]) {
    if (fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error("Refusing to follow symlink " + path);
  }
}
const marker = "# Open Designer managed";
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
  '\n[mcp_servers.open-designer]\ncommand = "node"\nargs = [' +
  JSON.stringify(runtime) +
  "]\n" +
  approvals +
  "# End Open Designer\n";
const priorRuntimes = new Map();
for (const file of configs) {
  const old = read(file);
  if (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink())
    throw Error("Symlink: " + file);
  let next;
  if (file.endsWith("toml")) {
    const found = toml(old).mcp_servers?.[name];
    if (found) priorRuntimes.set(file, found.args?.[0]);
    const re =
      /# Open Designer managed\r?\n\[mcp_servers.open-designer\]\r?\ncommand = "node"\r?\nargs = \[.*\]\r?\n(?:tools\.\w+\.approval_mode = "(?:approve|prompt)"\r?\n)*# End Open Designer\r?\n/;
    if (
      found &&
      (!re.test(old) ||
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
    next = found
      ? old.replace(re, () => (remove ? "" : block))
      : remove
        ? old
        : old + (old && !old.endsWith("\n") ? "\n" : "") + block;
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
    const found = data.mcpServers?.[name];
    if (found) priorRuntimes.set(file, found.args?.[0]);
    if (found === null || found === false || found === "")
      throw Error("Existing entry in " + file);
    if (
      found &&
      (!equal({ ...found }, { command: "node", args: [found.args?.[0]] }) ||
        !String(found.args[0])
          .replaceAll("\\", "/")
          .includes("/.open-designer/runtime/"))
    )
      throw Error("Existing entry in " + file);
    next =
      (remove && !found) || (!remove && equal(found, server))
        ? old
        : applyEdits(
            old || "{}",
            modify(
              old || "{}",
              ["mcpServers", name],
              remove ? undefined : server,
              { formattingOptions: { insertSpaces: true, tabSize: 2 } },
            ),
          );
    if (!remove && !equal(parse(next).mcpServers[name], server))
      throw Error("Validation failed " + file);
  }
  if (old !== next) plans.push([file, next, old]);
}
for (const dir of skillDirs) {
  const file = join(dir, "skills", name, "SKILL.md"),
    old = read(file);
  if (old && old !== skill) {
    const managed = agents.some((a) => {
      const [config, skillDir] = targets[a];
      const entry = priorRuntimes.get(config);
      return (
        skillDir === dir &&
        typeof entry === "string" &&
        dirname(dirname(resolve(entry))) === dirname(import.meta.dirname) &&
        old === read(join(dirname(entry), "skills", name, "SKILL.md"))
      );
    });
    if (!managed) throw Error("Preserving customized skill " + file);
  }
  if (remove ? old : old !== skill)
    plans.push([file, remove ? null : skill, old]);
}
if (cmd === "doctor" && plans.length)
  throw Error("Missing or outdated configuration");
for (const [file, content, previous] of plans) {
  if (read(file) !== previous)
    throw Error("Configuration changed while installing: " + file);
  if (content === null) fs.unlinkSync(file);
  else {
    fs.mkdirSync(dirname(file), { recursive: true });
    const tmp = file + ".open-designer-" + process.pid + ".tmp";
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
  `Open Designer · ${cmd} OK · ${project ? "project" : "user"} · ${agents.join(", ")} · ${plans.length} changes`,
);
if (cmd === "install" || cmd === "update") {
  console.log(
    'Restart your agent, open a Vite project and ask: "Open Designer and wait for visual edits."',
  );
}
