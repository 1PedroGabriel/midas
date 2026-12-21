import { t } from "./i18n.js";

const IDLE_MS = 15000,
  CLOSED_AFTER = 3;

export function connect($, token, onClosed) {
  let busy = false,
    live = false,
    failures = 0,
    closed = false,
    rev;
  const queuedAt = new Map(),
    rendered = new Map();
  async function rpc(message) {
    let res;
    try {
      res = await fetch("/__open_designer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      throw Error(t("unreachable"));
    }
    // 403 means this tab's token belongs to a session that no longer exists.
    if (res.status === 403) end();
    if (!res.ok) throw Error(t("rejected", res.status));
    // Static mode has no HMR: the host bumps X-OD-Rev when files change.
    const next = res.headers.get("x-od-rev");
    if (next !== null && rev !== undefined && next !== rev) location.reload();
    rev = next;
    const { jobs, draft } = await res.json();
    failures = 0;
    live = jobs.some((j) => ["queued", "active"].includes(j.status));
    $("status").textContent = "";
    $("status").setAttribute("data-online", "");
    idle(jobs);
    render(jobs);
    drafted(draft);
  }
  // Updates only what changed: screen readers hear new text once and reading position is kept.
  function render(jobs) {
    const list = $("jobs");
    const atBottom =
      list.scrollHeight - list.scrollTop - list.clientHeight < 24;
    for (const j of jobs) {
      let view = rendered.get(j.id);
      if (!view) {
        const item = document.createElement("article"),
          prompt = document.createElement("p"),
          reply = document.createElement("div"),
          state = document.createElement("strong"),
          text = document.createElement("span"),
          cancel = document.createElement("button");
        prompt.textContent = j.prompt;
        cancel.textContent = t("cancel");
        cancel.onclick = () => rpc({ action: "cancel", id: j.id }).catch(error);
        reply.setAttribute("role", "status");
        reply.append(state, text, cancel);
        item.append(prompt, reply);
        list.append(item);
        view = { item, state, text, cancel };
        rendered.set(j.id, view);
      }
      if (view.item.dataset.state !== j.status) {
        view.item.dataset.state = j.status;
        view.state.textContent = t(j.status);
        view.cancel.hidden = !["queued", "active"].includes(j.status);
      }
      if (view.text.textContent !== j.feedback)
        view.text.textContent = j.feedback;
    }
    if (atBottom) list.scrollTop = list.scrollHeight;
  }
  // Agent replies happen in a draft: say so, with the words that apply it.
  function drafted(count) {
    const line = $("draft");
    line.hidden = !count;
    if (count)
      line.textContent = t(count === 1 ? "draftOne" : "draftMany", count);
  }
  // One hint for the whole queue when nobody claims a request.
  function idle(jobs) {
    const now = Date.now();
    for (const id of queuedAt.keys())
      if (!jobs.some((j) => j.id === id && j.status === "queued"))
        queuedAt.delete(id);
    for (const j of jobs)
      if (j.status === "queued" && !queuedAt.has(j.id)) queuedAt.set(j.id, now);
    const stale = [...queuedAt.values()].some((at) => now - at > IDLE_MS);
    const notice = $("notice");
    notice.toggleAttribute("data-warn", stale);
    if (stale) notice.textContent = t("agentIdle");
    else if (notice.textContent === t("agentIdle")) notice.textContent = "";
  }
  function end() {
    if (closed) return;
    closed = true;
    $("status").removeAttribute("data-online");
    $("status").textContent = t("ended");
    $("status").title = t("endedHint");
    $("notice").textContent = t("endedHint");
    onClosed();
  }
  function error(e) {
    $("notice").textContent = e.message;
  }
  async function poll() {
    if (busy || closed) return;
    busy = true;
    try {
      await rpc({ action: "poll" });
    } catch {
      if (closed) return;
      // A few misses are a reload or restart; more mean design mode was closed.
      if (++failures >= CLOSED_AFTER) end();
      else {
        $("status").removeAttribute("data-online");
        $("status").textContent = t("reconnecting");
      }
    } finally {
      busy = false;
    }
  }
  // Poll fast while a request is in flight, slowly when idle.
  function start() {
    poll().finally(() => {
      if (!closed) setTimeout(start, live ? 400 : 2000);
    });
  }
  return { rpc, error, start };
}
