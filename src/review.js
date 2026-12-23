import http from "node:http";
import { randomBytes } from "node:crypto";

const en = {
  lang: "en",
  title: "Review and apply",
  intro: "These changes will be written to your project files.",
  introBranch:
    "Temporary branch preview — your original branch stays untouched until you incorporate.",
  apply: "Apply to project",
  applyBranch: "Incorporate into ",
  discard: "Discard changes",
  confirmDiscard: "Confirm discard?",
  discarded: "Changes discarded",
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
  filesOne: "1 changed file",
  filesMany: " changed files",
  diffLabel: "Changes diff",
  hintMove: "Move mouse to enable…",
  hintWait: "Ready in a moment…",
  hintSize: "Widen window to confirm",
  hintConfirm: "Click again to discard changes, or press Esc to cancel.",
};
const pt = {
  lang: "pt-BR",
  title: "Revisar e aplicar",
  intro: "Estas mudanças serão gravadas nos arquivos do seu projeto.",
  introBranch:
    "Preview em branch temporária — sua branch original não foi alterada até você incorporar.",
  apply: "Aplicar no projeto",
  applyBranch: "Incorporar em ",
  discard: "Descartar alterações",
  confirmDiscard: "Confirmar descarte?",
  discarded: "Alterações descartadas",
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
  filesOne: "1 arquivo alterado",
  filesMany: " arquivos alterados",
  diffLabel: "Diferenças dos arquivos",
  hintMove: "Mova o mouse para liberar…",
  hintWait: "Liberando em 1s…",
  hintSize: "Amplie a janela para confirmar",
  hintConfirm:
    "Clique novamente para descartar, ou pressione Esc para cancelar.",
};

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

const emblemSvg = `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4.5 14.5V5.5l5.5 5.2 5.5-5.2v9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const branchSvg = `<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><circle cx="5" cy="4" r="1.6"/><circle cx="5" cy="12" r="1.6"/><circle cx="11.5" cy="6" r="1.6"/><path d="M5 5.6v4.8M11.5 7.6c0 2-2 2.6-6.5 2.6"/></svg>`;
const spinSvg = `<svg class="spin" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="8" cy="8" r="6" opacity=".22"/><path d="M14 8a6 6 0 0 0-6-6"/></svg>`;
const stateIcons = {
  ok: `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><path d="M4.5 10.5l3.7 3.7L15.5 6.5"/></svg>`,
  discard: `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><path d="M4.5 9.5a5.5 5.5 0 1 1 1.6 3.9M4.5 5v4.5H9"/></svg>`,
  empty: `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><rect x="3.5" y="4.5" width="13" height="11" rx="2"/><path d="M3.5 10.5h3.5l1.5 2h3l1.5-2h3.5"/></svg>`,
  warn: `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><path d="M10 3.8L3 16h14L10 3.8zM10 8.5v3.3M10 14.1h.01"/></svg>`,
  bad: `<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6.5v4M10 13.6h.01"/></svg>`,
};

