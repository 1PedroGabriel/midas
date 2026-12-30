import { t } from "./i18n.js";

// Shows the agent's edits: swaps stylesheets in place, reloads for the rest, and
// pauses when a page reloads in a loop.
export function attachReload($, token, onForbidden) {
  let lastRev = null,
    reloading = false,
    closed = false,
    sseAbort = null,
    sseTimer = 0,
    reloadTimer = 0,
    sseRetry = 500;
  function hotSwapCss(nextRev, files) {
    // A <style> can import the edited file, and only a reload refreshes that.
    for (const sheet of document.styleSheets) {
      if (sheet.ownerNode?.localName !== "style") continue;
      try {
        for (const r of sheet.cssRules) {
          if (r instanceof CSSImportRule) return false;
          if (
            typeof CSSLayerStatementRule === "undefined" ||
            !(r instanceof CSSLayerStatementRule)
          )
            break;
        }
      } catch {}
    }
    const links = [];
    for (const link of document.querySelectorAll('link[rel~="stylesheet"]')) {
      const href = link.getAttribute("href");
      if (!href) continue;
      try {
        const url = new URL(href, location.href);
        if (url.origin !== location.origin) continue;
        links.push({ link, url });
      } catch {}
    }
    if (!links.length) return false;
    // When specific CSS source files changed, only hot-swap if at least one same-origin
    // <link> actually references one of them (compiled/hashed bundles need a full reload).
    if (Array.isArray(files) && files.length) {
      const matched = links.some(({ url }) =>
        files.some((f) => {
          const low = url.pathname.toLowerCase(),
            name = String(f).toLowerCase();
          return low.endsWith("/" + name) || low === name;
        }),
      );
      if (!matched) return false;
    }
    for (const { link, url } of links) {
      url.searchParams.set("_midas", String(nextRev));
      link.href = url.toString();
    }
    return true;
  }
  const reloadGuardEl = $("reloadGuard");
  function resetReloads() {
    try {
      sessionStorage.removeItem("midas:reloads");
    } catch {}
  }
  function reloadNow() {
    resetReloads();
    reloadGuardEl.hidden = true;
    location.reload();
  }
  function showReloadGuard() {
    const text = document.createElement("span");
    text.textContent = t("reloadPaused");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = t("reloadNow");
    btn.onclick = reloadNow;
    reloadGuardEl.replaceChildren(text, btn);
    reloadGuardEl.hidden = false;
  }
  function handleRev(nextRev, kind, files) {
    if (lastRev === null) {
      lastRev = nextRev;
      return;
    }
    if (nextRev <= lastRev || reloading) return;
    // A skipped rev may have been a page change, so only the very next one can hot-swap.
    const consecutive = nextRev === lastRev + 1;
    lastRev = nextRev;
    if (kind === "css" && consecutive && hotSwapCss(nextRev, files)) return;
    const now = Date.now();
    let recent = [];
    try {
      const raw = JSON.parse(sessionStorage.getItem("midas:reloads") || "[]");
      if (Array.isArray(raw))
        recent = raw.filter((ts) => typeof ts === "number" && now - ts < 12000);
    } catch {}
    if (recent.length >= 2) {
      reloading = false;
      showReloadGuard();
      return;
    }
    recent.push(now);
    try {
      sessionStorage.setItem("midas:reloads", JSON.stringify(recent));
    } catch {}
    reloading = true;
    // Let a sentence being typed end first, but not for long.
    const latest = Date.now() + 5000;
    (function reload() {
      if (closed) return;
      const wait = Math.min(typedAt + 1000, latest) - Date.now();
      if (wait > 0) reloadTimer = setTimeout(reload, wait);
      else location.reload();
    })();
  }
  let typedAt = 0;
  $("prompt").addEventListener("input", () => (typedAt = Date.now()));
  // The page's stream of new revisions.
  async function watchEvents() {
    if (closed || reloading) return;
    sseAbort?.abort();
    const ac = new AbortController();
    sseAbort = ac;
    try {
      const res = await fetch("/__midas/events", {
        headers: { Authorization: "Bearer " + token },
        signal: ac.signal,
      });
      if (res.status === 403) {
        onForbidden();
        return;
      }
      if (res.status === 404 || res.status === 405) return;
      if (!res.ok || !res.body) throw Error("SSE unavailable");
      sseRetry = 500;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (!closed && !ac.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const frames = buf.split(/\r?\n\r?\n/);
        buf = frames.pop() || "";
        for (const frame of frames) {
          for (const line of frame.split(/\r?\n/)) {
            if (!line.startsWith("data:")) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim());
              if (typeof evt?.rev === "number" && Number.isFinite(evt.rev))
                handleRev(
                  evt.rev,
                  evt.kind === "css" ? "css" : "page",
                  evt.files,
                );
            } catch {}
          }
        }
      }
    } catch {}
    if (!closed && !reloading && !ac.signal.aborted) {
      sseTimer = setTimeout(watchEvents, sseRetry);
      sseRetry = Math.min(sseRetry * 2, 10000);
    }
  }
  function pause() {
    sseAbort?.abort();
    clearTimeout(sseTimer);
  }
  return {
    handleRev,
    resetReloads,
    // Many quick edits can pause reloads: the finished result shows anyway.
    showResult: () => reloadGuardEl.hidden || reloadNow(),
    watch: watchEvents,
    pause,
    close() {
      closed = true;
      clearTimeout(reloadTimer);
      pause();
      reloadGuardEl.hidden = true;
    },
  };
}
