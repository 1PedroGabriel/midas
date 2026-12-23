import { t } from "./i18n.js";
import { visible, draw } from "./geometry.js";
import { hitTarget, isIcon } from "./icons.js";
export function attachPicker({
  host,
  panel,
  $,
  selection,
  select,
  reconcile,
  cancelSync,
  isClosed,
}) {
  let mode = "pick",
    start,
    hover,
    returnTo,
    raf = 0,
    activeModal = null,
    savedTouch;
  const active = () => mode !== "browse" && !$("body").hidden && !isClosed?.();
  function schedule() {
    if (!raf && active()) raf = requestAnimationFrame(paint);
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
      $("marks").replaceChildren();
      return;
    }
    syncHost();
    const nodes = [
      ...selection(),
      ...(hover && !selection().includes(hover) ? [hover] : []),
    ];
    const marks = $("marks");
    while (marks.children.length > nodes.length) marks.lastChild.remove();
    nodes.forEach((n, i) => {
      let mark = marks.children[i];
      if (!mark) {
        mark = document.createElement("div");
        mark.className = "mark";
        mark.append(document.createElement("i"));
        marks.append(mark);
      }
      const box = visible(n),
        size = n.getBoundingClientRect();
      const label =
        i < selection().length
          ? String(i + 1)
          : n.localName +
            " · " +
            Math.round(size.width) +
            "×" +
            Math.round(size.height);
      if (mark.firstChild.textContent !== label)
        mark.firstChild.textContent = label;
      draw(mark, box);
      // Labels sit above the box; at the viewport top they go below it, or inside when it fills the screen.
      const top = !!box && box.y < 20;
      mark.toggleAttribute(
        "data-below",
        top && box.y + box.height < innerHeight - 20,
      );
      mark.toggleAttribute(
        "data-inside",
        top && box.y + box.height >= innerHeight - 20,
      );
      mark.toggleAttribute("data-end", !!box && box.x + 180 > innerWidth);
    });
    if (selection().length || start) schedule();
  }
  function setMode(value) {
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
    if (mode === "crop" && value !== "crop")
      $("info").textContent = selection().length
        ? t("selected", selection().length)
        : t("idle");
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
    if (active()) paint();
    else {
      cancelAnimationFrame(raf);
      raf = 0;
      $("marks").replaceChildren();
    }
  }
  for (const k of ["pick", "browse", "crop"]) $(k).onclick = () => setMode(k);
  $("fold").addEventListener("click", () => {
    if (active()) schedule();
    else {
      cancelAnimationFrame(raf);
      raf = 0;
      $("marks").replaceChildren();
    }
  });
  new MutationObserver((list) => {
    if (
      !host.isConnected ||
      list.some(
        (m) =>
          m.target.localName === "dialog" ||
          m.target.hasAttribute?.("popover") ||
          [...m.addedNodes, ...m.removedNodes].some(
            (n) =>
              n.nodeType === 1 &&
              (n.localName === "dialog" ||
                n.hasAttribute?.("popover") ||
                n.querySelector?.("dialog, [popover]")),
          ),
      )
    )
      syncHost();
    if (active() && (selection().length || hover || start)) schedule();
  }).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["open"],
  });
  window.addEventListener("scroll", schedule, {
    capture: true,
    passive: true,
  });
  window.addEventListener("resize", schedule, { passive: true });
  window.addEventListener(
    "toggle",
    (e) => {
      if (e.target?.nodeType === 1) syncHost();
    },
    true,
  );
  function region(e) {
    return {
      x: Math.min(start.x, e.clientX),
      y: Math.min(start.y, e.clientY),
      width: Math.abs(start.x - e.clientX),
      height: Math.abs(start.y - e.clientY),
    };
  }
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
        if (mode === "browse" || (!start && e.composedPath().includes(host))) {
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
        const target = hitTarget(e.clientX, e.clientY, host, e.altKey);
        if (type === "pointermove") {
          if (start) {
            draw($("cropBox"), region(e));
            schedule();
          } else {
            const nextHover = mode === "pick" ? target : null;
            if (nextHover !== hover) {
              hover = nextHover;
              schedule();
            }
          }
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (type === "pointerdown" && mode === "crop")
          start = { x: e.clientX, y: e.clientY };
        if (type === "pointerup" && start) {
          const a = region(e);
          setMode("pick");
          // Outermost elements only: a card counts once, not once per nested child.
          const kept = [];
          for (const n of document.querySelectorAll("body *")) {
            if (n === host || kept.some((k) => k.contains(n))) continue;
            if (n.ownerSVGElement && isIcon(n.ownerSVGElement)) continue;
            const b = visible(n);
            if (
              !b ||
              b.x < a.x ||
              b.y < a.y ||
              b.x + b.width > a.x + a.width ||
              b.y + b.height > a.y + a.height
            )
              continue;
            if (
              n.contains(hitTarget(b.x + b.width / 2, b.y + b.height / 2, host))
            )
              kept.push(n);
          }
          select(kept);
        } else if (type === "pointerup" && mode === "pick" && target) {
          select(
            e.shiftKey
              ? selection().includes(target)
                ? selection().filter((n) => n !== target)
                : [...selection(), target]
              : [target],
          );
          if ($("body").hidden) $("fold").click();
        }
      },
      true,
    );
  }
  window.addEventListener(
    "keydown",
    (e) => {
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
        else if (mode !== "browse" && !inEditable && selection().length)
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
        !inPanel &&
        !e.altKey &&
        (e.ctrlKey || e.metaKey) &&
        e.code === "KeyZ"
      ) {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      }
    },
    true,
  );

  let savedMode;
  try {
    savedMode = sessionStorage.getItem("midas:mode");
  } catch {}
  if (savedMode === "browse") setMode("browse");
  else paint();
  return { schedule };
}