const css = `:root{
  color-scheme:light dark;
  --bg:#f8f8fa;
  --surface:#ffffff;
  --well:#f2f3f6;
  --bar-bg:rgba(248,248,250,.84);
  --fg:#111216;
  --muted:#5c6070;
  --line:rgba(17,18,22,.09);
  --line-strong:rgba(17,18,22,.16);
  --accent:#5b5bd6;
  --accent-hover:#4e4ec8;
  --accent-fg:#ffffff;
  --accent-soft:color-mix(in srgb,var(--accent) 10%,transparent);
  --accent-text:#4444b8;
  --ok:#0d7a54;
  --bad:#c81940;
  --bad-bg:#c81940;
  --bad-hover:#ad1436;
  --warn:#9c5200;
  --shadow:0 1px 2px rgba(17,18,22,.04),0 10px 28px -12px rgba(17,18,22,.1);
}
@media (prefers-color-scheme:dark){
  :root{
    --bg:#0e0f12;
    --surface:#16171d;
    --well:#111217;
    --bar-bg:rgba(14,15,18,.84);
    --fg:#f2f3f5;
    --muted:#9397a8;
    --line:rgba(255,255,255,.09);
    --line-strong:rgba(255,255,255,.16);
    --accent:#625fd6;
    --accent-hover:#5653c9;
    --accent-fg:#ffffff;
    --accent-soft:color-mix(in srgb,var(--accent) 16%,transparent);
    --accent-text:#a8a5ff;
    --ok:#34d399;
    --bad:#fb7185;
    --bad-bg:#dc2646;
    --bad-hover:#c41e3d;
    --warn:#f59e0b;
    --shadow:inset 0 1px 0 rgba(255,255,255,.05),0 14px 36px -14px rgba(0,0,0,.6);
  }
}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth}
body{
  margin:0;
  min-height:100dvh;
  background:var(--bg);
  color:var(--fg);
  font:14px/1.55 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased;
  text-rendering:optimizeLegibility;
  padding:28px 20px 120px;
}
main{max-width:960px;margin:0 auto}
svg{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;flex:none}
.top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 14px;margin-bottom:20px}
.brand{display:inline-flex;align-items:center;gap:9px;font-weight:600;font-size:13.5px;letter-spacing:-.015em;color:var(--fg)}
.emblem{
  width:24px;height:24px;border-radius:7px;
  background:var(--accent);color:var(--accent-fg);
  display:inline-flex;align-items:center;justify-content:center;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 1px 3px rgba(0,0,0,.18);
}
.branch{
  display:inline-flex;align-items:center;gap:6px;max-width:100%;
  padding:4px 10px;border-radius:999px;
  background:var(--well);border:1px solid var(--line);
  color:var(--muted);font-size:12px;line-height:1.3;
  overflow:hidden;
}
.branch code{
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:11.5px;color:var(--fg);font-weight:500;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.branch .arrow{color:var(--muted);flex:none}
header.head{margin-bottom:20px}
h1{font-size:22px;font-weight:650;letter-spacing:-.025em;line-height:1.25;margin:0 0 6px}
.intro{margin:0;color:var(--muted);font-size:14px}
.busy-banner{
  display:flex;align-items:center;gap:10px;
  margin-top:14px;padding:10px 14px;border-radius:10px;
  background:var(--accent-soft);
  border:1px solid color-mix(in srgb,var(--accent) 24%,transparent);
  color:var(--accent-text);font-size:13.5px;font-weight:500;
}
.spin{animation:midas-spin .9s linear infinite}
@keyframes midas-spin{to{transform:rotate(360deg)}}
.card{
  background:var(--surface);
  border:1px solid var(--line);
  border-radius:12px;
  box-shadow:var(--shadow);
  overflow:hidden;
}
.files-card{margin-bottom:16px}
.card-head{
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;
  padding:10px 14px;
  background:var(--well);
  border-bottom:1px solid var(--line);
  font-size:12.5px;font-weight:600;color:var(--muted);
  font-variant-numeric:tabular-nums;
}
.totals{display:inline-flex;align-items:center;gap:8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px}
.stat-add{color:var(--ok)}
.stat-del{color:var(--bad)}
.file-list{list-style:none;margin:0;padding:0}
.file-list li{border-top:1px solid var(--line)}
.file-list li:first-child{border-top:0}
.file-row{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:9px 14px;color:inherit;text-decoration:none;
  transition:background .12s ease;
}
a.file-row:hover{background:var(--well)}
.file-name{
  display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:12.5px;word-break:break-word;
}
.file-dir{color:var(--muted)}
.file-base{color:var(--fg);font-weight:500}
.badge{
  display:inline-flex;align-items:center;
  padding:1px 7px;border-radius:5px;
  font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;
  font-size:11px;font-weight:600;line-height:1.5;
  border:1px solid transparent;white-space:nowrap;
}
.badge-add{
  color:var(--ok);
  background:color-mix(in srgb,var(--ok) 12%,transparent);
  border-color:color-mix(in srgb,var(--ok) 25%,transparent);
}
.badge-del{
  color:var(--bad);
  background:color-mix(in srgb,var(--bad) 12%,transparent);
  border-color:color-mix(in srgb,var(--bad) 25%,transparent);
}
.file-stats{
  display:inline-flex;align-items:center;gap:6px;flex:none;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;
}
pre.diff{
  margin:0;
  font:12.5px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-variant-numeric:tabular-nums;
  background:var(--surface);
  border:1px solid var(--line);
  border-radius:12px;
  box-shadow:var(--shadow);
  overflow:auto;
  padding:0 0 10px;
}
pre.diff span{display:block;min-height:1.6em;padding:0 14px;white-space:pre}
pre.diff .file{
  background:var(--well);
  border-top:1px solid var(--line);
  border-bottom:1px solid var(--line);
  color:var(--fg);
  font-weight:600;
  padding:9px 14px;
  margin:10px 0 4px;
  scroll-margin-top:18px;
}
pre.diff .file:first-child{border-top:0;margin-top:0}
pre.diff .file:target{box-shadow:inset 3px 0 0 var(--accent)}
pre.diff .meta{color:var(--muted)}
pre.diff .hunk{
  color:var(--accent-text);
  background:var(--accent-soft);
  padding:3px 14px;
  margin:4px 0;
  font-weight:500;
}
pre.diff .add{
  color:var(--ok);
  background:color-mix(in srgb,var(--ok) 11%,transparent);
}
pre.diff .del{
  color:var(--bad);
  background:color-mix(in srgb,var(--bad) 11%,transparent);
}
.bar{
  position:fixed;inset:auto 0 0;z-index:10;
  padding:12px 20px;
  background:var(--bar-bg);
  backdrop-filter:blur(16px) saturate(160%);
  -webkit-backdrop-filter:blur(16px) saturate(160%);
  border-top:1px solid var(--line);
}
.bar-inner{
  max-width:960px;margin:0 auto;
  display:flex;align-items:center;justify-content:space-between;
  flex-wrap:wrap;gap:10px 14px;
}
.bar-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-left:auto}
.bar form{margin:0;max-width:100%}
.hint{
  font-size:12.5px;color:var(--muted);
  font-variant-numeric:tabular-nums;
  margin-right:auto;
}
.hint[hidden]{display:none}
button,input[type=submit],.btn-link{
  display:inline-flex;align-items:center;justify-content:center;
  font:inherit;font-size:13.5px;font-weight:600;line-height:1.3;
  min-height:38px;padding:8px 18px;max-width:100%;
  border-radius:8px;border:1px solid transparent;
  cursor:pointer;text-decoration:none;white-space:normal;text-align:center;
  transition:background .16s ease,color .16s ease,border-color .16s ease,box-shadow .16s ease,transform .08s ease;
}
button{
  background:var(--accent);color:var(--accent-fg);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 1px 2px rgba(0,0,0,.14);
}
button:hover:not(.wait){background:var(--accent-hover)}
button:active:not(.wait),input[type=submit]:active:not(.wait),.btn-link:active{transform:scale(.985)}
input.ghost,.btn-link{
  background:var(--surface);color:var(--fg);
  border-color:var(--line-strong);
}
input.ghost:hover:not(.wait),.btn-link:hover{background:var(--well)}
input.ghost.danger{
  background:var(--bad-bg);color:#ffffff;border-color:var(--bad-bg);
  box-shadow:0 1px 2px rgba(0,0,0,.16);
}
input.ghost.danger:hover{background:var(--bad-hover);border-color:var(--bad-hover)}
button.wait{
  background:color-mix(in srgb,var(--accent) 12%,var(--well));
  color:var(--muted);border-color:var(--line-strong);
  box-shadow:none;cursor:not-allowed;
}
input.ghost.wait{
  background:var(--well);color:var(--muted);
  border-color:var(--line);cursor:not-allowed;
}
a:focus-visible,button:focus-visible,input:focus-visible,pre:focus-visible{
  outline:2px solid var(--accent);outline-offset:2px;
}
.state-card{
  max-width:560px;margin:28px auto 0;padding:28px 24px;
  background:var(--surface);border:1px solid var(--line);
  border-radius:14px;box-shadow:var(--shadow);
}
.state-icon{
  width:42px;height:42px;border-radius:11px;margin-bottom:14px;
  display:inline-flex;align-items:center;justify-content:center;
  border:1px solid transparent;
}
.state-ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 12%,transparent);border-color:color-mix(in srgb,var(--ok) 24%,transparent)}
.state-discard,.state-empty{color:var(--muted);background:var(--well);border-color:var(--line)}
.state-warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 12%,transparent);border-color:color-mix(in srgb,var(--warn) 24%,transparent)}
.state-bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,transparent);border-color:color-mix(in srgb,var(--bad) 24%,transparent)}
.state-card h1{font-size:20px;margin:0 0 8px}
.state-card p{margin:0 0 14px;color:var(--muted)}
.state-card p:last-child{margin-bottom:0}
.state-files{
  margin:14px 0 16px;border:1px solid var(--line);
  border-radius:9px;overflow:hidden;background:var(--well);
}
.state-files .file-row{padding:7px 12px}
.callout{
  margin:14px 0 0;padding:10px 12px;border-radius:9px;
  background:color-mix(in srgb,var(--warn) 10%,transparent);
  border:1px solid color-mix(in srgb,var(--warn) 24%,transparent);
  color:var(--warn);font-size:13px;
}
@media (max-width:520px){
  body{padding:20px 14px 144px}
  .bar{padding:10px 14px}
  .bar-inner{justify-content:stretch}
  .bar-actions{width:100%;margin-left:0;justify-content:space-between}
  .bar form{flex:1 1 auto}
  .bar button,.bar input[type=submit]{width:100%}
}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  .spin{animation:none}
  button,input[type=submit],.btn-link,.file-row{transition:none}
}`;

