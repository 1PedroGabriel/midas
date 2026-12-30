import { draw, visible } from "./geometry.js";
import { source } from "./identity.js";

// A golden flash over what a finished request changed. The target is kept in the tab,
// because the edit usually reloads the page.
const key = "midas:lastTarget";
let hasSaved = true;
export function rememberTarget(id, sources) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({ id, sources, at: Date.now() }),
    );
    hasSaved = true;
  } catch {}
}
export function flashFinished(jobs, layer, items) {
  if (!hasSaved) return;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) {
      hasSaved = false;
      return;
    }
    const saved = JSON.parse(raw);
    if (!saved) {
      hasSaved = false;
      return;
    }
    const recent = saved.id && Date.now() - saved.at < 15000;
    if (recent && !jobs.some((j) => j.id === saved.id && j.status === "done"))
      return;
    sessionStorage.removeItem(key);
    hasSaved = false;
    if (recent) flash(layer, targets(saved.sources, items));
  } catch {
    hasSaved = false;
  }
}
function targets(sources, items) {
  const connected = items.filter((n) => n.isConnected);
  if (!sources?.length) return connected;
  const wanted = new Set(sources);
  const selected = connected.filter((n) => wanted.has(source(n)));
  if (selected.length) return selected;
  const found = [];
  for (const n of document.querySelectorAll("body *"))
    if (n.localName !== "midas-panel" && wanted.has(source(n))) {
      found.push(n);
      if (found.length >= 6) break;
    }
  return found;
}
function flash(layer, nodes) {
  const boxes = nodes
    .slice(0, 6)
    .map(visible)
    .filter(Boolean)
    .map((box) => {
      const el = document.createElement("div");
      el.className = "flash";
      draw(el, box);
      return el;
    });
  if (!boxes.length) return;
  layer.replaceChildren(...boxes);
  setTimeout(() => boxes.forEach((el) => el.remove()), 950);
}
