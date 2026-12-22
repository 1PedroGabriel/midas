import ts from "typescript";

// Every tagged element points at its source as file:line:column (1-based).
const attr = (file, line, column) =>
  ' data-midas-source="' +
  encodeURIComponent(file) +
  ":" +
  line +
  ":" +
  column +
  '"';

// Tags native JSX/TSX elements with their source and nearest component name.
export function instrument(code, file) {
  const src = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const edits = [];
  function visit(n, component) {
    if (ts.isFunctionLike(n) || ts.isClassDeclaration(n)) {
      const name = n.name?.getText(src) || n.parent?.name?.getText(src);
      if (name && /^[A-Z]\w*$/.test(name)) component = name;
    }
    if (
      (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) &&
      /^[a-z][\w-]*$/.test(n.tagName.getText(src))
    ) {
      const { line, character } = src.getLineAndCharacterOfPosition(
        n.getStart(src),
      );
      edits.push([
        n.tagName.end,
        attr(file, line + 1, character + 1) +
          (component ? ' data-midas-component="' + component + '"' : ""),
      ]);
    }
    ts.forEachChild(n, (c) => visit(c, component));
  }
  visit(src);
  for (const [i, s] of edits.reverse())
    code = code.slice(0, i) + s + code.slice(i);
  return code;
}

// shortcut: regex scan, not a full HTML parser; tags inside attribute values get skipped only when quoted cleanly.
export function instrumentHtml(html, file) {
  const skip = /^(html|head|meta|link|title|base|script|style|template)$/i;
  let pos = 0,
    line = 1,
    lineStart = 0;
  return html.replace(
    /<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>|<([a-z][\w-]*)(?=[\s/>])/gi,
    (m, block, name, at) => {
      if (!name || skip.test(name)) return m;
      for (; pos < at; pos++)
        if (html[pos] === "\n") (line++, (lineStart = pos + 1));
      return m + attr(file, line, at - lineStart + 1);
    },
  );
}
