const clip = (s) => (s.length > 240 ? "…" + s.slice(-239) : s);
const fiber = (el) =>
  el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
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
  for (const [, url, line, col] of String(f?._debugStack?.stack).matchAll(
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
function describeElement(el, inputs) {
  const s = getComputedStyle(el),
    b = el.getBoundingClientRect(),
    styles = {},
    variables = {},
    parents = [],
    scroll = [];
  for (const k in inputs) {
    if (
      !(el instanceof SVGElement) &&
      ["fill", "stroke", "stroke-width"].includes(k)
    )
      continue;
    if (s.getPropertyValue(k) && !s.getPropertyValue(k).includes("url("))
      styles[k] = s.getPropertyValue(k).slice(0, 240);
  }
  for (const k of Array.from(s)
    .filter((k) => k.startsWith("--"))
    .slice(0, 200)) {
    const v = s.getPropertyValue(k).trim();
    if (
      /^#[\da-f]{3,8}$|^(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^)]+\)$|^-?[\d.]+(px|rem|em|%)$/i.test(
        v,
      ) &&
      Object.keys(variables).length < 8
    )
      variables[k.slice(0, 240)] = v.slice(0, 240);
  }
  for (let n = el.parentElement; n; n = n.parentElement) {
    if (parents.length < 8)
      parents.push((source(n) || n.localName).slice(0, 240));
    if (
      scroll.length < 12 &&
      (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth)
    )
      scroll.push({ tag: n.localName, offset: [n.scrollLeft, n.scrollTop] });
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
    scroll,
    related: [el.previousElementSibling, el.nextElementSibling]
      .filter(Boolean)
      .map((n) => clip(source(n) || n.localName)),
  };
}

export { source, record, resolveRecord, instance, describeElement };
