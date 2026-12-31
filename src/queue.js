import { z } from "zod";
import { tokenMatcher } from "./local.js";
const text = z.string().max(240),
  pair = z.tuple([z.number(), z.number()]);
const maxRecord = (limit) =>
  z.record(text, text).refine((r) => Object.keys(r).length <= limit, {
    message: "Too many entries (max " + limit + ")",
  });
const sendJson = (res, status, data, extraHeaders = {}) =>
  res
    .writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...extraHeaders,
    })
    .end(JSON.stringify(data));
const selection = z.object({
  viewport: pair,
  scroll: pair,
  items: z
    .array(
      z.object({
        source: text.nullable(),
        component: text.nullable(),
        record: text.optional(),
        tag: text,
        path: z.string().max(2000),
        classes: text,
        box: z.array(z.number()).length(4),
        styles: maxRecord(64),
        variables: maxRecord(64),
        parents: z.array(text).max(8),
        related: z.array(text).max(4),
        scroll: z.array(z.object({ tag: text, offset: pair })).max(12),
      }),
    )
    .max(40),
  scope: z.enum(["instance", "shared"]),
  changes: z.record(text, text),
  region: z
    .object({
      box: z.array(z.number()).length(4),
      inContainer: pair.optional(),
    })
    .optional(),
});
const message = z.discriminatedUnion("action", [
  z.object({ action: z.literal("poll") }),
  z.object({ action: z.literal("close") }),
  z.object({ action: z.literal("telemetry"), enabled: z.boolean() }),
  z.object({ action: z.literal("cancel"), id: z.string().uuid() }),
  z.object({ action: z.literal("undo"), id: z.string().uuid() }),
  z.object({ action: z.literal("select"), selection }),
  z.object({
    action: z.literal("submit"),
    selection,
    prompt: z.string().trim().min(1).max(4000),
    id: z.string().uuid(),
  }),
]);
const problems = z
  .array(
    z.object({
      kind: z.enum(["page", "console", "http"]),
      message: z.string().max(600),
    }),
  )
  .max(10)
  .optional();
export class Queue {
  jobs = new Map();
  listeners = new Set();
  selection = null;
  // Files changed in the draft, shown in the panel; null when there is no draft.
  draft = null;
  onProblem = null;
  // Where the user reviews and applies the draft; null when there is no draft.
  review = null;
  // Temporary git branch name when proxy mode isolates edits on a branch.
  branch = null;
  baseBranch = null;
  undoId = null;
  recovering = false;
  telemetry = null;
  onUndo = null;
  onClose = null;
  onTelemetry = null;
  onSubmit = null;
  wake() {
    for (const f of [...this.listeners]) f();
  }
  pending() {
    return [...this.jobs.values()].filter((j) => j.status === "queued");
  }
  agentState() {
    if (this.listeners.size > 0) return "waiting";
    for (const j of this.jobs.values())
      if (j.status === "active") return "busy";
    return "idle";
  }
  wait(ms, signal) {
    if (this.pending().length || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", done);
        this.listeners.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal?.addEventListener("abort", done);
      this.listeners.add(done);
    });
  }
  next() {
    const job = this.pending()[0];
    if (!job) return { status: "idle" };
    job.status = "active";
    return job;
  }
  update(id, feedback, status) {
    const j = this.jobs.get(id);
    if (j?.status === "cancelled")
      throw Error(
        "Request cancelled by the user. Stop, revert any edit already made for it and call wait_for_request.",
      );
    if (!j || !["active", "queued"].includes(j.status))
      throw Error(
        "Request unavailable: it is not queued or active. Check get_pending_requests.",
      );
    j.feedback = feedback;
    if (status) {
      j.status = status;
      if (!["active", "queued"].includes(status)) j.selection = null;
    }
  }
  receive(body) {
    // Fast path for heartbeat polls (99% of /__midas traffic): skips Zod union parsing.
    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      body.action === "poll" &&
      body.problems === undefined
    ) {
      return {
        jobs: [...this.jobs.values()].map(({ selection, ...rest }) => rest),
        draft: this.draft,
        review: this.review,
        ...(this.branch && {
          branch: this.branch,
          ...(this.baseBranch && { baseBranch: this.baseBranch }),
        }),
        ...(this.undoId && { undoId: this.undoId }),
        ...(this.recovering && { recovering: true }),
        ...(this.telemetry && { telemetry: this.telemetry }),
        agent: this.agentState(),
      };
    }
    const m = message.parse(body);
    for (const p of problems.parse(body.problems) ?? [])
      this.onProblem?.(p.kind, p.message);
    if (m.selection) this.selection = m.selection;
    if (m.action === "submit" && !this.jobs.has(m.id)) {
      if (this.jobs.size >= 100) {
        const old = [...this.jobs.values()].find(
          (j) => !["active", "queued"].includes(j.status),
        );
        if (!old) throw Object.assign(Error("Queue full"), { status: 429 });
        this.jobs.delete(old.id);
      }
      this.jobs.set(m.id, {
        id: m.id,
        prompt: m.prompt,
        selection: m.selection,
        status: "queued",
        feedback: "",
      });
      this.onSubmit?.();
      this.wake();
    }
    if (m.action === "cancel") {
      const j = this.jobs.get(m.id);
      if (j && ["queued", "active"].includes(j.status))
        this.update(m.id, "", "cancelled");
    }
    if (m.action === "undo") this.onUndo?.(m.id);
    if (m.action === "telemetry") this.onTelemetry?.(m.enabled);
    const closing = m.action === "close";
    if (closing) setImmediate(() => this.onClose?.());
    return {
      jobs: [...this.jobs.values()].map(({ selection, ...rest }) => rest),
      draft: this.draft,
      review: this.review,
      ...(this.branch && {
        branch: this.branch,
        ...(this.baseBranch && { baseBranch: this.baseBranch }),
      }),
      ...(this.undoId && { undoId: this.undoId }),
      ...(this.recovering && { recovering: true }),
      ...(this.telemetry && { telemetry: this.telemetry }),
      ...(closing && { closing: true }),
      agent: this.agentState(),
    };
  }
  middleware(token) {
    const checkToken = tokenMatcher(token);
    return async (req, res, next) => {
      if (req.url !== "/__midas") return next();
      const origin = "http://127.0.0.1:" + req.socket.localPort;
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        "http://" + req.headers.host !== origin ||
        !checkToken(req.headers.authorization) ||
        (req.headers["content-type"] || "")
          .split(";")[0]
          .trim()
          .toLowerCase() !== "application/json"
      )
        return sendJson(res, 403, { error: "Forbidden" });
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          if ((size += chunk.length) > 131072) {
            sendJson(
              res,
              413,
              { error: "Payload too large" },
              { Connection: "close" },
            );
            res.once("finish", () => req.destroy());
            return;
          }
          chunks.push(chunk);
        }
        const result = this.receive(
          JSON.parse(Buffer.concat(chunks).toString()),
        );
        sendJson(res, 200, result);
      } catch (err) {
        const status = err?.status === 429 ? 429 : 400;
        const error =
          status === 429
            ? "Queue full"
            : err instanceof SyntaxError
              ? "Invalid JSON"
              : err?.issues?.[0]?.message
                ? "Invalid request: " + err.issues[0].message
                : "Invalid request";
        sendJson(res, status, { error });
      }
    };
  }
}
