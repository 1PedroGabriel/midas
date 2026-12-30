import { stripAnsi } from "./runner.js";

const noise =
  /^\/(favicon\.|apple-touch-icon|manifest\.json$|site\.webmanifest$|robots\.txt$|\.well-known\/)|\.map$/i;
// Query strings and fragments can carry tokens; keep trailing :line:col on stack frames.
const clean = (text, max) =>
  stripAnsi(String(text))
    .replace(
      /(https?:\/\/[^\s"'<>?#]+)[?#][^\s"'<>):]*((?::\d+){1,2})?/g,
      "$1$2",
    )
    .replace(/\?[\w%.[\]-]+=[^\s"'<>)]*/g, "")
    .trim()
    .slice(0, max);

// What went wrong while the app ran, from any layer: page, HTTP, dev server.
export class Diagnostics {
  problems = new Map();
  seq = 0;
  delivered = 0;
  // Problems up to here belong to earlier requests.
  settled = 0;
  lastOutput = "";
  onNew = null;
  runner = null;
  add(kind, message) {
    message = clean(message, 600);
    if (!message) return;
    const key = kind + " " + message;
    const known = this.problems.get(key);
    // Re-inserting keeps the newest last, so the oldest is dropped first.
    this.problems.delete(key);
    this.problems.set(key, {
      kind,
      message,
      count: (known?.count ?? 0) + 1,
      // A repeat is news only after another request finished: then it was not fixed.
      seq: known?.seq > this.settled ? known.seq : ++this.seq,
      at: Date.now(),
    });
    if (!known) this.onNew?.(kind, message);
    if (this.problems.size > 50)
      this.problems.delete(this.problems.keys().next().value);
  }
  http(method, path, status, detail) {
    path = path.split("?")[0];
    if (noise.test(path) || (status < 400 && !detail)) return;
    this.add(
      "http",
      method + " " + path + " " + status + (detail ? ": " + detail : ""),
    );
  }
  watch(runner) {
    this.runner = runner;
    runner.onExit((code) =>
      this.add("dev-server", "The dev server exited with code " + code),
    );
  }
  settle() {
    this.settled = this.seq;
  }
  report(after = 0, limit = Infinity, { dedupeOutput = false } = {}) {
    const all = [...this.problems.values()].filter((p) => p.seq > after);
    // Failed requests can be many and are often only a consequence.
    if (all.length > limit)
      all.sort((a, b) => (a.kind === "http") - (b.kind === "http"));
    const problems = all
      .slice(0, limit)
      .map(({ kind, message, count, at }) => ({
        kind,
        message,
        count,
        secondsAgo: Math.round((Date.now() - at) / 1000),
      }));
    let devServer;
    if (this.runner) {
      const running = this.runner.running();
      const output = clean(this.runner.output(), 1500);
      const hasServerProblem = problems.some((p) => p.kind === "dev-server");
      const includeOutput =
        !dedupeOutput ||
        !running ||
        hasServerProblem ||
        output !== this.lastOutput;
      if (dedupeOutput && includeOutput) this.lastOutput = output;
      devServer = {
        running,
        ...(includeOutput && { output }),
        ...(!running && {
          restart:
            "Call close_design, then open_design: the draft, its edits and unfinished requests resume.",
        }),
      };
    }
    return {
      problems,
      ...(all.length > limit && {
        omitted: all.length - limit + " more: call get_diagnostics",
      }),
      ...(devServer && { devServer }),
    };
  }
  // Each problem is delivered once per request, so quiet sessions cost the agent nothing.
  fresh() {
    const context = this.report(this.delivered, 15, { dedupeOutput: true });
    this.delivered = this.seq;
    return context.problems.length ? { context } : {};
  }
}
