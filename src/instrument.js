// Every tagged element points at its source as file:line:column (1-based).
const attr = (file, line, column) =>
  ' data-midas-source="' +
  encodeURIComponent(file) +
  ":" +
  line +
  ":" +
  column +
  '"';

// shortcut: regex scan, not a full HTML parser; quoted attributes, comments, and raw-text elements are skipped cleanly.
export function instrumentHtml(html, file) {
  const skip =
    /^(html|head|meta|link|title|base|script|style|template|textarea|noscript|xmp)$/i;
  let pos = 0,
    line = 1,
    lineStart = 0;
  return html.replace(
    /<!--[\s\S]*?-->|<(script|style|textarea|title|xmp|noscript)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?(?:<\/\1\s*>|$)|<([a-z][\w-]*)(?![\w:-])((?:"[^"]*"|'[^']*'|[^>"'])*)(?=\s*\/?>)/gi,
    (m, block, name, rest, at) => {
      if (!name || skip.test(name)) return m;
      for (; pos < at; pos++)
        if (html[pos] === "\n") (line++, (lineStart = pos + 1));
      return "<" + name + attr(file, line, at - lineStart + 1) + rest;
    },
  );
}
