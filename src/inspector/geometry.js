function visible(n) {
  if (!n.isConnected || getComputedStyle(n).visibility !== "visible") return;
  const b = n.getBoundingClientRect();
  let x = Math.max(0, b.left),
    y = Math.max(0, b.top),
    r = Math.min(innerWidth, b.right),
    d = Math.min(innerHeight, b.bottom);
  if (r <= x || d <= y) return;
  for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.overflowX === "visible" && s.overflowY === "visible") continue;
    const a = p.getBoundingClientRect();
    if (s.overflowX !== "visible") {
      x = Math.max(x, a.left);
      r = Math.min(r, a.right);
      if (r <= x) return;
    }
    if (s.overflowY !== "visible") {
      y = Math.max(y, a.top);
      d = Math.min(d, a.bottom);
      if (d <= y) return;
    }
  }
  return { x, y, width: r - x, height: d - y };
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
