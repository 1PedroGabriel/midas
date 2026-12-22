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
}) {
  let mode = "pick",
    start,
    hover,
    returnTo;
  function paint() {
    const modal = [...document.querySelectorAll("dialog:modal")].at(-1);
    if (host.parentElement !== (modal || document.body))
      (modal || document.body).append(host);
    const nodes =
      mode === "browse"
        ? []
        : [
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
    requestAnimationFrame(paint);
  }
  function setMode(value) {
    if (value === "browse") cancelSync();
    if (value === "pick" && mode === "browse") reconcile();
    panel.toggleAttribute("data-browse", value === "browse");
    if (mode === "crop" && value !== "crop")
      $("info").textContent = selection().length
        ? t("selected", selection().length)
        : t("idle");
    mode = value;
    start = hover = null;
    $("cropBox").hidden = true;
    for (const k of ["pick", "browse", "crop"]) {
      $(k).classList.toggle("on", k === mode);
      $(k).setAttribute("aria-pressed", String(k === mode));
    }
    if (mode === "crop") $("info").textContent = t("cropping");
  }
  for (const k of ["pick", "browse", "crop"]) $(k).onclick = () => setMode(k);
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
          hover = null;
          return;
        }
        if (type === "pointercancel") {
          setMode("pick");
          return;
        }
        const target = hitTarget(e.clientX, e.clientY, host, e.altKey);
        if (type === "pointermove") {
          if (start) draw($("cropBox"), region(e));
          else hover = mode === "pick" ? target : null;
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
      const inPanel = e.composedPath().includes(host);
      if (e.key === "Escape" && !inPanel) {
        if (mode === "crop") setMode("pick");
        else if (selection().length) select([]);
        return;
      }
      // e.code, because Option+letter on macOS changes e.key.
      const shortcut = { KeyI: "pick", KeyR: "crop", KeyN: "browse" }[e.code];
      if (e.altKey && shortcut) {
        e.preventDefault();
        setMode(shortcut);
      }
      // Alt+S selects the focused page element and moves into the panel; pressed again, it goes back.
      if (e.altKey && e.code === "KeyS") {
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
        $("background-color").focus();
      }
      // Alt+arrows on a <select> stay native: they open its list.
      if (
        e.altKey &&
        mode !== "browse" &&
        selection().length &&
        e.composedPath()[0].localName !== "select"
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
      if (inPanel && (e.ctrlKey || e.metaKey) && e.key === "Enter")
        $("send").click();
      if (
        mode !== "browse" &&
        !e.composedPath().includes(host) &&
        (e.ctrlKey || e.metaKey) &&
        e.key === "z"
      ) {
        e.preventDefault();
        $(e.shiftKey ? "redo" : "undo").click();
      }
    },
    true,
  );

  paint();
}
