import { t } from "./i18n.js";
import { visible, draw } from "./geometry.js";
import { hitTarget, isIcon } from "./icons.js";
export function attachPicker({
  host,
  panel,
  $,
  selection,
  region: getRegion,
  select,
  renderInfo,
  reconcile,
  openTweaks,
  cancelSync,
  isClosed,
}) {
  let mode = "pick",
    start,
    hover,
    returnTo,
    raf = 0,
    idleTimer = 0,
    idleDelay = 500,
    hoverRaf = 0,
    pendingHover = null,
    lastLayout = "",
    stillFrames = 0,
    activeModal = null,
    savedTouch;
  const ac = new AbortController();
  const observed = new Set();
  const resizer =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => schedule())
      : null;
  function watchSelection(sel) {
    if (!resizer) return;
    let changed = sel.length !== observed.size;
    if (!changed)
      for (const n of sel)
        if (!observed.has(n)) {
          changed = true;
          break;
        }
    if (!changed) return;
    resizer.disconnect();
    observed.clear();
    for (const n of sel) {
      observed.add(n);
      resizer.observe(n);
    }
  }
  const active = () => mode !== "browse" && !$("body").hidden && !isClosed?.();
  function schedule() {
    clearTimeout(idleTimer);
    idleTimer = 0;
    idleDelay = 500;
    if (!raf && active()) raf = requestAnimationFrame(paint);
  }
  function stopPaint() {
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(idleTimer);
    idleTimer = 0;
    idleDelay = 500;
    cancelAnimationFrame(hoverRaf);
    hoverRaf = 0;
    pendingHover = null;
    lastLayout = "";
    stillFrames = 0;
  }
  function syncHost() {
    const modals = document.querySelectorAll(
      "dialog:modal, [popover]:popover-open",
    );
    const modal = modals.length ? modals[modals.length - 1] : null;
    const target = modal || document.body;
    if (!target || (modal === activeModal && host.parentElement === target))
      return;
    activeModal = modal;
    const focused = host.shadowRoot?.activeElement;
    const scrollEl = $("scroll"),
      jobsEl = $("jobs");
    const sx = scrollEl.scrollLeft,
      sy = scrollEl.scrollTop;
    const jx = jobsEl.scrollLeft,
      jy = jobsEl.scrollTop;
    target.append(host);
    scrollEl.scrollTo(sx, sy);
    jobsEl.scrollTo(jx, jy);
    if (focused && typeof focused.focus === "function")
      focused.focus({ preventScroll: true });
  }
  function paint() {
    raf = 0;
    if (!active()) {
      watchSelection([]);
      $("marks").replaceChildren();
      return;
    }
    const sel = selection();
    const area = getRegion?.() || null;
    watchSelection(sel);
    const nodes = [...sel, ...(hover && !sel.includes(hover) ? [hover] : [])];
    // Read pass: measure all boxes with a shared per-frame ancestor clip cache (no layout thrashing).
    const clipCache = new Map();
    const measured = nodes.map((n, i) => {
      const box = visible(n, clipCache);
      const isHover = i >= sel.length;
      const label = !isHover
        ? String(i + 1)
        : n.localName +
          " · " +
          Math.round(box ? box.rawWidth : n.getBoundingClientRect().width) +
          "×" +
          Math.round(box ? box.rawHeight : n.getBoundingClientRect().height);
      return { box, isHover, label };
    });
    const vw = innerWidth,
      vh = innerHeight;
    // Write pass: update overlay DOM in one batch.
    const total = nodes.length + (area ? 1 : 0);
    const marks = $("marks");
    while (marks.children.length > total) marks.lastChild.remove();
    let layout = "";
    measured.forEach(({ box, isHover, label }, i) => {
      let mark = marks.children[i];
      if (!mark) {
        mark = document.createElement("div");
        mark.className = "mark";
        mark.append(document.createElement("i"));
        marks.append(mark);
      }
      mark.toggleAttribute("data-hover", isHover);
      mark.removeAttribute("data-region");
      if (mark.firstChild.textContent !== label)
        mark.firstChild.textContent = label;
      draw(mark, box);
      layout += box
        ? box.x + "," + box.y + "," + box.width + "," + box.height + ";"
        : "-;";
      // Labels sit above the box; at the viewport top they go below it, or inside when it fills the screen.
      const top = !!box && box.y < 24;
      mark.toggleAttribute("data-below", top && box.y + box.height < vh - 24);
      mark.toggleAttribute("data-inside", top && box.y + box.height >= vh - 24);
      mark.toggleAttribute("data-end", !!box && box.x + 180 > vw);
    });
    if (area) {
      let mark = marks.children[nodes.length];
      if (!mark) {
        mark = document.createElement("div");
        mark.className = "mark";
        mark.append(document.createElement("i"));
        marks.append(mark);
      }
      const box = {
        x: area.box[0],
        y: area.box[1],
        width: area.box[2],
        height: area.box[3],
      };
      mark.removeAttribute("data-hover");
      mark.setAttribute("data-region", "");
      const label = t("regionLabel", box.width, box.height);
      if (mark.firstChild.textContent !== label)
        mark.firstChild.textContent = label;
      draw(mark, box);
      mark.toggleAttribute("data-below", box.y < 24);
      mark.removeAttribute("data-inside");
      mark.toggleAttribute("data-end", box.x + 180 > vw);
    }
    if (sel.length && !document.hidden) {
      if (layout !== lastLayout) {
        lastLayout = layout;
        stillFrames = 0;
        schedule();
      } else if (++stillFrames < 2) {
        schedule();
      } else {
        idleTimer = setTimeout(() => {
          idleTimer = 0;
          if (!raf && active()) raf = requestAnimationFrame(paint);
        }, idleDelay);
        idleDelay = Math.min(idleDelay * 2, 4000);
      }
    } else {
      lastLayout = "";
      stillFrames = 0;
      idleDelay = 500;
    }
  }
  function setMode(value) {
    if (isClosed?.() && value !== "browse") return;
    if (value === "browse") cancelSync();
    if (value === "pick" && mode === "browse") reconcile();
    if (mode === "crop" && value !== "crop" && savedTouch) {
      document.documentElement.style.setProperty(
        "touch-action",
        savedTouch[0],
        savedTouch[1],
      );
      savedTouch = null;
    } else if (value === "crop" && mode !== "crop") {
      const s = document.documentElement.style;
      savedTouch = [
        s.getPropertyValue("touch-action"),
        s.getPropertyPriority("touch-action"),
      ];
      s.setProperty("touch-action", "none", "important");
    }
    panel.toggleAttribute("data-browse", value === "browse");
    const leavingCrop = mode === "crop" && value !== "crop";
    mode = value;
    if (mode !== "crop")
      try {
        sessionStorage.setItem("midas:mode", mode);
      } catch {}
    start = hover = null;
    $("cropBox").hidden = true;
    for (const k of ["pick", "browse", "crop"]) {
      $(k).classList.toggle("on", k === mode);
      $(k).setAttribute("aria-pressed", String(k === mode));
    }
    if (mode === "crop") $("info").textContent = t("cropping");
    else if (leavingCrop) renderInfo?.();
    if (active()) {
      syncHost();
      paint();
    } else {
      stopPaint();
      watchSelection([]);
      $("marks").replaceChildren();
    }
  }
  for (const k of ["pick", "browse", "crop"]) $(k).onclick = () => setMode(k);
  $("fold").addEventListener("click", () => {
    if (active()) schedule();
    else {
      stopPaint();
      watchSelection([]);
      $("marks").replaceChildren();
    }
  });
  let hostSyncQueued = false;
  function queueSyncHost() {
    if (hostSyncQueued) return;
    hostSyncQueued = true;
    queueMicrotask(() => {
      hostSyncQueued = false;
      syncHost();
    });
  }
  const dialogs = document.getElementsByTagName("dialog");
  const needsHostSync = (records) => {
    if (activeModal && !activeModal.isConnected) return true;
    const hasDialogs = dialogs.length > 0;
    for (const r of records) {
      if (r.type === "attributes") {
        const tag = r.target?.localName;
        if (tag === "dialog" || r.target?.hasAttribute?.("popover"))
          return true;
        continue;
      }
      if (!hasDialogs) continue;
      for (const n of r.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.localName === "dialog" || n.querySelector?.("dialog"))
          return true;
      }
    }
    return false;
  };
  const mo = new MutationObserver((records) => {
    if (isClosed?.()) return;
    if (!host.isConnected) syncHost();
    else if (needsHostSync(records)) queueSyncHost();
    if (active() && (selection().length || hover || start)) schedule();
  });
  mo.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["open"],
  });
  window.addEventListener("scroll", schedule, {
    capture: true,
    passive: true,
    signal: ac.signal,
  });
  window.addEventListener("resize", schedule, {
    passive: true,
    signal: ac.signal,
  });
  window.addEventListener(
    "toggle",
    (e) => {
      if (
        !isClosed?.() &&
        e.target?.nodeType === 1 &&
        e.target.hasAttribute("popover")
      )
        syncHost();
    },
    { capture: true, signal: ac.signal },
  );
  function region(e) {
    return {
      x: Math.min(start.x, e.clientX),
      y: Math.min(start.y, e.clientY),
      width: Math.abs(start.x - e.clientX),
      height: Math.abs(start.y - e.clientY),
    };
  }
  let cropRaf = 0,
    pendingCrop = null;
  for (const type of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "click",
    "mousedown",
    "mouseup",
    "pointercancel",
  ]) {
    window.addEventListener(
      type,
      (e) => {
        if (
          isClosed?.() ||
          mode === "browse" ||
          ($("body").hidden && !start) ||
          (!start && (e.target === host || host.contains(e.target)))
        ) {
          if (hover) {
            hover = null;
            schedule();
          }
          return;
        }
        if (type === "pointercancel") {
          if (mode === "crop") setMode("pick");
          return;
        }
        if (type !== "pointermove" && e.button !== 0) return;
        if ((type === "pointerdown" || type === "pointerup") && !e.isPrimary)
          return;
        if (type === "pointermove") {
          if (start) {
            pendingCrop = region(e);
            if (!cropRaf) {
              cropRaf = requestAnimationFrame(() => {
                cropRaf = 0;
                if (start && pendingCrop) draw($("cropBox"), pendingCrop);
              });
            }
          } else if (mode === "pick") {
            pendingHover = { x: e.clientX, y: e.clientY, alt: e.altKey };
            if (!hoverRaf) {
              hoverRaf = requestAnimationFrame(() => {
                hoverRaf = 0;
                const pt = pendingHover;
                pendingHover = null;
                if (!pt || mode !== "pick" || start || !active()) return;
                const nextHover = hitTarget(pt.x, pt.y, host, pt.alt);
                if (nextHover !== hover) {
                  hover = nextHover;
                  schedule();
                }
              });
            }
          } else if (hover) {
            hover = null;
            schedule();
          }
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === "pointerdown" && mode === "crop")
          start = { x: e.clientX, y: e.clientY };
        if (type === "pointerup" && start) {
          cancelAnimationFrame(cropRaf);
          cropRaf = 0;
          pendingCrop = null;
          const a = region(e);
          setMode("pick");
          // Top-down traversal prunes host, SVG icons, and subtrees of already-kept elements,
          // and stops as soon as the 40-item cap (+1 for wasLimited) is exceeded.
          const kept = [],
            clipCache = new Map(),
            ax2 = a.x + a.width,
            ay2 = a.y + a.height;
          const walkCrop = (parent) => {
            for (const n of parent.children) {
              if (kept.length > 40) return;
              if (n === host) continue;
              const raw = n.getBoundingClientRect();
              if (raw.width > 0 && raw.height > 0) {
                const intersects =
                  raw.right >= a.x &&
                  raw.left <= ax2 &&
                  raw.bottom >= a.y &&
                  raw.top <= ay2;
                if (intersects) {
                  const b = visible(n, clipCache);
                  if (
                    b &&
                    b.x >= a.x &&
                    b.y >= a.y &&
                    b.x + b.width <= ax2 &&
                    b.y + b.height <= ay2
                  ) {
                    const hit = document.elementFromPoint(
                      b.x + b.width / 2,
                      b.y + b.height / 2,
                    );
                    if (hit && hit !== host && n.contains(hit)) {
                      kept.push(n);
                      continue;
                    }
                  }
                }
              }
              if (n instanceof SVGElement && isIcon(n)) continue;
              if (n.children.length) walkCrop(n);
            }
          };
          walkCrop(document.body);
          if (kept.length > 0) {
            select(kept);
          } else if (a.width >= 12 && a.height >= 12) {
            const hit = hitTarget(a.x + a.width / 2, a.y + a.height / 2, host);
            const container =
              hit && hit !== host && hit !== document.documentElement
                ? hit
                : document.body;
            const cBox =
              container !== document.body
                ? visible(container, clipCache)
                : null;
            const area = {
              box: [
                Math.round(a.x),
                Math.round(a.y),
                Math.round(a.width),
                Math.round(a.height),
              ],
              ...(cBox && {
                inContainer: [
                  Math.round(((a.x - cBox.x) / Math.max(1, cBox.width)) * 100) /
                    100,
                  Math.round(
                    ((a.y - cBox.y) / Math.max(1, cBox.height)) * 100,
                  ) / 100,
                ],
              }),
            };
            select(container !== document.body ? [container] : [], area);
            if ($("body").hidden) $("fold").click();
          } else {
            select([]);
          }
        } else if (type === "pointerup" && mode === "pick") {
          const target = hitTarget(e.clientX, e.clientY, host, e.altKey);
          if (target) {
            select(
              e.shiftKey
                ? selection().includes(target)
                  ? selection().filter((n) => n !== target)
                  : [...selection(), target]
                : [target],
            );
            if ($("body").hidden) $("fold").click();
          }
        }
      },
      { capture: true, signal: ac.signal },
    );
  }
  window.addEventListener(
    "keydown",
    (e) => {
      if (isClosed?.()) return;
      // Keys typed into the page belong to the app; only the panel owns Esc and Ctrl+Enter.
      const path = e.composedPath();
      const inPanel = path.includes(host);
      const target = path[0];
      const inEditable =
        target?.nodeType === 1 &&
        (target.localName === "input" ||
          target.localName === "textarea" ||
          target.isContentEditable ||
          Boolean(
            target.closest?.(
              '[contenteditable]:not([contenteditable="false"])',
            ),
          ));
      if (e.key === "Escape" && !inPanel) {
        if (mode === "crop") setMode("pick");
        else if (
          mode !== "browse" &&
          !inEditable &&
          (selection().length || getRegion?.())
        )
          select([]);
        return;
      }
      // e.code, because Option+letter on macOS changes e.key.
      const plainAlt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
      const shortcut = { KeyI: "pick", KeyR: "crop", KeyN: "browse" }[e.code];
      if (plainAlt && shortcut && !inEditable) {
        e.preventDefault();
        setMode(shortcut);
      }
      // Alt+S selects the focused page element and moves into the panel; pressed again, it goes back.
      if (plainAlt && e.code === "KeyS" && (inPanel || !inEditable)) {
        e.preventDefault();
        if (inPanel) return returnTo?.isConnected && returnTo.focus();
        const el = document.activeElement;
        if (!el || el === document.body || el === document.documentElement) {
          $("notice").textContent = t("noFocus");
          return;
        }
        returnTo = el;
        if ($("notice").textContent === t("noFocus"))
          $("notice").textContent = "";
        setMode("pick");
        select([el]);
        if ($("body").hidden) $("fold").click();
        openTweaks?.();
        const field =
          el instanceof SVGElement
            ? $("vector")?.querySelector("input:not([type='color'])") ||
              $("vector")?.querySelector("input") ||
              $("background-color")
            : $("background-color");
        const details = field?.closest("details");
        if (details) details.open = true;
        field?.focus();
      }
      // Alt+arrows stay native inside <select>, editable page fields, and panel textareas.
      const isSelect = target?.localName === "select";
      const isTextarea = target?.localName === "textarea";
      if (
        plainAlt &&
        mode !== "browse" &&
        selection().length &&
        !isSelect &&
        (inPanel ? !isTextarea && !target?.isContentEditable : !inEditable)
      ) {
        if (e.code === "ArrowUp") {
          e.preventDefault();
          $("parent").click();
        }
        const children = selection()
          .map((n) => n.firstElementChild)
          .filter(Boolean);
        if (e.code === "ArrowDown" && children.length) {
          e.preventDefault();
          select(children);
        }
      }
      if (
        inPanel &&
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        e.key === "Enter" &&
        !target?.matches?.("button, a, summary")
      ) {
        e.preventDefault();
        $("send").click();
      }
      if (
        mode !== "browse" &&
        (!inPanel || !inEditable) &&
        !e.altKey &&
        (e.ctrlKey || e.metaKey) &&
        e.code === "KeyZ"
      ) {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      }
    },
    { capture: true, signal: ac.signal },
  );

  let savedMode;
  try {
    savedMode = sessionStorage.getItem("midas:mode");
  } catch {}
  syncHost();
  if (savedMode === "browse") setMode("browse");
  else paint();
  return {
    schedule,
    close() {
      stopPaint();
      cancelAnimationFrame(cropRaf);
      ac.abort();
      mo.disconnect();
      resizer?.disconnect();
    },
  };
}
