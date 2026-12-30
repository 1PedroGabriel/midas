import { t } from "./i18n.js";
export function attachPanel(ui, $, panel) {
  let drag;
  $("fold").onclick = () => {
    const folded = ($("body").hidden = !$("body").hidden);
    panel.toggleAttribute("data-folded", folded);
    $("fold").setAttribute("aria-expanded", String(!folded));
    $("fold").title = t(folded ? "unfold" : "fold");
    $("fold").setAttribute("aria-label", $("fold").title);
    clamp();
  };
  const positionKey = "midas:panel-position";
  let position;
  try {
    const saved = JSON.parse(localStorage.getItem(positionKey));
    if (
      Array.isArray(saved) &&
      saved.length === 2 &&
      saved.every(Number.isFinite)
    )
      position = saved;
  } catch {}
  function clamp() {
    if (!position) {
      panel.style.removeProperty("inset");
      return;
    }
    const vp = window.visualViewport;
    const vw = vp ? Math.min(innerWidth, vp.width) : innerWidth;
    const vh = vp ? Math.min(innerHeight, vp.height) : innerHeight;
    const [x, y] = position;
    panel.style.inset =
      Math.max(4, Math.min(y, vh - panel.offsetHeight - 4)) +
      "px auto auto " +
      Math.max(4, Math.min(x, vw - panel.offsetWidth - 4)) +
      "px";
  }
  function remember() {
    try {
      localStorage.setItem(positionKey, JSON.stringify(position ?? null));
    } catch {}
  }
  function expand(wide) {
    panel.style.setProperty("--panel-width", wide ? "420px" : "340px");
    $("expand").setAttribute("aria-pressed", String(wide));
    $("expand").title = t(wide ? "narrow" : "widen");
    $("expand").setAttribute("aria-label", $("expand").title);
    clamp();
  }
  expand(sessionStorage.getItem("midas:roomy") === "true");
  $("expand").onclick = () => {
    const wide = $("expand").getAttribute("aria-pressed") !== "true";
    sessionStorage.setItem("midas:roomy", String(wide));
    expand(wide);
  };
  new ResizeObserver(() => clamp()).observe(panel);
  window.addEventListener("resize", () => clamp());
  window.visualViewport?.addEventListener("resize", () => clamp());
  const header = ui.querySelector("header");
  header.ondblclick = (e) => {
    if (e.target.closest("button")) return;
    position = undefined;
    remember();
    clamp();
  };
  $("grip").onkeydown = (e) => {
    if (e.key === "Home") {
      e.preventDefault();
      position = undefined;
      remember();
      clamp();
      return;
    }
    const step = e.shiftKey ? 40 : 10;
    const delta = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }[e.key];
    if (!delta) return;
    e.preventDefault();
    position = [panel.offsetLeft + delta[0], panel.offsetTop + delta[1]];
    clamp();
    remember();
  };
  let dragRaf = 0;
  let dragSize = null;
  function clampWith(w, h) {
    if (!position) {
      panel.style.removeProperty("inset");
      return;
    }
    const vp = window.visualViewport;
    const vw = vp ? Math.min(innerWidth, vp.width) : innerWidth;
    const vh = vp ? Math.min(innerHeight, vp.height) : innerHeight;
    const [x, y] = position;
    panel.style.inset =
      Math.max(4, Math.min(y, vh - h - 4)) +
      "px auto auto " +
      Math.max(4, Math.min(x, vw - w - 4)) +
      "px";
  }
  header.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || e.target.closest("button")) return;
    const ox = panel.offsetLeft,
      oy = panel.offsetTop;
    dragSize = [panel.offsetWidth, panel.offsetHeight];
    header.setAttribute("data-moving", "");
    panel.setAttribute("data-moving", "");
    drag = [e.clientX - ox, e.clientY - oy];
    try {
      header.setPointerCapture(e.pointerId);
    } catch {}
  };
  header.onpointermove = (e) => {
    if (!drag) return;
    position = [e.clientX - drag[0], e.clientY - drag[1]];
    if (!dragRaf) {
      dragRaf = requestAnimationFrame(() => {
        dragRaf = 0;
        if (dragSize) clampWith(dragSize[0], dragSize[1]);
        else clamp();
      });
    }
  };
  header.onlostpointercapture = () => {
    cancelAnimationFrame(dragRaf);
    dragRaf = 0;
    if (drag && position) clamp();
    drag = null;
    dragSize = null;
    header.removeAttribute("data-moving");
    panel.removeAttribute("data-moving");
    if (position) position = [panel.offsetLeft, panel.offsetTop];
    remember();
  };
}
