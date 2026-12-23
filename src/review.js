import http from "node:http";
import { randomBytes } from "node:crypto";

const en = {
  lang: "en",
  title: "Review and apply",
  intro: "These changes will be written to your project files.",
  apply: "Apply to project",
  empty: "Nothing to apply.",
  applied: "Applied to your project",
  failed: "Nothing was applied",
  back: "Review again",
  close: "You can close this tab.",
  added: "new",
  deleted: "will be deleted",
  busy: "The agent is still working on a request. This page updates when it finishes.",
  changed: "The draft changed after you opened this page.",
  conflict:
    "This file also changed in your project. Ask your agent to merge it:",
  partial: "The files were written, but the draft could not be updated:",
};
const pt = {
  lang: "pt-BR",
  title: "Revisar e aplicar",
  intro: "Estas mudanças serão gravadas nos arquivos do seu projeto.",
  apply: "Aplicar no projeto",
  empty: "Nada para aplicar.",
  applied: "Aplicado no seu projeto",
  failed: "Nada foi aplicado",
  back: "Revisar de novo",
  close: "Você já pode fechar esta aba.",
  added: "novo",
  deleted: "será apagado",
  busy: "O agente ainda está trabalhando num pedido. Esta página atualiza quando ele terminar.",
  changed: "O rascunho mudou depois que você abriu esta página.",
  conflict:
    "Este arquivo também mudou no seu projeto. Peça ao agente para juntar as mudanças:",
  partial:
    "Os arquivos foram gravados, mas o rascunho não pôde ser atualizado:",
};
const list = (files, label = () => "") =>
  `<ul>${files.map((f) => `<li>${esc(f)}${label(f)}</li>`).join("")}</ul>`;
const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const css = `:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:960px;margin:0 auto;padding:32px 20px 96px}h1{font-size:22px;margin:0 0 4px}pre{font:13px/1.5 ui-monospace,monospace;overflow:auto;border:1px solid #8884;border-radius:8px;padding:12px}pre span{display:block;min-height:1.5em}.add{background:#2da44e2e}.del{background:#cf222e2e}.file{font-weight:600}form{position:fixed;inset:auto 0 0;padding:14px 20px;background:Canvas;border-top:1px solid #8884;text-align:center}button{font:inherit;font-weight:600;padding:10px 22px;border:0;border-radius:8px;background:#1f6feb;color:#fff;cursor:pointer}.wait{opacity:.5;cursor:default}`;
// Ignores a click meant for the page this tab just covered: the button needs a calm moment
// since the page appeared and since the last try, a window large enough to read, and a mouse
// that came from elsewhere on this page. So clicks aimed at one spot never reach it.
const js = `const b=document.querySelector("button");let last,t,away,mouse;const ready=()=>!document.hidden&&innerWidth>=360&&innerHeight>=300&&performance.now()-last>=1000&&(away||mouse===false);const show=()=>b.classList.toggle("wait",!ready());const rest=()=>{last=performance.now();show();clearTimeout(t);t=setTimeout(show,1050)};const appear=()=>{away=false;mouse=undefined;rest()};document.addEventListener("visibilitychange",appear);window.addEventListener("focus",appear);document.addEventListener("pointermove",(e)=>{if(e.pointerType==="mouse"&&!b.contains(e.target)){away=true;show()}});document.addEventListener("pointerdown",(e)=>{mouse=e.pointerType==="mouse"},true);document.addEventListener("keydown",()=>{mouse=false;show()},true);b.form.onsubmit=(e)=>{if(!ready())e.preventDefault();rest()};appear()`;

// The user's own way to apply, without going back to the chat. It has its own origin,
// so scripts of the previewed app can neither read it nor press the button.
export async function createReview({ read, apply }) {
  const path = "/" + randomBytes(32).toString("hex");
  let origin, done;
  const server = http.createServer(async (req, res) => {
    const t = /^pt\b/i.test(req.headers["accept-language"] || "") ? pt : en;
    const send = (status, body, script = "") => {
      const nonce = randomBytes(16).toString("base64");
      res
        .writeHead(status, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
          "Cross-Origin-Opener-Policy": "same-origin",
          "Cross-Origin-Resource-Policy": "same-origin",
          "Referrer-Policy": "same-origin",
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
        })
        .end(
          `<!doctype html><html lang="${t.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title} · Midas</title><style nonce="${nonce}">${css}</style></head><body>${body}${script && `<script nonce="${nonce}">${script}</script>`}</body></html>`,
        );
    };
    try {
      if ("http://" + req.headers.host !== origin || req.url !== path)
        return res.writeHead(404).end();
      if (req.method === "GET") {
        const { files, deleted, added, revision, diff, busy } = read();
        if (!files.length)
          return send(
            200,
            done
              ? `<h1>${t.applied}</h1>${list(done)}<p>${t.close}</p>`
              : `<h1>${t.empty}</h1>`,
          );
        const label = (f) =>
          deleted.includes(f)
            ? ` <strong>(${t.deleted})</strong>`
            : added.includes(f)
              ? ` (${t.added})`
              : "";
        let head = true;
        const lines = diff.split("\n").map((line) => {
          if (line.startsWith("diff --git ")) head = true;
          else if (line.startsWith("@@ ")) head = false;
          const kind = line.startsWith("diff --git ")
            ? "file"
            : head
              ? ""
              : line[0] === "+"
                ? "add"
                : line[0] === "-"
                  ? "del"
                  : "";
          return `<span class="${kind}">${esc(line)}</span>`;
        });
        return send(
          200,
          `<h1>${t.title}</h1><p>${busy ? t.busy : t.intro}</p>${list(files, label)}<pre>${lines.join("")}</pre>${busy ? `<meta http-equiv="refresh" content="3">` : `<form method="post"><input type="hidden" name="revision" value="${revision}"><button class="wait">${t.apply}</button></form>`}`,
          busy ? "" : js,
        );
      }
      if (req.method !== "POST" || req.headers.origin !== origin)
        return res.writeHead(403).end();
      let body = "";
      for await (const chunk of req)
        if ((body += chunk).length > 1024) return res.writeHead(413).end();
      try {
        done = apply(new URLSearchParams(body).get("revision"));
        // A reload then shows the result instead of applying again.
        res.writeHead(303, { Location: path }).end();
      } catch (e) {
        const why = t[e.code]
          ? t[e.code] + (e.file ? " " + e.file : "")
          : e.message;
        if (e.applied)
          send(
            200,
            `<h1>${t.applied}</h1>${list(e.applied)}<p>${t.partial} ${esc(e.message)}</p>`,
          );
        else
          send(
            409,
            `<h1>${t.failed}</h1><p>${esc(why)}</p><p><a href="${path}">${t.back}</a></p>`,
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
