import { t } from "./i18n.js";
import { attachReload } from "./reload.js";
import { takeProblems, returnProblems } from "./problems.js";

const IDLE_MS = 15000,
  CLOSED_AFTER = 3;

export function connect($, token, onClosed, onJobs) {
  let busy = false,
    live = false,
    failures = 0,
    closed = false,
    actionError = "",
    connError = "",
    idleSince = 0,
    pollTimer = 0;
  const reload = attachReload($, token, () => end());
  const closeBtn = $("closeSession");
  const telemetryEl = $("telemetry");
  const timers = [],
    rendered = new Map(),
    threadKey = "midas:thread",
    panel = $("body")?.closest("section");
  // shortcut: jobs carry no timestamp, so the time is when this tab first saw the request; add one to the queue if tabs must agree.
  let thread = { at: {}, hidden: [] },
    last = [];
  try {
    thread = { ...thread, ...JSON.parse(sessionStorage.getItem(threadKey)) };
  } catch {}
  const hiddenSet = new Set(thread.hidden);
  const finished = (j) =>
    ["done", "failed", "cancelled", "undone"].includes(j.status);
  function remember() {
    const ids = new Set(last.map((j) => j.id));
    thread.hidden = thread.hidden.filter((id) => ids.has(id));
    hiddenSet.clear();
    for (const id of thread.hidden) hiddenSet.add(id);
    for (const id of Object.keys(thread.at))
      if (!ids.has(id)) delete thread.at[id];
    try {
      sessionStorage.setItem(threadKey, JSON.stringify(thread));
    } catch {}
  }
  $("clear").onclick = () => {
    for (const j of last)
      if (finished(j) && !hiddenSet.has(j.id)) {
        thread.hidden.push(j.id);
        hiddenSet.add(j.id);
        rendered.get(j.id)?.item.remove();
        rendered.delete(j.id);
      }
    remember();
    $("clear").hidden = true;
    $("prompt").focus();
  };
  let lastStatusKey = "";
  function status(state, agent) {
    const statusKey = state + "|" + (agent || "");
    if (statusKey === lastStatusKey) return;
    lastStatusKey = statusKey;
    const el = $("status");
    el.dataset.state = state;
    el.toggleAttribute("data-online", state === "online");
    if (panel) {
      panel.dataset.state = state;
      if (state === "online" && agent) panel.dataset.agent = agent;
      else delete panel.dataset.agent;
    }
    if (state === "online") {
      if (agent) el.dataset.agent = agent;
      else delete el.dataset.agent;
      el.textContent =
        agent === "busy"
          ? t("statusBusy")
          : agent === "idle"
            ? t("statusIdle")
            : "";
      const key =
        agent === "waiting"
          ? "onlineWaiting"
          : agent === "busy"
            ? "onlineBusy"
            : agent === "idle"
              ? "onlineIdle"
              : "online";
      el.title = t(key);
    } else {
      delete el.dataset.agent;
      el.textContent = t(state);
      el.title = t(state === "ended" ? "endedHint" : state);
    }
    el.setAttribute("aria-label", el.title);
  }
  async function rpc(message) {
    let res;
    // What the user asks for is never a reload loop, so it must not trip the guard.
    if (["submit", "cancel", "undo"].includes(message.action))
      reload.resetReloads();
    const problems = takeProblems();
    try {
      res = await fetch("/__midas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(
          problems.length ? { ...message, problems } : message,
        ),
        signal: AbortSignal.timeout(4000),
      });
    } catch {
      returnProblems(problems);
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
      if (res.status === 413 || res.status === 429) returnProblems(problems);
      let msg;
      try {
        const body = await res.json();
        if (typeof body?.error === "string" && body.error.trim())
          msg = body.error.trim().slice(0, 240);
      } catch {}
      throw Error(msg || t("rejected", res.status));
    }
    // Static and no-HMR managed modes bump X-Midas-Rev as fallback to SSE.
    const next = res.headers.get("x-midas-rev");
    if (next !== null) {
      const nextNum = Number(next);
      if (Number.isFinite(nextNum)) {
        const rawFiles = res.headers.get("x-midas-files");
        const files = rawFiles
          ? rawFiles.split(",").filter(Boolean)
          : undefined;
        reload.handleRev(nextNum, res.headers.get("x-midas-kind"), files);
      }
    }
    const {
      jobs,
      draft,
      review,
      branch,
      agent,
      undoId,
      recovering,
      telemetry,
      closing,
    } = await res.json();
    if (closing) {
      end();
      return;
    }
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
    renderRecovering(recovering);
    renderTelemetry(telemetry);
    render(jobs, undoId);
    onJobs?.(jobs);
    drafted(draft, review, branch);
  }
  // The thread follows new replies only while the reader is near its bottom, also when the panel resizes.
  const list = $("jobs");
  let pinned = true;
  list.onscroll = () =>
    (pinned = list.scrollHeight - list.scrollTop - list.clientHeight < 24);
  const listObserver = new ResizeObserver(() => {
    if (pinned) list.scrollTop = list.scrollHeight;
  });
  listObserver.observe(list);
  // Updates only what changed: screen readers hear new text once and reading position is kept.
  function render(jobs, undoId) {
    last = jobs;
    let fresh = false;
    let changed = false;
    const ids = new Set(jobs.map((j) => j.id));
    for (const [id, view] of rendered) {
      if (!ids.has(id)) {
        view.item.remove();
        rendered.delete(id);
        changed = true;
      }
    }
    for (const j of jobs) {
      if (hiddenSet.has(j.id)) continue;
      let view = rendered.get(j.id);
      if (!view) {
        const item = document.createElement("article"),
          prompt = document.createElement("p"),
          reply = document.createElement("div"),
          state = document.createElement("strong"),
          time = document.createElement("time"),
          text = document.createElement("span"),
          cancel = document.createElement("button"),
          undo = document.createElement("button");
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
        cancel.type = "button";
        cancel.textContent = t("cancel");
        cancel.onclick = () => rpc({ action: "cancel", id: j.id }).catch(error);
        undo.type = "button";
        undo.className = "undo-job";
        undo.textContent = t("undo");
        undo.hidden = true;
        undo.onclick = () => rpc({ action: "undo", id: j.id }).catch(error);
        reply.append(state, time, cancel, undo, text);
        item.append(prompt, reply);
        list.append(item);
        view = { item, state, text, cancel, undo };
        rendered.set(j.id, view);
        changed = true;
      }
      if (view.item.dataset.state !== j.status) {
        if (view.item.dataset.state === "active" && j.status === "done")
          reload.showResult();
        view.item.dataset.state = j.status;
        view.state.textContent = t(j.status);
        view.cancel.hidden = !["queued", "active"].includes(j.status);
        changed = true;
      }
      const hideUndo = !(j.status === "done" && j.id === undoId);
      if (view.undo.hidden !== hideUndo) {
        view.undo.hidden = hideUndo;
        changed = true;
      }
      if (view.text.textContent !== j.feedback) {
        view.text.textContent = j.feedback;
        changed = true;
      }
    }
    if (fresh) remember();
    const hideClear = !jobs.some((j) => finished(j) && !hiddenSet.has(j.id));
    if ($("clear").hidden !== hideClear) $("clear").hidden = hideClear;
    if (pinned && changed) list.scrollTop = list.scrollHeight;
  }
  function makeCopyButton(labelKey, textKey) {
    const btn = document.createElement("button");
    let copiedTimer = 0;
    btn.type = "button";
    btn.textContent = t(labelKey);
    btn.title = t(textKey);
    btn.onclick = async () => {
      const text = t(textKey);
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
          btn.focus();
        } catch {}
      }
      if (!ok) return;
      clearTimeout(copiedTimer);
      btn.textContent = t("copied");
      copiedTimer = setTimeout(() => {
        btn.textContent = t(labelKey);
      }, 2000);
    };
    timers.push(() => clearTimeout(copiedTimer));
    return btn;
  }
  // Agent replies happen in a draft: say so, with a link to review and apply it.
  const draftEl = $("draft");
  const draftText = document.createElement("span");
  const reviewLink = document.createElement("a");
  reviewLink.target = "_blank";
  reviewLink.rel = "noopener";
  reviewLink.textContent = t("reviewApply");
  draftEl.replaceChildren(draftText, reviewLink);
  let lastDraftKey = "";
  function drafted(count, review, branch) {
    const key = count + "|" + (review || "") + "|" + (branch || "");
    if (key === lastDraftKey) return;
    lastDraftKey = key;
    draftEl.hidden = !count;
    reviewLink.hidden = !review;
    if (review && reviewLink.href !== review) reviewLink.href = review;
    reviewLink.textContent = t(branch ? "reviewIncorporate" : "reviewApply");
    draftText.textContent = count
      ? branch
        ? count === 1
          ? t("branchOne", branch)
          : t("branchMany", count, branch)
        : t(count === 1 ? "draftOne" : "draftMany", count)
      : "";
    draftText.title = draftText.textContent;
  }
  // One calm, actionable hint for the whole queue when nobody claims a request.
  const idleEl = $("idle");
  const idleText = document.createElement("span");
  idleEl.replaceChildren(
    idleText,
    makeCopyButton("copyResume", "resumePrompt"),
  );
  let lastStale = false;
  function idle(jobs, agent) {
    const hasQueued = jobs.some((j) => j.status === "queued");
    if (agent !== "idle" || !hasQueued) idleSince = 0;
    else if (!idleSince) idleSince = Date.now();
    const stale = idleSince > 0 && Date.now() - idleSince > IDLE_MS;
    if (stale === lastStale) return;
    lastStale = stale;
    idleEl.hidden = !stale;
    idleText.textContent = stale ? t("agentIdle") : "";
  }
  let lastRecovering = null;
  function renderRecovering(on) {
    const active = Boolean(on);
    if (active === lastRecovering) return;
    lastRecovering = active;
    const el = $("recovering");
    if (el) {
      el.hidden = !active;
      el.textContent = active ? t("autoFixing") : "";
    }
    panel?.toggleAttribute("data-recovering", active);
  }
  let lastTelemetry = null;
  function renderTelemetry(state) {
    const show = !closed && state === "prompt";
    if (show === lastTelemetry) return;
    lastTelemetry = show;
    if (telemetryEl) telemetryEl.hidden = !show;
  }
  if ($("telemetryAllow"))
    $("telemetryAllow").onclick = () => {
      renderTelemetry("on");
      rpc({ action: "telemetry", enabled: true }).catch(error);
    };
  if ($("telemetryDeny"))
    $("telemetryDeny").onclick = () => {
      renderTelemetry("off");
      rpc({ action: "telemetry", enabled: false }).catch(error);
    };
  if (closeBtn) {
    closeBtn.hidden = !token;
    closeBtn.onclick = () => {
      if (closed) return;
      closeBtn.disabled = true;
      rpc({ action: "close" })
        .catch(() => {})
        .finally(() => end());
    };
  }
  function end() {
    if (closed) return;
    closed = true;
    reload.close();
    listObserver.disconnect();
    clearTimeout(pollTimer);
    document.removeEventListener("visibilitychange", stream);
    for (const stop of timers) stop();
    actionError = connError = "";
    if (closeBtn) closeBtn.hidden = true;
    renderTelemetry("off");
    status("ended");
    renderRecovering(false);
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
  // Poll fast while a request is in flight, slowly when idle or hidden; stream rev updates via SSE.
  function loop() {
    poll().finally(() => {
      if (!closed) {
        clearTimeout(pollTimer);
        pollTimer = setTimeout(
          loop,
          document.hidden ? 5000 : live ? 400 : 2000,
        );
      }
    });
  }
  // Browsers allow six connections per origin, so only a visible top page holds one.
  // The others learn of new revisions from the poll.
  function stream() {
    if (document.hidden) {
      reload.pause();
    } else {
      reload.watch();
      if (!busy && !closed) {
        clearTimeout(pollTimer);
        loop();
      }
    }
  }
  function start() {
    if (window.top === window) {
      stream();
      document.addEventListener("visibilitychange", stream);
    }
    if (!busy && !closed) loop();
  }
  return { rpc, error, start };
}
