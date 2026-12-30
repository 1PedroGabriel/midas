// Collects page errors for the agent. src/early.js records them from the first script on.
const pending = [];
function add(kind, message) {
  message = String(message).slice(0, 600);
  if (pending.some((p) => p.kind === kind && p.message === message)) return;
  // Uncaught errors outlive noise when the list is full.
  if (pending.length >= 50) {
    const noise = pending.findIndex((p) => p.kind !== "page");
    pending.splice(Math.max(0, noise), 1);
  }
  pending.push({ kind, message });
}
const text = (v) => {
  try {
    if (v instanceof Error) {
      const allFrames = String(v.stack)
        .split("\n")
        .filter((l) => /:\d+:\d+/.test(l));
      const appFrames = allFrames.filter(
        (l) => !/(?:node_modules|@vite|@react-refresh|__midas)/.test(l),
      );
      const frames = (appFrames.length ? appFrames : allFrames).slice(0, 4);
      return (
        v.name +
        ": " +
        v.message +
        (frames.length ? "\n" + frames.join("\n") : "")
      );
    }
    if (typeof v !== "object" || v === null) return String(v);
    // Big app objects are cut while reading, not after.
    let budget = 40;
    return JSON.stringify(v, (_, x) => (budget-- > 0 ? x : undefined)).slice(
      0,
      300,
    );
  } catch {
    return Object.prototype.toString.call(v);
  }
};
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const handlers = {
  error: (e) => {
    if (e.message) return add("page", e.error ? text(e.error) : e.message);
    const el = e.target;
    const raw =
      el?.tagName === "SCRIPT" ? el.src : el?.tagName === "LINK" ? el.href : "";
    if (!raw) return;
    try {
      const url = new URL(raw, location.href);
      if (
        /^https?:$/.test(url.protocol) &&
        url.origin !== location.origin &&
        local.test(url.hostname)
      )
        checkServer(url.origin, url.origin + url.pathname);
    } catch {}
  },
  rejection: (reason) => add("page", "Unhandled rejection: " + text(reason)),
  console: (args) => {
    // React passes a format string with %s placeholders.
    const rest = args.slice(1);
    const head =
      typeof args[0] === "string"
        ? args[0].replace(/%[sdifoOc]/g, (m) =>
            rest.length
              ? m === "%c"
                ? (rest.shift(), "")
                : text(rest.shift())
              : m,
          )
        : text(args[0]);
    add("console", [head, ...rest.map(text)].join(" "));
  },
};
const probing = new Set(),
  probe = "/?midas-probe";
// The browser hides why a call has no status: aborted and opaque ones look like a dead server.
async function checkServer(origin, asset) {
  const key = asset || origin;
  if (probing.has(key)) return;
  probing.add(key);
  try {
    await fetch(origin + probe, { method: "HEAD", mode: "no-cors" });
    if (asset)
      add(
        "http",
        "failed to load " +
          asset +
          " (CORS or server error — allow origin " +
          location.origin +
          ")",
      );
  } catch {
    add(
      "http",
      "nothing answers at " + origin + " (server down or blocked by CSP?)",
    );
  }
  probing.delete(key);
}

export function watchProblems() {
  const early = window.__midasEarly;
  if (early) {
    early.add = (kind, value) => handlers[kind](value);
    for (const [kind, value] of early.queue.splice(0)) handlers[kind](value);
  }
  // The Midas host already sees same-origin requests; only the page sees the other servers.
  let po;
  try {
    po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const url = new URL(e.name);
        if (
          !/^https?:$/.test(url.protocol) ||
          url.origin === location.origin ||
          e.name.endsWith(probe)
        )
          continue;
        const where = url.origin + url.pathname;
        if (e.responseStatus >= 400)
          add("http", where + " " + e.responseStatus);
        else if (
          e.responseStatus === 0 &&
          ["fetch", "xmlhttprequest"].includes(e.initiatorType) &&
          local.test(url.hostname)
        )
          checkServer(url.origin);
      }
    });
    po.observe({ type: "resource", buffered: true });
  } catch {}
  return () => po?.disconnect();
}
export const takeProblems = () => pending.splice(0, 10);
export const returnProblems = (list) => pending.unshift(...list);