// Ignores a click meant for the page this tab just covered: the button needs a calm moment
// since the page appeared and since the last try, a window large enough to read, and a mouse
// that came from elsewhere on this page. So clicks aimed at one spot never reach it.
// Discard also requires a 2nd click within 6s so destructive actions are never accidental.
const js = `const bs=[...document.querySelectorAll(".bar button,.bar input[type=submit]")];
const hint=document.querySelector(".hint");
const disc=document.querySelector(".bar input[type=submit]");
let last,t,away,mouse,armT;
const armed=()=>disc&&disc.dataset.armed==="1";
const disarm=()=>{clearTimeout(armT);if(!armed())return;disc.dataset.armed="0";disc.value=disc.dataset.label;disc.classList.remove("danger");show()};
const sized=()=>innerWidth>=360&&innerHeight>=300;
const calm=()=>performance.now()-last>=1000;
const ready=()=>!document.hidden&&sized()&&calm()&&(away||mouse===false);
const show=()=>{
  const ok=ready();
  for(const b of bs){
    b.classList.toggle("wait",!ok);
    if(ok)b.removeAttribute("aria-describedby");
    else b.setAttribute("aria-describedby","bar-hint");
  }
  if(!hint)return;
  if(ok){
    if(armed()){hint.hidden=false;hint.textContent=hint.dataset.confirm;return}
    hint.textContent="";hint.hidden=true;return;
  }
  hint.hidden=false;
  hint.textContent=!sized()?hint.dataset.size:!away&&mouse!==false?hint.dataset.move:hint.dataset.wait;
};
const rest=()=>{last=performance.now();show();clearTimeout(t);t=setTimeout(show,1050)};
const appear=()=>{away=false;mouse=matchMedia("(pointer: coarse)").matches?false:undefined;disarm();rest()};
document.addEventListener("visibilitychange",appear);
window.addEventListener("focus",appear);
window.addEventListener("resize",show);
document.addEventListener("pointermove",(e)=>{if(e.pointerType==="mouse"&&!bs.some(b=>b.contains(e.target))){away=true;show()}});
document.addEventListener("pointerdown",(e)=>{mouse=e.pointerType==="mouse";if(disc&&!disc.contains(e.target))disarm();show()},true);
document.addEventListener("keydown",(e)=>{mouse=false;if(e.key==="Escape")disarm();show()},true);
for(const f of document.querySelectorAll(".bar form")){
  f.onsubmit=(e)=>{
    if(!ready()){e.preventDefault();rest();return}
    if(disc&&f.contains(disc)){
      if(!armed()){
        e.preventDefault();
        disc.dataset.armed="1";
        disc.value=disc.dataset.confirm;
        disc.classList.add("danger");
        show();
        clearTimeout(armT);
        armT=setTimeout(disarm,6000);
        return;
      }
      clearTimeout(armT);
    }
    rest();
  };
}
appear();`;

