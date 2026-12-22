import { z } from "zod";
const text = z.string().max(240),
  pair = z.tuple([z.number(), z.number()]);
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
        styles: z.record(text, text),
        variables: z.record(text, text),
        parents: z.array(text).max(8),
        related: z.array(text).max(4),
        scroll: z.array(z.object({ tag: text, offset: pair })).max(12),
      }),
    )
    .max(40),
  scope: z.enum(["instance", "shared"]),
  changes: z.record(text, text),
});
const message = z.discriminatedUnion("action", [
  z.object({ action: z.literal("poll") }),
  z.object({ action: z.literal("cancel"), id: z.string().uuid() }),
  z.object({ action: z.literal("select"), selection }),
  z.object({
    action: z.literal("submit"),
    selection,
    prompt: z.string().trim().min(1).max(4000),
    id: z.string().uuid(),
  }),
]);
export class Queue {
  jobs = new Map();
  listeners = new Set();
  selection = null;
  // Files changed in the draft, shown in the panel; null when there is no draft.
  draft = null;
  wake() {
    for (const f of [...this.listeners]) f();
  }
  pending() {
    return [...this.jobs.values()].filter((j) => j.status === "queued");
  }
  wait(ms, signal) {
    if (this.pending().length || signal.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", done);
        this.listeners.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener("abort", done);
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
        "Request cancelled by the user. Stop without editing and call wait_for_request.",
      );
    if (!j || !["active", "queued"].includes(j.status))
      throw Error(
        "Request unavailable: it is not queued or active. Check get_pending_requests.",
      );
    j.feedback = feedback;
    if (status) j.status = status;
  }
  receive(body) {
    const m = message.parse(body);
    if (m.selection) this.selection = m.selection;
    if (m.action === "submit" && !this.jobs.has(m.id)) {
      if (this.jobs.size >= 100) {
        const old = [...this.jobs.values()].find(
          (j) => !["active", "queued"].includes(j.status),
        );
        if (!old) throw Error("Queue full");
        this.jobs.delete(old.id);
      }
      this.jobs.set(m.id, {
        id: m.id,
        prompt: m.prompt,
        selection: m.selection,
        status: "queued",
        feedback: "",
      });
      this.wake();
    }
    if (m.action === "cancel") this.update(m.id, "", "cancelled");
    return {
      jobs: [...this.jobs.values()].map(({ selection, ...rest }) => rest),
      draft: this.draft,
    };
  }
  middleware(token) {
    return async (req, res, next) => {
      if (req.url !== "/__midas") return next();
      const origin = "http://127.0.0.1:" + req.socket.localPort;
      if (
        req.method !== "POST" ||
        req.headers.origin !== origin ||
        "http://" + req.headers.host !== origin ||
        req.headers.authorization !== "Bearer " + token ||
        req.headers["content-type"] !== "application/json"
      )
        return res.writeHead(403).end();
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          if ((size += chunk.length) > 131072) return res.writeHead(413).end();
          chunks.push(chunk);
        }
        const result = this.receive(
          JSON.parse(Buffer.concat(chunks).toString()),
        );
        res
          .writeHead(200, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          })
          .end(JSON.stringify(result));
      } catch {
        res.writeHead(400).end();
      }
    };
  }
}
