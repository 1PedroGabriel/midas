import { Transform } from "node:stream";
import { isUtf8 } from "node:buffer";

export const overlayPath = "/__midas/overlay.js";
export const earlyPath = "/__midas/early.js";
const scriptTag = (src, nonce, mod) =>
  "<script" +
  (mod ? ' type="module"' : "") +
  ' src="' +
  src +
  '"' +
  (nonce ? ' nonce="' + nonce + '"' : "") +
  "></script>";
const earlyTag = (nonce) => scriptTag(earlyPath, nonce, false);
const overlayTag = (nonce) => scriptTag(overlayPath, nonce, true);

const docPattern =
  /<!--[\s\S]*?-->|<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>|(<!doctype\s+html\b|<(?:html|head|body)(?=[\s>/]))/gi;
export function isFullDocument(html) {
  docPattern.lastIndex = 0;
  for (const m of html.matchAll(docPattern)) if (m[2]) return true;
  return false;
}

export function inject(html, nonce = "") {
  let at = -1;
  for (const m of html.matchAll(
    /<!--[\s\S]*?-->|<(script|style|textarea)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>|<\/body(?=\s*>)/gi,
  ))
    if (m[0][1] === "/") at = m.index;
  if (at < 0) at = html.length;
  const start = Math.min(headStart(html), at);
  return (
    html.slice(0, start) +
    earlyTag(nonce) +
    html.slice(start, at) +
    overlayTag(nonce) +
    html.slice(at)
  );
}
// Right after <head>, or after the doctype and <html> of a page without one.
function headStart(html) {
  let at = 0;
  for (const m of html.matchAll(docPattern)) {
    if (!m[2]) continue;
    const end = /(?:"[^"]*"|'[^']*'|[^"'>])*>/y;
    end.lastIndex = m.index;
    if (/^<body/i.test(m[2]) || !end.test(html)) break;
    at = end.lastIndex;
    if (/^<head/i.test(m[2])) break;
  }
  return at;
}
// Adds the scripts to a page while it streams, so the app's loading states still show.
// Works on latin1 text, which keeps every byte whatever the page's encoding.
export function injectStream(nonce = "") {
  const early = earlyTag(nonce),
    overlay = overlayTag(nonce),
    maxSniff = 65536;
  let text = "",
    started = false,
    passthrough = false;
  // What may be the page's last "</body>" is held back, but not one inside a script.
  const tailRe =
    /<(?:\/(?:b(?:o(?:d(?:y\s*(?:>\s*(?:<[^>]*>?\s*)?)?)?)?)?)?)?$/i;
  const release = () => {
    const start = Math.max(0, text.length - 512);
    const rel = text.slice(start).search(tailRe);
    const upTo = rel < 0 ? text.length : start + rel;
    const out = text.slice(0, upTo);
    text = text.slice(upTo);
    return Buffer.from(out, "latin1");
  };
  return new Transform({
    transform(chunk, _, done) {
      if (passthrough) return done(null, chunk);
      text += chunk.toString("latin1");
      if (!started) {
        const at = headStart(text),
          rest = text.slice(at).replace(/^(?:\s|<!--[\s\S]*?-->)+/, "");
        const full = isFullDocument(text);
        if (
          !full &&
          (text.length > maxSniff ||
            (at === 0 && /^<(?!html|head|!)[a-z][^>]*>/i.test(rest)))
        ) {
          passthrough = true;
          const out = Buffer.from(text, "latin1");
          text = "";
          return done(null, out);
        }
        // Known once <head> has passed, or another tag shows that there is none.
        started =
          full &&
          (/<head(?:\s[^>]*)?>$/i.test(text.slice(0, at)) ||
            /^<(?!html|head)[a-z][^>]*>/i.test(rest));
        if (!started) return done();
        text = text.slice(0, at) + early + text.slice(at);
      }
      done(null, release());
    },
    flush(done) {
      if (passthrough) return done();
      if (!started) text = isFullDocument(text) ? inject(text, nonce) : text;
      else if (/^<\/body\s*>\s*(?:<\/html\s*>\s*)?$/i.test(text))
        text = overlay + text;
      else text += overlay;
      done(null, Buffer.from(text, "latin1"));
    },
  });
}
// Pages in another encoding pass through byte by byte.
export const encodingOf = (body) => (isUtf8(body) ? "utf8" : "latin1");
