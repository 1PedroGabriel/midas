import { t } from "./i18n.js";

const IDLE_MS = 15000;

export function connect($, token) {
  let last = "",
    busy = false,
    live = false,
    rev;
  const queuedAt = new Map();
  async function rpc(message) {
    const res = await fetch("/__open_designer", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw Error(t("rejected", res.status));
    // Static mode has no HMR: the host bumps X-OD-Rev when files change.
    const next = res.headers.get("x-od-rev");
    if (next !== null && rev !== undefined && next !== rev) location.reload();
    rev = next;
    const jobs = await res.json();
    live = jobs.some((j) => ["queued", "active"].includes(j.status));
    $("status").textContent = "";
    $("status").setAttribute("data-online", "");
    idle(jobs);
    const snapshot = JSON.stringify(jobs);
    if (snapshot === last) return;
    last = snapshot;
    render(jobs);
  }
  // Oldest first, like a conversation; the newest reply stays in view.
  function render(jobs) {
    const list = $("jobs");
    list.replaceChildren(
      ...jobs.map((j) => {
        const item = document.createElement("article"),
          prompt = document.createElement("p"),
          reply = document.createElement("div"),
          state = document.createElement("strong"),
          text = document.createElement("span");
        item.dataset.state = j.status;
        prompt.textContent = j.prompt;
        state.textContent = t(j.status);
        text.textContent = j.feedback;
        reply.append(state, text);
        if (["queued", "active"].includes(j.status)) {
          const button = document.createElement("button");
          button.textContent = t("cancel");
          button.onclick = () =>
            rpc({ action: "cancel", id: j.id }).catch(error);
          reply.append(button);
        }
        item.append(prompt, reply);
        return item;
      }),
    );
    list.scrollTop = list.scrollHeight;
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
    if (stale) notice.textContent = t("agentIdle");
    else if (notice.textContent === t("agentIdle")) notice.textContent = "";
  }
  function error(e) {
    $("notice").textContent = e.message;
  }
  async function poll() {
    if (busy) return;
    busy = true;
    try {
      await rpc({ action: "poll" });
    } catch {
      $("status").removeAttribute("data-online");
      $("status").textContent = t("reconnecting");
    } finally {
      busy = false;
    }
  }
  // Poll fast while a request is in flight, slowly when idle.
  function start() {
    poll().finally(() => setTimeout(start, live ? 400 : 2000));
  }
  return { rpc, error, start };
}
