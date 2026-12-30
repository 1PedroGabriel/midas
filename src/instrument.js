// Every tagged element points at its source as file:line:column (1-based).
const skipTags = new Set([
  "html",
  "head",
  "meta",
  "link",
  "title",
  "base",
  "script",
  "style",
  "template",
  "textarea",
  "noscript",
  "xmp",
]);
const rawTextTags = new Set([
  "script",
  "style",
  "textarea",
  "title",
  "xmp",
  "noscript",
]);
const isNameChar = (c) =>
  (c >= 97 && c <= 122) ||
  (c >= 65 && c <= 90) ||
  (c >= 48 && c <= 57) ||
  c === 95 ||
  c === 45;

// Single-pass linear scanner: skips comments, quoted attributes, and raw-text blocks without regex backtracking.
export function instrumentHtml(html, file) {
  const len = html.length;
  const prefix = ' data-midas-source="' + encodeURIComponent(file) + ":";
  const out = [];
  let copied = 0,
    i = 0,
    nlPos = 0,
    line = 1,
    lineStart = 0;

  const advanceLine = (at) => {
    for (let nl; (nl = html.indexOf("\n", nlPos)) !== -1 && nl < at;) {
      line++;
      lineStart = nlPos = nl + 1;
    }
    nlPos = at;
  };

  while (i < len) {
    const lt = html.indexOf("<", i);
    if (lt === -1) break;
    // Skip HTML comments.
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }
    const c1 = html.charCodeAt(lt + 1);
    const isAsciiAlpha = (c1 >= 97 && c1 <= 122) || (c1 >= 65 && c1 <= 90);
    if (!isAsciiAlpha) {
      i = lt + 1;
      continue;
    }
    let nameEnd = lt + 2;
    while (nameEnd < len && isNameChar(html.charCodeAt(nameEnd))) nameEnd++;
    // Match original (?![\w:-]): skip namespaced XML/custom tags like svg:path.
    if (nameEnd < len && html.charCodeAt(nameEnd) === 58) {
      i = nameEnd + 1;
      continue;
    }
    // Scan attributes linearly to the closing ">", respecting single/double quotes.
    let j = nameEnd;
    let quote = 0;
    while (j < len) {
      const ch = html.charCodeAt(j);
      if (quote) {
        if (ch === quote) quote = 0;
      } else if (ch === 34 || ch === 39) {
        quote = ch;
      } else if (ch === 62) {
        break;
      } else if (ch === 60) {
        // Unclosed tag: bail out of this candidate without backtracking past the next "<".
        j = -1;
        break;
      }
      j++;
    }
    if (j === -1 || j >= len) {
      i = lt + 1;
      continue;
    }
    const lower = html.slice(lt + 1, nameEnd).toLowerCase();
    if (rawTextTags.has(lower)) {
      // Skip until matching </tag ...> or EOF.
      const closeRe = new RegExp("</" + lower + "\\s*>", "gi");
      closeRe.lastIndex = j + 1;
      const m = closeRe.exec(html);
      i = m ? m.index + m[0].length : len;
      continue;
    }
    if (!skipTags.has(lower)) {
      advanceLine(lt);
      out.push(
        html.slice(copied, nameEnd),
        prefix,
        line,
        ":",
        lt - lineStart + 1,
        '"',
      );
      copied = nameEnd;
    }
    i = j + 1;
  }
  if (!out.length) return html;
  out.push(html.slice(copied));
  return out.join("");
}
