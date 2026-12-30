// How long wait_for_request may block. A longer wait means the agent keeps listening without
// spending a model call per round, but a client that times out first would drop the request.
// The installer raises the timeout of Codex and Antigravity to an hour; other setups keep theirs.
const installed = (entry = "") =>
  /\/\.midas\/runtime\/[^/]+\/src\/server\.js$/.test(
    entry.replaceAll("\\", "/"),
  );
export const maxWait = 1800;
export function waitSeconds(client = "", entry) {
  const override = Number(process.env.MIDAS_WAIT_SECONDS);
  if (override >= 1 && Number.isFinite(override))
    return Math.min(maxWait, Math.floor(override));
  if (client === "claude-code") {
    const own = Number(process.env.MCP_TOOL_TIMEOUT) / 1000 - 5;
    return own > 0 ? Math.min(maxWait, Math.floor(own) || 1) : maxWait;
  }
  if (client.startsWith("codex")) return installed(entry) ? maxWait : 50;
  if (client.startsWith("antigravity")) return installed(entry) ? maxWait : 150;
  return 25;
}
