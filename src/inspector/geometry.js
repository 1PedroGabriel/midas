function clipOf(p, cache) {
  if (cache?.has(p)) return cache.get(p);
  const s = getComputedStyle(p);
  let res = null;
  if (s.overflowX !== "visible" || s.overflowY !== "visible") {
    const a = p.getBoundingClientRect();
    res = {
      ox: s.overflowX !== "visible",
      oy: s.overflowY !== "visible",
      left: a.left,
      right: a.right,
      top: a.top,
      bottom: a.bottom,
    };
  }
  cache?.set(p, res);
  return res;
}
function visible(n, clipCache) {
  if (!n.isConnected || getComputedStyle(n).visibility !== "visible") return;
  const b = n.getBoundingClientRect();
  let x = Math.max(0, b.left),
    y = Math.max(0, b.top),
    r = Math.min(innerWidth, b.right),
    d = Math.min(innerHeight, b.bottom);
  if (r <= x || d <= y) return;
  for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
    const c = clipOf(p, clipCache);
    if (!c) continue;
    if (c.ox) {
      x = Math.max(x, c.left);
      r = Math.min(r, c.right);
      if (r <= x) return;
    }
    if (c.oy) {
      y = Math.max(y, c.top);
      d = Math.min(d, c.bottom);
      if (d <= y) return;
    }
  }
  return {
    x,
    y,
    width: r - x,
    height: d - y,
    rawWidth: b.width,
    rawHeight: b.height,
  };
}
function draw(el, b) {
  el.hidden = !b;
  if (b) {
    const css =
      "left:" +
      b.x +
      "px;top:" +
      b.y +
      "px;width:" +
      b.width +
      "px;height:" +
      b.height +
      "px";
    if (el.getAttribute("style") !== css) el.setAttribute("style", css);
  }
}

export { visible, draw };
