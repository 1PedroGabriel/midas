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

// Computed colors come as rgb()/rgba(); the native picker only takes opaque #rrggbb.
export function toHex(value) {
  if (!/^rgba?\(/.test(value)) return null;
  const [r, g, b, a = 1] = value.match(/[\d.]+/g).map(Number);
  if (b === undefined || a === 0) return null;
  return (
    "#" +
    [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")
  );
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
      const label = document.createElement("label"),
        input = document.createElement("input");
      label.append(t(prop));
      input.id = prop;
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("aria-label", t(prop));
      const why = document.createElement("small");
      why.className = "why";
      why.id = prop + "-why";
      input.setAttribute("aria-describedby", why.id);
      input.why = why;
      let late;
      const apply = (v) => {
        // Bare numbers mean pixels where a length is expected, as in design tools.
        if (/^-?\d*\.?\d+$/.test(v) && !CSS.supports(prop, v)) v = v + "px";
        const blocked = /url\s*\(|\\/i.test(v);
        clearTimeout(late);
        if (v && (blocked || !CSS.supports(prop, v))) {
          input.setAttribute("aria-invalid", "true");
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
        swatch.setAttribute("aria-label", t(prop));
        swatch.oninput = () => {
          input.value = swatch.value;
          apply(swatch.value);
        };
        input.swatch = swatch;
        const pair = document.createElement("span");
        pair.className = "pair";
        pair.append(swatch, input);
        label.append(pair);
      } else label.append(input);
      label.append(why);
      inputs[prop] = input;
      details.append(label);
    }
    $("fields").append(details);
  }
  return inputs;
}
