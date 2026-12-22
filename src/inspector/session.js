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
  if (/^#midas=[a-f0-9]{64}$/.test(location.hash)) {
    token = location.hash.slice("#midas=".length);
    try {
      sessionStorage.setItem(key, token);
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
  const hash = /^#midas=[a-f0-9]{64}$/.test(location.hash) ? "" : location.hash;
  const draftKey = "midas:draft:" + location.pathname + location.search + hash;
  let pendingTargets = null,
    pendingChanges = {};

  function saveDraft() {
    if (!token) return;
    const current = selection();
    if (current.length) pendingTargets = null;
    const targets = current.length
      ? current.map(({ path, source, tag, record }) => ({
          record,
          path,
          source,
          tag,
        }))
      : pendingTargets || [];
    try {
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          prompt: $("prompt").value,
          scope: $("scope").value,
          targets,
          changes:
            current.length || !pendingTargets ? changes() : pendingChanges,
        }),
      );
    } catch {}
  }
  $("prompt").oninput = saveDraft;
  $("scope").addEventListener("change", saveDraft);
  function restoreDraft(attempt = 0) {
    if (!token || selection().length) return;
    let raw;
    try {
      raw = sessionStorage.getItem(draftKey);
    } catch {}
    if (!raw) return;
    try {
      const { prompt, scope, targets, changes: css } = JSON.parse(raw);
      if (attempt === 0) {
        if (typeof prompt === "string") $("prompt").value = prompt;
        if (scope === "instance" || scope === "shared")
          $("scope").value = scope;
      }
      if (!Array.isArray(targets) || !targets.length) return;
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
            source(n) === (targets[i].source ?? null),
        )
      ) {
        pendingTargets = null;
        select(nodes, css);
        $("info").title = t("restored");
      } else if (attempt < 20) {
        pendingTargets = targets;
        pendingChanges = css;
        setTimeout(() => restoreDraft(attempt + 1), 100);
      } else {
        pendingTargets = null;
        $("info").textContent = t("pageChanged");
      }
    } catch {
      pendingTargets = null;
      try {
        sessionStorage.removeItem(draftKey);
      } catch {}
    }
  }

  return { token, saveDraft, restoreDraft };
}
