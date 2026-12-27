import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { resolve } from "node:path";
import { build } from "vite";
import { instrumentHtml } from "../../src/instrument.js";
import { toHex } from "../../src/inspector/fields.js";
import {
  source as inspectSource,
  instance,
} from "../../src/inspector/identity.js";

test("HTML elements get line and column, skipping head, comments and raw-text elements", () => {
  const html = instrumentHtml(
    '<!doctype html>\n<html><head><title><t></title></head><body>\n  <main><!-- <p> --><script>"<b>"</script><style>.a{content:"<i>"}</style><textarea><span></textarea><noscript><section></noscript><xmp><div></xmp>\n<h1>Oi</h1></main></body></html>',
    "a b.html",
  );
  assert.match(html, /<main data-midas-source="a%20b.html:3:3">/);
  assert.match(html, /<h1 data-midas-source="a%20b.html:4:1">/);
  assert.doesNotMatch(
    html,
    /<(html|t|p|b|i|span|section|div) data-midas-source/,
  );
  const unclosed = instrumentHtml("<body><xmp><p>raw", "u.html");
  assert.doesNotMatch(unclosed, /<p data-midas-source/);
});

test("color swatches skip transparent, translucent and non-rgb values", () => {
  assert.equal(toHex("rgb(17, 136, 68)"), "#118844");
  assert.equal(toHex("rgb(17 136 68 / 1)"), "#118844");
  assert.equal(toHex("rgb(17 136 68 / 100%)"), "#118844");
  assert.equal(toHex("rgba(0, 0, 0, 0)"), null);
  assert.equal(toHex("rgba(17, 136, 68, 0.5)"), null);
  assert.equal(toHex("rgb(17 136 68 / 0.0)"), null);
  assert.equal(toHex("rgb(17 136 68 / .0)"), null);
  assert.equal(toHex("rgb(17 136 68 / 50%)"), null);
  assert.equal(toHex("rgb(17 136 68 / none)"), null);
  assert.equal(toHex("rgb(none 10 20)"), null);
  assert.equal(toHex("oklch(0.7 0.1 200)"), null);
});

test("identity skips dev internal frames in React 19 _debugStack and guards long paths", () => {
  const mkEl = (stack) => ({
    __reactFiber$abc: { _debugStack: { stack } },
  });
  const el = mkEl(
    [
      "Error",
      "  at http://127.0.0.1:5173/@fs/app/node_modules/react.js:1:1",
      "  at http://127.0.0.1:5173/@react-refresh:2:2",
      "  at http://127.0.0.1:5173/@vite/client:3:3",
      "  at http://127.0.0.1:5173/__midas/overlay.js:4:4",
      "  at http://127.0.0.1:5173/%6eode_modules/pkg/index.js:5:5",
      "  at http://127.0.0.1:5173/src/Card.tsx:12:5",
    ].join("\n"),
  );
  assert.equal(inspectSource(el), "~src/Card.tsx:12:5");
  let deep = { localName: "div", parentElement: null };
  const origDoc = globalThis.document;
  const body = { localName: "body", parentElement: null, children: [] };
  let cur = body;
  for (let i = 0; i < 150; i++) {
    const child = { localName: "section", parentElement: cur, children: [] };
    cur.children = [child];
    cur = child;
  }
  deep = cur;
  globalThis.document = { body };
  try {
    assert.equal(instance(deep), "");
  } finally {
    globalThis.document = origDoc;
  }
});

test("production build carries no designer markers", async () => {
  const built = await build({
    root: resolve("tests/fixture"),
    build: { write: false },
    logLevel: "silent",
  });
  for (const file of built.output)
    assert.doesNotMatch(
      String(file.code || file.source),
      /data-midas-source|data-midas-component|__midas|midas/,
    );
});
