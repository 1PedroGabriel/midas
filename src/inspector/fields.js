import { t } from "./i18n.js";

const groups = {
  colors: ["background-color", "color"],
  vector: ["fill", "stroke", "stroke-width"],
  type: [
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "letter-spacing",
    "text-align",
  ],
  spacing: ["padding", "margin", "gap"],
  look: ["border", "border-radius", "box-shadow", "opacity"],
  layout: [
    "width",
    "height",
    "display",
    "align-items",
    "justify-content",
    "flex-direction",
  ],
};
const colors = new Set(["background-color", "color", "fill", "stroke"]);
export const propNames = Object.values(groups).flat();
export const propSet = new Set(propNames);

// Computed colors come as rgb()/rgba() or CSS Color 4 strings; the native picker only takes opaque #rrggbb.
let colorCtx;
export function toHex(value) {
  if (!value || value === "transparent" || value === "none") return null;
  if (/^rgba?\(/.test(value)) {
    const nums = value.match(/[\d.]+%?|none/gi);
    if (!nums || nums.length < 3) return null;
    const [r, g, b] = nums.slice(0, 3).map(Number);
    if ([r, g, b].some(Number.isNaN)) return null;
    if (nums.length >= 4) {
      const raw = nums[3];
      const a = raw.endsWith("%")
        ? Number(raw.slice(0, -1)) / 100
        : Number(raw);
      if (Number.isNaN(a) || a < 1) return null;
    }
    return (
      "#" +
      [r, g, b]
        .map((n) =>
          Math.max(0, Math.min(255, Math.round(n)))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  }
  if (typeof document === "undefined") return null;
  if (!colorCtx) {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    colorCtx = c.getContext("2d", { willReadFrequently: true });
  }
  if (!colorCtx) return null;
  colorCtx.clearRect(0, 0, 1, 1);
  colorCtx.fillStyle = "#000000";
  colorCtx.fillStyle = value;
  if (colorCtx.fillStyle === "#000000") {
    colorCtx.fillStyle = "#ffffff";
    colorCtx.fillStyle = value;
    if (colorCtx.fillStyle === "#ffffff") return null;
  }
  colorCtx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = colorCtx.getImageData(0, 0, 1, 1).data;
  if (a < 255) return null;
  return "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
}

// Every field is a text input accepting any CSS value; colors add a picker swatch.
export function buildFields($, change) {
  const inputs = {};
  for (const [group, props] of Object.entries(groups)) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = t(group);
    details.append(summary);
    details.open = group === "colors" || group === "vector";
    if (group === "vector") {
      details.id = "vector";
      details.hidden = true;
    }
    for (const prop of props) {
      const field = document.createElement("div"),
        label = document.createElement("label"),
        input = document.createElement("input");
      field.className = "field";
      label.htmlFor = prop;
      label.textContent = t(prop);
      input.id = prop;
      input.maxLength = 240;
      input.autocomplete = "off";
      input.spellcheck = false;
      const why = document.createElement("small");
      why.className = "why";
      why.id = prop + "-why";
      why.setAttribute("aria-live", "polite");
      input.setAttribute("aria-describedby", why.id);
      input.why = why;
      let late;
      const apply = (v) => {
        // Bare numbers mean pixels where a length is expected, as in design tools.
        if (/^-?\d*\.?\d+$/.test(v) && !CSS.supports(prop, v)) v = v + "px";
        const blocked = /url\s*\(|\\/i.test(v);
        clearTimeout(late);
        if (v && (v.length > 240 || blocked || !CSS.supports(prop, v))) {
          input.setAttribute("aria-invalid", "true");
          change(prop, "");
          // The reason waits for a pause, so half-typed values do not shift the layout.
          late = setTimeout(() => {
            if (input.hasAttribute("aria-invalid"))
              why.textContent = t(
                blocked ? "blockedValue" : "invalidValue",
                prop,
              );
          }, 500);
          return;
        }
        input.removeAttribute("aria-invalid");
        why.textContent = "";
        change(prop, v);
      };
      input.oninput = () => apply(input.value.trim());
      if (colors.has(prop)) {
        const swatch = document.createElement("input");
        swatch.type = "color";
        swatch.id = prop + "-swatch";
        swatch.setAttribute("aria-label", t("swatchLabel", t(prop)));
        swatch.oninput = () => {
          input.value = swatch.value;
          apply(swatch.value);
        };
        input.swatch = swatch;
        const pair = document.createElement("span");
        pair.className = "pair";
        pair.append(swatch, input);
        field.append(label, pair, why);
      } else field.append(label, input, why);
      inputs[prop] = input;
      details.append(field);
    }
    $("fields").append(details);
  }
  return inputs;
}
