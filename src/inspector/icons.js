import { visible } from "./geometry.js";

const candidates =
  'svg, img, i, [role="img"], [data-icon], [class*="icon" i], [class*="fa-"]';
const shapes =
  "path, circle, ellipse, rect, line, polygon, polyline, use, text";

export function isIcon(el) {
  if (!el?.matches(candidates)) return false;
  const { width, height } = el.getBoundingClientRect();
  return width > 0 && height > 0 && width <= 96 && height <= 96;
}

// Small SVGs act as a single icon. Preserve chart points and Alt-click precision.
export function hitTarget(x, y, host, precise = false) {
  const hit = document.elementFromPoint(x, y);
  if (
    !hit ||
    hit === host ||
    hit === document.body ||
    hit === document.documentElement
  )
    return null;
  const svg = hit.closest("svg");
  if (svg) return !precise && isIcon(svg) ? svg : hit;
  if (precise || isIcon(hit) || !hit.childElementCount) return hit;
  // Only inspect the hit control's descendants. Never pick through a covering sibling.
  const box = hit.getBoundingClientRect();
  if (
    box.width > 600 ||
    box.height > 300 ||
    (!hit.matches('button,a,label,[role="button"]') &&
      (box.width > 400 || box.height > 150))
  )
    return hit;
  const clipCache = new Map();
  for (const icon of hit.querySelectorAll(candidates)) {
    const rect = icon.getBoundingClientRect();
    if (
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.width > 96 ||
      rect.height > 96 ||
      x < rect.left ||
      x > rect.right ||
      y < rect.top ||
      y > rect.bottom
    )
      continue;
    if (getComputedStyle(icon).opacity === "0") continue;
    const b = visible(icon, clipCache);
    if (b && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height)
      return icon;
  }
  return hit;
}

export function paintTargets(element, property) {
  if (
    element.localName !== "svg" ||
    !["stroke", "fill", "stroke-width"].includes(property)
  )
    return [element];
  const channel = property === "fill" ? "fill" : "stroke";
  const parts = [...element.querySelectorAll(shapes)].filter(
    (part) =>
      !part.closest("defs,clipPath,mask,symbol") &&
      getComputedStyle(part).getPropertyValue(channel) !== "none",
  );
  return parts.length ? parts : [element];
}