const busyJs = `const poll=async()=>{
  if(document.hidden)return;
  try{
    const r=await fetch(location.pathname,{headers:{"X-Midas-Status":"1"},cache:"no-store"});
    if(!r.ok)return;
    const d=await r.json();
    if(!d.busy)location.reload();
  }catch{}
};
setInterval(poll,2000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll()});`;

const splitPath = (file) => {
  const i = file.lastIndexOf("/");
  if (i === -1) return `<span class="file-base">${esc(file)}</span>`;
  return `<span class="file-dir">${esc(file.slice(0, i + 1))}</span><span class="file-base">${esc(file.slice(i + 1))}</span>`;
};

const matchDiffFile = (line, files) => {
  if (line.startsWith("diff --git ")) {
    const rest = line.slice(11);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (rest === `a/${f} b/${f}` || rest === `"a/${f}" "b/${f}"`) return i;
    }
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (rest.endsWith(` b/${f}`) || rest.endsWith(` "b/${f}"`)) return i;
    }
  } else if (line.startsWith("Binary file changed: ")) {
    return files.indexOf(line.slice(21));
  }
  return -1;
};

const parseDiff = (diff, files) => {
  const stats = files.map(() => ({ add: 0, del: 0 }));
  const anchored = new Set();
  let head = true;
  let cur = -1;
  let totalAdd = 0;
  let totalDel = 0;
  const lines = diff.split(/\r?\n/).map((line) => {
    const isFile =
      line.startsWith("diff --git ") ||
      line.startsWith("Binary file changed: ");
    if (isFile) {
      head = true;
      cur = matchDiffFile(line, files);
      let idAttr = "";
      if (cur !== -1 && !anchored.has(cur)) {
        anchored.add(cur);
        idAttr = ` id="file-${cur}"`;
      }
      return `<span${idAttr} class="file">${esc(line)}</span>`;
    }
    if (line.startsWith("@@ ")) {
      head = false;
      return `<span class="hunk">${esc(line)}</span>`;
    }
    if (head) return `<span class="meta">${esc(line)}</span>`;
    if (line[0] === "+") {
      if (cur !== -1) stats[cur].add++;
      totalAdd++;
      return `<span class="add">${esc(line)}</span>`;
    }
    if (line[0] === "-") {
      if (cur !== -1) stats[cur].del++;
      totalDel++;
      return `<span class="del">${esc(line)}</span>`;
    }
    if (line[0] === "\\") return `<span class="meta">${esc(line)}</span>`;
    return `<span>${esc(line)}</span>`;
  });
  return { lines, stats, anchored, totalAdd, totalDel };
};

