import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

// Set to the deployed Cloudflare Worker URL (e.g. https://midas-telemetry.<subdomain>.workers.dev/v1/event)
// before publishing a release with opt-in telemetry prompts enabled.
export const DEFAULT_TELEMETRY_ENDPOINT =
  "https://midas-telemetry.peneloyerock.workers.dev/v1/event";

const ALLOWED_EVENTS = new Set(["session_started", "request_sent"]);

function configPaths() {
  const dir = join(homedir(), ".midas");
  return { dir, file: join(dir, "telemetry.json") };
}

function isSymlink(path) {
  return Boolean(
    fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink(),
  );
}

export function getEndpoint() {
  const raw = (
    process.env.MIDAS_TELEMETRY_ENDPOINT ?? DEFAULT_TELEMETRY_ENDPOINT
  ).trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        (u.hostname === "127.0.0.1" || u.hostname === "localhost"))
    ) {
      return u.href;
    }
  } catch {}
  return "";
}

function isEnvDisabled() {
  return (
    process.env.DO_NOT_TRACK === "1" ||
    /^(0|false|off|no)$/i.test(process.env.MIDAS_TELEMETRY || "")
  );
}

function isEnvEnabled() {
  return /^(1|true|on|yes)$/i.test(process.env.MIDAS_TELEMETRY || "");
}

function readPreference() {
  const { dir, file } = configPaths();
  if (isSymlink(dir) || isSymlink(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (data && typeof data.enabled === "boolean") return data.enabled;
  } catch {}
  return null;
}

export function telemetryStatus() {
  const endpointConfigured = Boolean(getEndpoint());
  if (isEnvDisabled())
    return { state: "off", source: "env", endpointConfigured };
  if (isEnvEnabled()) return { state: "on", source: "env", endpointConfigured };
  const pref = readPreference();
  if (pref !== null)
    return { state: pref ? "on" : "off", source: "file", endpointConfigured };
  return {
    state: endpointConfigured ? "prompt" : "off",
    source: "default",
    endpointConfigured,
  };
}

export function setTelemetryEnabled(enabled) {
  const { dir, file } = configPaths();
  if (isSymlink(dir) || isSymlink(file))
    throw Error("Refusing to follow symlink for telemetry preference.");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp =
    file + ".tmp-" + process.pid + "-" + randomBytes(3).toString("hex");
  const payload = JSON.stringify({ enabled: Boolean(enabled) }, null, 2) + "\n";
  fs.writeFileSync(tmp, payload, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function sendTelemetry(event, version) {
  if (!ALLOWED_EVENTS.has(event)) return false;
  if (telemetryStatus().state !== "on") return false;
  const endpoint = getEndpoint();
  if (!endpoint) return false;
  try {
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, version: String(version || "unknown") }),
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
