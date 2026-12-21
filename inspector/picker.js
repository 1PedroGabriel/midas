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
    hover;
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
      const label = i < selection().length ? String(i + 1) : n.localName;
      if (mark.firstChild.textContent !== label)
        mark.firstChild.textContent = label;
      draw(mark, visible(n));
    });
    requestAnimationFrame(paint);
  }
  function setMode(value) {
    if (value === "browse") cancelSync();
    if (value === "pick" && mode === "browse") reconcile();
    panel.toggleAttribute("data-browse", value === "browse");
    if (mode === "crop" && value !== "crop")
      $("info").textContent = selection().length
        ? selection().length + " selecionados"
        : "Clique para selecionar · Sem seleção vale a página";
    mode = value;
    start = hover = null;
    $("cropBox").hidden = true;
    for (const k of ["pick", "browse", "crop"])
      $(k).classList.toggle("on", k === mode);
    if (mode === "crop")
      $("info").textContent = "Arraste uma região · Esc cancela";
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
          select(
            [...document.querySelectorAll("body *")].filter((n) => {
              if (n === host) return false;
              if (n.ownerSVGElement && isIcon(n.ownerSVGElement)) return false;
              const b = visible(n);
              if (
                !b ||
                b.x < a.x ||
                b.y < a.y ||
                b.x + b.width > a.x + a.width ||
                b.y + b.height > a.y + a.height
              )
                return false;
              return n.contains(
                hitTarget(b.x + b.width / 2, b.y + b.height / 2, host),
              );
            }),
          );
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
      if (e.key === "Escape" && mode !== "browse") {
        setMode("browse");
        select([]);
        return;
      }
      if (e.altKey && ["i", "r", "n"].includes(e.key))
        setMode({ i: "pick", r: "crop", n: "browse" }[e.key]);
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") $("send").click();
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