const topBar = (branch, baseBranch) => {
  const pill = branch
    ? `<span class="branch">${branchSvg}<code>${esc(branch)}</code><span class="arrow" aria-hidden="true">→</span><code>${esc(baseBranch || "HEAD")}</code></span>`
    : "";
  return `<div class="top"><span class="brand"><span class="emblem">${emblemSvg}</span>Midas</span>${pill}</div>`;
};

const simpleList = (files) =>
  files.length
    ? `<div class="state-files"><ul class="file-list">${files.map((f) => `<li><div class="file-row"><span class="file-name">${splitPath(f)}</span></div></li>`).join("")}</ul></div>`
    : "";

const statePage = (kind, title, inner) =>
  `${topBar()}<section class="state-card"><div class="state-icon state-${kind}">${stateIcons[kind]}</div><h1>${title}</h1>${inner}</section>`;

// The user's own way to apply, without going back to the chat. It has its own origin,
// so scripts of the previewed app can neither read it nor press the button.
export async function createReview({ read, apply, discard }) {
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
          const { busy, files, revision } = read();
          return res
            .writeHead(200, {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store",
              "Cross-Origin-Resource-Policy": "same-origin",
              "X-Content-Type-Options": "nosniff",
            })
            .end(
              JSON.stringify({
                busy: Boolean(busy),
                files: files.length,
                revision,
              }),
            );
        }
        const {
          files,
          deleted,
          added,
          revision,
          diff,
          busy,
          branch,
          baseBranch,
        } = read();
        if (!files.length)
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
        const { lines, stats, anchored, totalAdd, totalDel } = parseDiff(
          diff,
          files,
        );
        const countLabel =
          files.length === 1 ? t.filesOne : `${files.length}${t.filesMany}`;
        const totals =
          totalAdd || totalDel
            ? `<span class="totals">${totalAdd ? `<span class="stat-add">+${totalAdd}</span>` : ""}${totalDel ? `<span class="stat-del">-${totalDel}</span>` : ""}</span>`
            : "";
        const fileRows = files
          .map((f, i) => {
            const badge = deleted.includes(f)
              ? `<strong class="badge badge-del">${t.deleted}</strong>`
              : added.includes(f)
                ? `<span class="badge badge-add">${t.added}</span>`
                : "";
            const { add, del } = stats[i];
            const statHtml =
              add || del
                ? `<span class="file-stats">${add ? `<span class="stat-add">+${add}</span>` : ""}${del ? `<span class="stat-del">-${del}</span>` : ""}</span>`
                : "";
            const inner = `<span class="file-name">${splitPath(f)}${badge}</span>${statHtml}`;
            return `<li>${anchored.has(i) ? `<a class="file-row" href="#file-${i}">${inner}</a>` : `<div class="file-row">${inner}</div>`}</li>`;
          })
          .join("");
        const filesCard = `<section class="card files-card"><div class="card-head"><span>${countLabel}</span>${totals}</div><ul class="file-list">${fileRows}</ul></section>`;
        const intro = branch ? t.introBranch : t.intro;
        const buttonLabel = branch
          ? t.applyBranch + esc(baseBranch || "HEAD")
          : t.apply;
        const discardForm = discard
          ? `<form method="post"><input type="hidden" name="revision" value="${revision}"><input type="hidden" name="action" value="discard"><input type="submit" class="ghost wait" value="${t.discard}" data-label="${t.discard}" data-confirm="${t.confirmDiscard}" aria-describedby="bar-hint"></form>`
          : "";
        const busyBanner = busy
          ? `<div class="busy-banner" role="status" aria-live="polite">${spinSvg}<span>${t.busy}</span></div>`
          : "";
        const bar = busy
          ? ""
          : `<div class="bar"><div class="bar-inner"><span id="bar-hint" class="hint" role="status" aria-live="polite" data-move="${t.hintMove}" data-wait="${t.hintWait}" data-size="${t.hintSize}" data-confirm="${t.hintConfirm}">${t.hintMove}</span><div class="bar-actions">${discardForm}<form method="post"><input type="hidden" name="revision" value="${revision}"><button class="wait" aria-describedby="bar-hint">${buttonLabel}</button></form></div></div></div>`;
        return send(
          200,
          `${topBar(branch, baseBranch)}<header class="head"><h1>${t.title}</h1><p class="intro">${intro}</p>${busyBanner}</header>${filesCard}<pre class="diff" tabindex="0" aria-label="${t.diffLabel}">${lines.join("")}</pre>${bar}`,
          busy ? busyJs : js,
          busy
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
