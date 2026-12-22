import { t } from "./i18n.js";

const IDLE_MS = 15000,
  CLOSED_AFTER = 3;

export function connect($, token, onClosed) {
  let busy = false,
    live = false,
    failures = 0,
    closed = false,
    actionError = "",
    connError = "",
    idleSince = 0,
    rev;
  const rendered = new Map(),
    threadKey = "midas:thread";
  // shortcut: jobs carry no timestamp, so the time is when this tab first saw the request; add one to the queue if tabs must agree.
  let thread = { at: {}, hidden: [] },
    last = [];
  try {
    thread = { ...thread, ...JSON.parse(sessionStorage.getItem(threadKey)) };
  } catch {}
  const finished = (j) => ["done", "failed", "cancelled"].includes(j.status);
  function remember() {
    const ids = new Set(last.map((j) => j.id));
    thread.hidden = thread.hidden.filter((id) => ids.has(id));
    for (const id of Object.keys(thread.at))
      if (!ids.has(id)) delete thread.at[id];
    try {
      sessionStorage.setItem(threadKey, JSON.stringify(thread));
    } catch {}
  }
  $("clear").onclick = () => {
    for (const j of last)
      if (finished(j) && !thread.hidden.includes(j.id)) {
        thread.hidden.push(j.id);
        rendered.get(j.id)?.item.remove();
        rendered.delete(j.id);
      }
    remember();
    $("clear").hidden = true;
    $("prompt").focus();
  };
  function status(state, agent) {
    const el = $("status");
    el.dataset.state = state;
    el.toggleAttribute("data-online", state === "online");
    el.textContent = state === "online" ? "" : t(state);
    if (state === "online") {
      const key =
        agent === "waiting"
          ? "onlineWaiting"
          : agent === "busy"
            ? "onlineBusy"
            : agent === "idle"
              ? "onlineIdle"
              : "online";
      el.title = t(key);
    } else el.title = t(state === "ended" ? "endedHint" : state);
  }
  async function rpc(message) {
    let res;
    try {
      res = await fetch("/__midas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      const err = Error(t("unreachable"));
      err.isConnectivity = true;
      throw err;
    }
    // 403 means this tab's token belongs to a session that no longer exists.
    if (res.status === 403) {
      end();
      throw Error(t("endedHint"));
    }
    if (!res.ok) {
      let msg;
      try {
        const body = await res.json();
        if (typeof body?.error === "string" && body.error.trim())
          msg = body.error.trim().slice(0, 240);
      } catch {}
      throw Error(msg || t("rejected", res.status));
    }
    // Static mode has no HMR: the host bumps X-Midas-Rev when files change.
    const next = res.headers.get("x-midas-rev");
    if (next !== null && rev !== undefined && next !== rev) location.reload();
    rev = next;
    const { jobs, draft, agent } = await res.json();
    const agentState =
      agent === "waiting" || agent === "busy" || agent === "idle"
        ? agent
        : jobs.some((j) => j.status === "active")
          ? "busy"
          : "idle";
    failures = 0;
    if (connError && $("notice").textContent === connError) {
      $("notice").textContent = "";
      $("notice").removeAttribute("data-warn");
      connError = "";
    }
    if (
      (message.action === "submit" || message.action === "cancel") &&
      actionError &&
      $("notice").textContent === actionError
    ) {
      $("notice").textContent = "";
      $("notice").removeAttribute("data-warn");
      actionError = "";
    }
    live = jobs.some((j) => ["queued", "active"].includes(j.status));
    status("online", agentState);
    idle(jobs, agentState);
    render(jobs);
    drafted(draft);
  }
  // The thread follows new replies only while the reader is near its bottom, also when the panel resizes.
  const list = $("jobs");
  let pinned = true;
  list.onscroll = () =>
    (pinned = list.scrollHeight - list.scrollTop - list.clientHeight < 24);
  new ResizeObserver(() => {
    if (pinned) list.scrollTop = list.scrollHeight;
  }).observe(list);
  // Updates only what changed: screen readers hear new text once and reading position is kept.
  function render(jobs) {
    last = jobs;
    const ids = new Set(jobs.map((j) => j.id));
    for (const [id, view] of rendered) {
      if (!ids.has(id)) {
        view.item.remove();
        rendered.delete(id);
      }
    }
    let fresh = false;
    for (const j of jobs) {
      if (thread.hidden.includes(j.id)) continue;
      let view = rendered.get(j.id);
      if (!view) {
        const item = document.createElement("article"),
          prompt = document.createElement("p"),
          reply = document.createElement("div"),
          state = document.createElement("strong"),
          time = document.createElement("time"),
          text = document.createElement("span"),
          cancel = document.createElement("button");
        if (!thread.at[j.id]) {
          thread.at[j.id] = Date.now();
          fresh = true;
        }
        const at = new Date(thread.at[j.id]);
        time.dateTime = at.toISOString();
        time.textContent = at.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        });
        prompt.textContent = j.prompt;
        cancel.textContent = t("cancel");
        cancel.onclick = () => rpc({ action: "cancel", id: j.id }).catch(error);
        reply.setAttribute("role", "status");
        reply.append(state, time, text, cancel);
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
    if (fresh) remember();
    $("clear").hidden = !jobs.some(
      (j) => finished(j) && !thread.hidden.includes(j.id),
    );
    if (pinned) list.scrollTop = list.scrollHeight;
  }
  // Agent replies happen in a draft: say so, with the words that apply it.
  function drafted(count) {
    const line = $("draft");
    line.hidden = !count;
    if (count)
      line.textContent = t(count === 1 ? "draftOne" : "draftMany", count);
  }
  // One calm, actionable hint for the whole queue when nobody claims a request.
  const idleEl = $("idle");
  const idleText = document.createElement("span");
  const copyResume = document.createElement("button");
  let copiedTimer = 0;
  copyResume.type = "button";
  copyResume.textContent = t("copyResume");
  copyResume.onclick = async () => {
    const text = t("resumePrompt");
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const tmp = document.createElement("textarea");
        tmp.value = text;
        tmp.setAttribute("readonly", "");
        tmp.style.position = "fixed";
        tmp.style.opacity = "0";
        document.body.append(tmp);
        tmp.select();
        ok = document.execCommand("copy");
        tmp.remove();
        copyResume.focus();
      } catch {}
    }
    if (!ok) return;
    clearTimeout(copiedTimer);
    copyResume.textContent = t("copied");
    copiedTimer = setTimeout(() => {
      copyResume.textContent = t("copyResume");
    }, 2000);
  };
  idleEl.replaceChildren(idleText, copyResume);
  function idle(jobs, agent) {
    const hasQueued = jobs.some((j) => j.status === "queued");
    if (agent !== "idle" || !hasQueued) idleSince = 0;
    else if (!idleSince) idleSince = Date.now();
    const stale = idleSince > 0 && Date.now() - idleSince > IDLE_MS;
    idleEl.hidden = !stale;
    idleText.textContent = stale ? t("agentIdle") : "";
  }
  function end() {
    if (closed) return;
    closed = true;
    actionError = connError = "";
    status("ended");
    $("notice").removeAttribute("data-warn");
    $("notice").textContent = t("endedHint");
    onClosed();
  }
  function error(e) {
    if (e?.isConnectivity) {
      connError = e.message;
      actionError = "";
    } else {
      actionError = e.message;
      connError = "";
    }
    $("notice").setAttribute("data-warn", "");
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
      else status("reconnecting");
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
