import http from "node:http";
import { randomBytes } from "node:crypto";
import {
  busyJs,
  changesPage,
  css,
  en,
  esc,
  js,
  pt,
  simpleList,
  statePage,
} from "./review-page.js";

// The user's own way to apply, without going back to the chat. It has its own origin,
// so scripts of the previewed app can neither read it nor press the button.
export async function createReview({ read, status, apply, discard }) {
  const path = "/" + randomBytes(32).toString("hex");
  let origin, done, doneKind;
  const server = http.createServer(async (req, res) => {
    const t = /^pt\b/i.test(req.headers["accept-language"] || "") ? pt : en;
    const send = (status, body, script = "", headExtra = "") => {
      const nonce = randomBytes(16).toString("base64");
      res
        .writeHead(status, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
          "Cross-Origin-Opener-Policy": "same-origin",
          "Cross-Origin-Resource-Policy": "same-origin",
          "Referrer-Policy": "same-origin",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
        })
        .end(
          `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t.title} · Midas</title>${headExtra}<style nonce="${nonce}">${css}</style></head><body><main>${body}</main>${script && `<script nonce="${nonce}">${script}</script>`}</body></html>`,
        );
    };
    try {
      if ("http://" + req.headers.host !== origin || req.url !== path)
        return res.writeHead(404).end();
      if (req.method === "GET") {
        if (req.headers["x-midas-status"] === "1") {
          const info = (status || read)();
          return res
            .writeHead(200, {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
              "Cross-Origin-Resource-Policy": "same-origin",
              "X-Content-Type-Options": "nosniff",
            })
            .end(
              JSON.stringify({
                busy: Boolean(info.busy),
                files: Array.isArray(info.files)
                  ? info.files.length
                  : Number(info.files) || 0,
                revision: info.revision || "",
              }),
            );
        }
        const plan = read();
        if (!plan.files.length)
          return send(
            200,
            done
              ? statePage(
                  doneKind === "discard" ? "discard" : "ok",
                  doneKind === "discard" ? t.discarded : t.applied,
                  `${simpleList(done)}<p>${t.close}</p>`,
                )
              : statePage("empty", t.empty, ""),
          );
        return send(
          200,
          changesPage(t, plan, Boolean(discard)),
          plan.busy ? busyJs : js,
          plan.busy
            ? `<noscript><meta http-equiv="refresh" content="3"></noscript>`
            : "",
        );
      }
      if (req.method !== "POST" || req.headers.origin !== origin)
        return res.writeHead(403).end();
      let body = "";
      for await (const chunk of req)
        if ((body += chunk).length > 1024) return res.writeHead(413).end();
      try {
        const params = new URLSearchParams(body);
        const rev = params.get("revision");
        if (params.get("action") === "discard" && discard) {
          done = discard(rev);
          doneKind = "discard";
        } else {
          done = apply(rev);
          doneKind = "apply";
        }
        // A reload then shows the result instead of applying again.
        res.writeHead(303, { Location: path }).end();
      } catch (e) {
        const why = t[e.code]
          ? t[e.code] + (e.file ? " " + e.file : "")
          : e.message;
        if (e.applied)
          send(
            200,
            statePage(
              "warn",
              t.applied,
              `${simpleList(e.applied)}<p class="callout">${t.partial} ${esc(e.message)}</p>`,
            ),
          );
        else
          send(
            409,
            statePage(
              "bad",
              t.failed,
              `<p>${esc(why)}</p><a class="btn-link" href="${path}">${t.back}</a>`,
            ),
          );
      }
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise((ok, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ok);
  });
  origin = "http://127.0.0.1:" + server.address().port;
  return {
    url: origin + path,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
}
