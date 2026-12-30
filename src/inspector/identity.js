const clip = (s) => (s.length > 240 ? "…" + s.slice(-239) : s);
let fiberKey = null;
const fiber = (el) => {
  if (fiberKey && el[fiberKey]) return el[fiberKey];
  const k = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  if (k) {
    fiberKey = k;
    return el[k];
  }
};
function source(el) {
  const raw = el.dataset?.midasSource;
  if (raw)
    try {
      return clip(decodeURIComponent(raw));
    } catch {
      return null;
    }
  // Any stack without the build plugin: dev-mode metadata from Svelte, React (<19) or Vue.
  const loc = el.__svelte_meta?.loc;
  if (loc) return clip(loc.file + ":" + loc.line + ":" + loc.column);
  const f = fiber(el);
  const s = f?._debugSource;
  if (s) return clip(s.fileName + ":" + s.lineNumber + ":" + s.columnNumber);
  // React 19: first app frame of the element's creation stack; "~" marks compiled, approximate coordinates.
  if (f?._debugStack?.stack)
    for (const [, url, line, col] of String(f._debugStack.stack).matchAll(
      /(https?:\/\/[^\s()]+):(\d+):(\d+)/g,
    ))
      if (!url.includes("node_modules"))
        try {
          let path = new URL(url).pathname;
          try {
            path = decodeURIComponent(path);
          } catch {}
          if (
            path.includes("node_modules") ||
            /^\/(@fs|@react-refresh|@vite|__midas)(\/|$)/.test(path)
          )
            continue;
          // Bundled chunks (Next/Turbopack, webpack) name no source file: better no answer than a wrong one.
          if (/^\/(_next|static|assets)\//.test(path)) return null;
          return clip("~" + path.slice(1) + ":" + line + ":" + col);
        } catch {}
  const file = el.__vueParentComponent?.type?.__file;
  return file ? clip(file) : null;
}
function component(el) {
  const owner = fiber(el)?._debugOwner;
  const type = owner?.type || el.__vueParentComponent?.type || {};
  const inner = type.type || type.render;
  const name =
    el.dataset?.midasComponent ||
    type.displayName ||
    type.name ||
    type.__name ||
    inner?.displayName ||
    inner?.name ||
    owner?.name;
  return typeof name === "string" && name ? name.slice(0, 240) : null;
}
function record(el) {
  const id = el.closest("[data-record-id]")?.dataset.recordId;
  return id && /^[\w-]{1,80}$/.test(id) ? id : undefined;
}
function resolveRecord(item) {
  if (!item.record || !item.source) return null;
  const roots = document.querySelectorAll(
    '[data-record-id="' + CSS.escape(item.record) + '"]',
  );
  if (roots.length !== 1) return null;
  const root = roots[0];
  const candidates = [root, ...root.getElementsByTagName(item.tag)].filter(
    (n) =>
      n.localName === item.tag &&
      source(n) === item.source &&
      record(n) === item.record,
  );
  return candidates.length === 1 ? candidates[0] : null;
}
function instance(el) {
  const parts = [];
  for (let n = el; n?.parentElement && n !== document.body; n = n.parentElement)
    parts.unshift(
      n.localName +
        ":nth-child(" +
        (Array.prototype.indexOf.call(n.parentElement.children, n) + 1) +
        ")",
    );
  const full = "body > " + parts.join(" > ");
  return parts.length && full.length <= 2000 ? full : "";
}
const varValueRe =
  /^#[\da-f]{3,8}$|^(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]+\)$|^-?[\d.]+(px|rem|em|%)$/i;
const defaultStyles = {
  "box-shadow": "none",
  "letter-spacing": "normal",
  gap: "normal",
  "align-items": "normal",
  "justify-content": "normal",
  opacity: "1",
  "border-radius": "0px",
  "text-align": "start",
};
function describeGeometry(el, brief = false) {
  const b = el.getBoundingClientRect(),
    scroll = [];
  if (!brief)
    for (let n = el.parentElement; n && scroll.length < 12; n = n.parentElement)
      if (
        (n.scrollLeft !== 0 || n.scrollTop !== 0) &&
        (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth)
      )
        scroll.push({ tag: n.localName, offset: [n.scrollLeft, n.scrollTop] });
  return {
    path: instance(el),
    box: [b.x, b.y, b.width, b.height].map(Math.round),
    scroll,
  };
}
function describeElement(el, props, brief = false) {
  const b = el.getBoundingClientRect(),
    styles = {},
    variables = {},
    parents = [];
  if (!brief) {
    const s = getComputedStyle(el),
      isSvg = el instanceof SVGElement,
      display = s.getPropertyValue("display");
    const isFlex = display.includes("flex");
    const keys = Array.isArray(props) ? props : Object.keys(props);
    for (const k of keys) {
      if (!isSvg && (k === "fill" || k === "stroke" || k === "stroke-width"))
        continue;
      if (k === "width" || k === "height") continue;
      if (k === "flex-direction" && !isFlex) continue;
      const v = s.getPropertyValue(k);
      if (!v || v.includes("url(") || defaultStyles[k] === v) continue;
      styles[k] = v.slice(0, 240);
    }
    for (
      let i = 0, len = s.length, scanned = 0, found = 0;
      i < len && scanned < 200 && found < 8;
      i++
    ) {
      const k = s[i];
      if (!k.startsWith("--") || k.startsWith("--tw-")) continue;
      scanned++;
      const v = s.getPropertyValue(k).trim();
      if (varValueRe.test(v) && v !== "0px") {
        variables[k.slice(0, 240)] = v.slice(0, 240);
        found++;
      }
    }
    for (
      let n = el.parentElement;
      n && parents.length < 8;
      n = n.parentElement
    ) {
      parents.push((source(n) || n.localName).slice(0, 240));
    }
  }
  return {
    source: source(el),
    record: record(el),
    component: component(el),
    tag: el.localName.slice(0, 240),
    path: instance(el),
    classes: [...el.classList].join(" ").slice(0, 240),
    box: [b.x, b.y, b.width, b.height].map(Math.round),
    styles,
    variables,
    parents,
    scroll: [],
    related: brief
      ? []
      : [el.previousElementSibling, el.nextElementSibling]
          .filter(Boolean)
          .map((n) => clip(source(n) || n.localName)),
  };
}

export {
  source,
  record,
  resolveRecord,
  instance,
  describeGeometry,
  describeElement,
};
