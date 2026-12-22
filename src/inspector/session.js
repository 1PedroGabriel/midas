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
export function attachDraft($, selection, select) {
  const key = "midas:session";
  if (/^#midas=[a-f0-9]{64}$/.test(location.hash)) {
    sessionStorage.setItem(key, location.hash.slice("#midas=".length));
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search,
    );
  }
  const token = sessionStorage.getItem(key);
  const draftKey = "midas:draft:" + location.pathname;

  function saveDraft() {
    if (!token) return;
    const targets = selection().map(({ path, source, tag, record }) => ({
      record,
      path,
      source,
      tag,
    }));
    sessionStorage.setItem(
      draftKey,
      JSON.stringify({
        prompt: $("prompt").value,
        scope: $("scope").value,
        targets,
      }),
    );
  }
  $("prompt").oninput = saveDraft;
  $("scope").addEventListener("change", saveDraft);
  function restoreDraft(attempt = 0) {
    if (!token || selection().length) return;
    const raw = sessionStorage.getItem(draftKey);
    if (!raw) return;
    try {
      const { prompt, scope, targets } = JSON.parse(raw);
      $("prompt").value = prompt;
      $("scope").value = scope;
      if (!targets.length) return;
      const nodes = targets.map((t) =>
        t.record ? resolveRecord(t) : document.querySelector(t.path),
      );
      if (
        nodes.every(
          (n, i) =>
            n &&
            n.localName === targets[i].tag &&
            targets[i].source &&
            source(n) === targets[i].source,
        )
      ) {
        select(nodes);
        $("info").title = t("restored");
      } else if (attempt < 20) {
        setTimeout(() => restoreDraft(attempt + 1), 100);
      } else {
        $("info").textContent = t("pageChanged");
      }
    } catch {
      sessionStorage.removeItem(draftKey);
    }
  }

  return { token, saveDraft, restoreDraft };
}
