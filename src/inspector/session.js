import { t } from "./i18n.js";
import { resolveRecord, source } from "./identity.js";
export function attachExport($, payload) {
  $("save").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { prompt: $("prompt").value, selection: payload() },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.download = "midas.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}
export function attachDraft($, selection, changes, select) {
  const key = "midas:session";
  let token = null;
  let autoVision = false;
  const hashMatch = location.hash.match(
    /^#midas=([a-f0-9]{64})(?:&vision=(1))?$/,
  );
  if (hashMatch) {
    token = hashMatch[1];
    try {
      sessionStorage.setItem(key, token);
      sessionStorage.removeItem("midas:mode");
      if (hashMatch[2] === "1")
        sessionStorage.setItem("midas:autovision", "1");
    } catch {}
    try {
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
    } catch {}
  }
  if (!token)
    try {
      token = sessionStorage.getItem(key);
    } catch {}
  try {
    if (sessionStorage.getItem("midas:autovision") === "1") {
      autoVision = true;
      sessionStorage.removeItem("midas:autovision");
    }
  } catch {}
  // Read on each use: a single-page app changes the address without a reload.
  const draftKey = () =>
    "midas:draft:" +
    location.pathname +
    location.search +
    (/^#midas=[a-f0-9]{64}(?:&vision=1)?$/.test(location.hash)
      ? ""
      : location.hash);
  let pendingTargets = null,
    pendingChanges = {},
    stored;
  try {
    stored = JSON.parse(sessionStorage.getItem(draftKey()));
  } catch {}
  if (token && stored) {
    // Typing before the page has loaded must not overwrite what waits to be restored.
    if (Array.isArray(stored.targets) && stored.targets.length) {
      pendingTargets = stored.targets;
      pendingChanges = stored.changes;
    }
    if (typeof stored.prompt === "string") $("prompt").value = stored.prompt;
    if (stored.scope === "instance" || stored.scope === "shared")
      $("scope").value = stored.scope;
    if (Array.isArray(stored.caret)) {
      $("prompt").focus({ preventScroll: true });
      $("prompt").setSelectionRange(...stored.caret);
    }
  }

  let saveTimer = 0;
  function writeDraft(leaving) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (!token) return;
    const current = selection();
    if (current.length) pendingTargets = null;
    const targets = current.length
      ? current.map(({ path, source, tag, record, classes }) => ({
          record,
          path,
          source,
          tag,
          classes,
        }))
      : pendingTargets || [];
    try {
      sessionStorage.setItem(
        draftKey(),
        JSON.stringify({
          prompt: $("prompt").value,
          ...(leaving === true &&
            $("prompt").matches(":focus") && {
              caret: [$("prompt").selectionStart, $("prompt").selectionEnd],
            }),
          scope: $("scope").value,
          targets,
          changes:
            current.length || !pendingTargets ? changes() : pendingChanges,
        }),
      );
    } catch {}
  }
  function saveDraft(leaving, immediate = false) {
    if (!token) return;
    if (leaving === true || immediate) return writeDraft(leaving);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => writeDraft(false), 150);
  }
  $("prompt").oninput = () => saveDraft();
  $("scope").addEventListener("change", () => saveDraft(false, true));
  window.addEventListener("pagehide", () => saveDraft(true));
  // An edit above the element moves its line: accept it when nothing else looks the same.
  function moved(target, n) {
    const place = (s) => s && s.replace(/:\d+(:\d+)$/, "$1");
    const like = (el) =>
      place(source(el)) === place(target.source) &&
      [...el.classList].join(" ") ===
        String(target.classes ?? "")
          .split(/\s+/)
          .filter(Boolean)
          .join(" ");
    return (
      Boolean(target.source) &&
      like(n) &&
      [...document.getElementsByTagName(target.tag)].filter(like).length === 1
    );
  }
  function restoreDraft(attempt = 0) {
    if (!token || !pendingTargets || selection().length) return;
    const targets = pendingTargets,
      css = pendingChanges;
    try {
      const nodes = targets.map((t) =>
        t.record
          ? resolveRecord(t)
          : typeof t.path === "string" &&
              t.path.startsWith("body > ") &&
              t.path !== "body > "
            ? document.querySelector(t.path)
            : null,
      );
      if (
        nodes.every(
          (n, i) =>
            n &&
            n.localName === targets[i].tag &&
            (source(n) === (targets[i].source ?? null) || moved(targets[i], n)),
        )
      ) {
        pendingTargets = null;
        select(nodes, css);
        $("info").title = t("restored");
      } else if (attempt < 20) setTimeout(() => restoreDraft(attempt + 1), 100);
      // The edits stay stored: the element may be back after the next reload.
      else $("info").textContent = t("pageChanged");
    } catch {
      pendingTargets = null;
      saveDraft();
    }
  }

  return { token, saveDraft, restoreDraft, autoVision };
}
