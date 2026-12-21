// Generated from inspector/ with npm run inspector. Edit the source modules.
(() => {
  // inspector/identity.js
  var clip = (s) => s.length > 240 ? "…" + s.slice(-239) : s;
  var fiber = (el) => el[Object.keys(el).find((k) => k.startsWith("__reactFiber$"))];
  function source(el) {
    const raw = el.dataset?.aponta;
    if (raw)
      try {
        return decodeURIComponent(raw);
      } catch {
        return null;
      }
    const loc = el.__svelte_meta?.loc;
    if (loc) return clip(loc.file + ":" + loc.line + ":" + loc.column);
    const f = fiber(el);
    const s = f?._debugSource;
    if (s) return clip(s.fileName + ":" + s.lineNumber + ":" + s.columnNumber);
    for (const [, url, line, col] of String(f?._debugStack?.stack).matchAll(
      /(https?:\/\/[^\s()]+):(\d+):(\d+)/g
    ))
      if (!url.includes("/node_modules/"))
        try {
          return clip(
            "~" + new URL(url).pathname.slice(1) + ":" + line + ":" + col
          );
        } catch {
        }
    const file = el.__vueParentComponent?.type?.__file;
    return file ? clip(file) : null;
  }
  function component(el) {
    const type = fiber(el)?._debugOwner?.type || el.__vueParentComponent?.type || {};
    const name = el.dataset?.odComponent || type.displayName || type.name || type.__name;
    return typeof name === "string" ? name.slice(0, 240) : null;
  }
  function record(el) {
    const id = el.closest("[data-record-id]")?.dataset.recordId;
    return id && /^[\w-]{1,80}$/.test(id) ? id : void 0;
  }
  function resolveRecord(item) {
    if (!item.record || !item.source) return null;
    const roots = document.querySelectorAll(
      '[data-record-id="' + CSS.escape(item.record) + '"]'
    );
    if (roots.length !== 1) return null;
    const root = roots[0];
    const candidates2 = [root, ...root.getElementsByTagName(item.tag)].filter(
      (n) => n.localName === item.tag && source(n) === item.source && record(n) === item.record
    );
    return candidates2.length === 1 ? candidates2[0] : null;
  }
  function instance(el) {
    const parts = [];
    for (let n = el; n?.parentElement && n !== document.body; n = n.parentElement)
      parts.unshift(
        n.localName + ":nth-child(" + (Array.prototype.indexOf.call(n.parentElement.children, n) + 1) + ")"
      );
    return "body > " + parts.join(" > ");
  }
  function describeElement(el, inputs) {
    const s = getComputedStyle(el), b = el.getBoundingClientRect(), styles = {}, variables = {}, parents = [], scroll = [];
    for (const k in inputs) {
      if (!(el instanceof SVGElement) && ["fill", "stroke", "stroke-width"].includes(k))
        continue;
      if (s.getPropertyValue(k) && !s.getPropertyValue(k).includes("url("))
        styles[k] = s.getPropertyValue(k).slice(0, 240);
    }
    for (const k of Array.from(s).filter((k2) => k2.startsWith("--")).slice(0, 200)) {
      const v = s.getPropertyValue(k).trim();
      if (/^#[\da-f]{3,8}$|^rgba?\([\d.,% /]+\)$|^-?[\d.]+(px|rem|em|%)$/i.test(
        v
      ) && Object.keys(variables).length < 8)
        variables[k.slice(0, 240)] = v.slice(0, 240);
    }
    for (let n = el.parentElement; n; n = n.parentElement) {
      if (parents.length < 8)
        parents.push((source(n) || n.localName).slice(0, 240));
      if (scroll.length < 12 && (n.scrollHeight > n.clientHeight || n.scrollWidth > n.clientWidth))
        scroll.push({ tag: n.localName, offset: [n.scrollLeft, n.scrollTop] });
    }
    return {
      source: source(el),
      record: record(el),
      component: component(el),
      tag: el.localName,
      path: instance(el),
      classes: [...el.classList].join(" ").slice(0, 240),
      box: [b.x, b.y, b.width, b.height].map(Math.round),
      styles,
      variables,
      parents,
      scroll,
      related: [el.previousElementSibling, el.nextElementSibling].filter(Boolean).map((n) => source(n) || n.localName)
    };
  }

  // inspector/draft.js
  function attachExport($, payload) {
    $("save").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(
          [
            JSON.stringify(
              { prompt: $("prompt").value, selection: payload() },
              null,
              2
            )
          ],
          { type: "application/json" }
        )
      );
      a.download = "open-designer.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
    };
  }
  function attachDraft($, selection, select) {
    const key = "od:session";
    if (/^#od=[a-f0-9]{64}$/.test(location.hash)) {
      sessionStorage.setItem(key, location.hash.slice(4));
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search
      );
    }
    const token = sessionStorage.getItem(key);
    const draftKey = "od:draft:" + location.pathname;
    function saveDraft() {
      if (!token) return;
      const targets = selection().map(({ path, source: source2, tag, record: record2 }) => ({
        record: record2,
        path,
        source: source2,
        tag
      }));
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({
          prompt: $("prompt").value,
          scope: $("scope").value,
          targets
        })
      );
    }
    $("prompt").oninput = saveDraft;
    $("scope").addEventListener("change", saveDraft);
    function restoreDraft(attempt = 0) {
      if (!token || selection().length) return;
      const raw = sessionStorage.getItem(draftKey);
      if (!raw) return;
      try {
        const { prompt, scope, targets } = JSON.parse(raw);
        $("prompt").value = prompt;
        $("scope").value = scope;
        if (!targets.length) return;
        const nodes = targets.map(
          (t) => t.record ? resolveRecord(t) : document.querySelector(t.path)
        );
        if (nodes.every(
          (n, i) => n && n.localName === targets[i].tag && targets[i].source && source(n) === targets[i].source
        )) {
          select(nodes);
          $("info").title = "Confira a seleção restaurada";
        } else if (attempt < 20) {
          setTimeout(() => restoreDraft(attempt + 1), 100);
        } else {
          $("info").textContent = "A página mudou. Selecione o elemento novamente.";
        }
      } catch {
        sessionStorage.removeItem(draftKey);
      }
    }
    return { token, saveDraft, restoreDraft };
  }

  // inspector/panel.css
  var panel_default = ':host {\n  all: initial;\n  color-scheme: light;\n}\n* {\n  box-sizing: border-box;\n}\n[hidden] {\n  display: none !important;\n}\nsection,\n.mark,\n#cropBox {\n  position: fixed;\n  z-index: 2147483647;\n  font:\n    14px/1.4 Inter,\n    "Segoe UI",\n    system-ui,\n    sans-serif;\n  color: #202331;\n}\nsection {\n  right: min(18px, 3vw);\n  bottom: 16px;\n  width: min(var(--panel-width, 396px), 94vw);\n  max-height: min(624px, calc(100dvh - 32px));\n  display: flex;\n  flex-direction: column;\n  background: #fff;\n  border: 1px solid #21223b1c;\n  border-radius: 20px;\n  box-shadow:\n    0 18px 65px #14163729,\n    0 3px 12px #10112312;\n  overflow: hidden;\n}\nheader,\nnav,\nfooter,\n.row,\nbutton,\nb,\n#status {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\nheader {\n  padding: 13px 16px 11px;\n  cursor: grab;\n  touch-action: none;\n  user-select: none;\n}\nheader:active {\n  cursor: grabbing;\n}\nsvg {\n  width: 17px;\n  height: 17px;\n  fill: none;\n  stroke: currentColor;\n  stroke-width: 1.8;\n  stroke-linecap: round;\n  stroke-linejoin: round;\n  flex: none;\n}\nb {\n  font-size: 16px;\n  font-weight: 650;\n  letter-spacing: -0.45px;\n  gap: 9px;\n}\nb svg {\n  width: 28px;\n  height: 28px;\n  padding: 6px;\n  color: white;\n  fill: white;\n  background: linear-gradient(140deg, #947bff, #5c43e6);\n  border-radius: 8px;\n}\n#status {\n  margin-left: auto;\n  font-size: 13px;\n  color: #64677b;\n  background: #f3f4f8;\n  padding: 3px 8px;\n  border-radius: 20px;\n}\n#status:empty {\n  display: none;\n}\nheader b {\n  margin-right: auto;\n}\nbutton,\ninput,\ntextarea,\nselect {\n  font: inherit;\n  color: inherit;\n  background: none;\n  border: 0;\n  border-radius: 8px;\n  padding: 8px 9px;\n  min-width: 0;\n}\nbutton,\nsummary,\nselect {\n  cursor: pointer;\n}\nbutton {\n  justify-content: center;\n  font-weight: 550;\n  white-space: nowrap;\n  transition:\n    background 0.15s,\n    color 0.15s;\n}\nbutton:hover {\n  background: #eceef4;\n}\nbutton:disabled {\n  opacity: 0.45;\n  cursor: default;\n}\n:focus-visible {\n  outline: 2px solid #8066ff;\n  outline-offset: 1px;\n}\n#fold {\n  font-size: 18px;\n  width: 26px;\n  height: 26px;\n  color: #64677b;\n}\nnav {\n  margin: 0 15px 12px;\n  background: #f2f3f7;\n  padding: 4px;\n  border-radius: 12px;\n  gap: 2px;\n}\nnav button {\n  flex: 1;\n  padding: 8px 4px;\n  color: #626678;\n}\nbutton.on {\n  background: white;\n  box-shadow: 0 1px 4px #181a3720;\n  color: #6044dd;\n}\n#body {\n  min-height: 0;\n  display: flex;\n  flex-direction: column;\n  overflow: auto;\n  scrollbar-width: thin;\n}\n#scroll {\n  overflow: auto;\n  scrollbar-width: thin;\n  min-height: 44px;\n  max-height: 34dvh;\n  padding: 0 17px;\n}\n#info {\n  margin: 0 0 10px;\n  color: #61667b;\n  font-size: 14px;\n  overflow-wrap: anywhere;\n}\n.row {\n  gap: 5px;\n  margin-bottom: 10px;\n  color: #565c72;\n}\n.row button,\nselect,\ninput {\n  background: #f4f5f9;\n  border: 1px solid #e8eaf1;\n}\nselect {\n  flex: 1;\n}\n#compare {\n  margin-left: auto;\n}\ndetails {\n  border-top: 1px solid #eceef3;\n  padding: 0;\n}\nsummary {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  font-weight: 600;\n  padding: 9px 1px;\n  list-style: none;\n}\nsummary::after {\n  content: "";\n  width: 6px;\n  height: 6px;\n  border: solid #85899b;\n  border-width: 0 1.5px 1.5px 0;\n  transform: rotate(45deg);\n  margin-right: 5px;\n}\ndetails[open] > summary:after {\n  transform: rotate(225deg);\n}\nlabel {\n  display: grid;\n  grid-template-columns: 42% 1fr;\n  align-items: center;\n  margin-bottom: 7px;\n  color: #606577;\n}\ninput[type="color"] {\n  width: 100%;\n  height: 38px;\n  padding: 2px;\n  cursor: pointer;\n}\ninput::-webkit-color-swatch {\n  border: 0;\n  border-radius: 5px;\n}\n#fields details:first-child label {\n  display: inline-flex;\n  width: 49%;\n  gap: 9px;\n  flex-direction: row-reverse;\n  justify-content: flex-end;\n}\n#fields input[type="color"] {\n  width: 46px;\n}\n#context {\n  color: #73788b;\n}\npre {\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n#composer {\n  flex: none;\n  margin: 9px 14px 13px;\n  border: 1px solid #dfe1eb;\n  background: #fafbfe;\n  border-radius: 14px;\n  padding: 8px;\n}\n#composer:focus-within {\n  border-color: #927aff;\n  box-shadow: 0 0 0 3px #7355ff10;\n}\ntextarea {\n  width: 100%;\n  display: block;\n  resize: none;\n  font-size: 15px;\n  padding: 4px 6px;\n  outline: none !important;\n}\ntextarea::placeholder {\n  color: #82869b;\n}\nfooter {\n  margin-top: 5px;\n  color: #656b80;\n}\n#send {\n  margin-left: auto;\n  background: #684bea;\n  color: white;\n  padding: 9px 13px;\n  border-radius: 9px;\n}\n#send:hover:enabled {\n  background: #5536df;\n}\n#save {\n  padding: 7px;\n}\n#notice,\n#jobs p {\n  font-size: 13px;\n  color: #5e647b;\n  margin: 0 15px 9px;\n  overflow-wrap: anywhere;\n}\n#notice:empty,\n#jobs:empty {\n  display: none;\n}\n#jobs {\n  overflow: auto;\n  max-height: 88px;\n  flex-shrink: 0;\n  scrollbar-width: thin;\n}\n#jobs p {\n  background: #f4f5fa;\n  border-radius: 9px;\n  padding: 8px 10px;\n}\n#jobs button {\n  display: inline-flex;\n  color: #6244cf;\n  padding: 2px 6px;\n}\nsection[data-browse] #body {\n  display: none;\n}\n.mark,\n#cropBox {\n  pointer-events: none;\n  outline: 2px solid #7355ff;\n  background: #7258ff12;\n}\n.mark i {\n  position: absolute;\n  top: 0;\n  left: 0;\n  font: 600 11px system-ui;\n  color: white;\n  background: #7258fa;\n  padding: 2px 5px;\n  border-radius: 4px;\n}\n#cropBox {\n  outline-style: dashed;\n}\n#grip {\n  width: 16px;\n  height: 24px;\n  flex: none;\n  background: radial-gradient(circle, #8890a3 1.7px, transparent 2px) center/8px\n    8px;\n  margin-right: 5px;\n  cursor: grab;\n}\nheader[data-moving] {\n  background: #f1eeff;\n  cursor: grabbing;\n}\nheader button {\n  color: #62677c;\n  padding: 6px;\n}\n.row {\n  gap: 7px;\n}\n.row button {\n  padding: 9px;\n}\n#info {\n  display: flex;\n  gap: 9px;\n  align-items: center;\n  margin: 0 0 14px;\n}\n#info strong {\n  font-size: 16px;\n  color: #212338;\n}\n#info small {\n  font-size: 13px;\n  margin-left: auto;\n  overflow: hidden;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n#context {\n  border-top: 0;\n}\n#context summary {\n  font-weight: 450;\n  font-size: 13px;\n}\n#jobs p {\n  display: grid;\n  grid-template-columns: 1fr auto;\n  gap: 4px;\n  padding: 8px 11px;\n  margin: 0 14px 9px;\n}\n#jobs strong {\n  color: #33384c;\n  font-size: 14px;\n}\n#jobs span {\n  grid-column: 1/-1;\n}\n#jobs button {\n  grid-area: 1/2;\n}\n#jobs p[data-state="done"] strong {\n  color: #137551;\n}\n#jobs p[data-state="failed"] strong {\n  color: #c12e41;\n}\n#jobs p[data-state="active"],\n#jobs p[data-state="queued"] {\n  background: #f1efff;\n}\n#jobs p[data-state="active"] strong,\n#jobs p[data-state="queued"] strong {\n  color: #583bd6;\n}\n#composer {\n  padding: 10px;\n}\n#composer footer small {\n  padding-left: 8px;\n  font-size: 12px;\n}\n#scroll {\n  min-height: 55px;\n}\n#scroll:has(#edit[hidden]) #context {\n  display: none;\n}\n@media (max-width: 495px) {\n  section {\n    font-size: 14px;\n  }\n  header {\n    padding: 13px 12px;\n  }\n  b {\n    font-size: 16px;\n  }\n  nav {\n    margin: 0 10px 12px;\n  }\n  #scroll {\n    padding: 0 13px;\n  }\n  .row {\n    flex-wrap: wrap;\n  }\n  .row button {\n    padding: 7px;\n  }\n  #composer {\n    margin: 8px 10px 10px;\n  }\n  #composer footer small {\n    display: none;\n  }\n  #grip {\n    margin: 0;\n  }\n  #expand {\n    display: none;\n  }\n  nav button {\n    font-size: 13px;\n  }\n  #info {\n    flex-wrap: wrap;\n  }\n}\n@media (max-width: 365px) {\n  nav button {\n    font-size: 13px;\n    gap: 2px;\n  }\n  nav svg {\n    display: none;\n  }\n}\n';

  // inspector/panel.html
  var panel_default2 = '<div id="marks"></div>\n<div id="cropBox" hidden></div>\n<section>\n  <header title="Arraste para mover · Clique duas vezes para reposicionar">\n    <span\n      id="grip"\n      tabindex="0"\n      role="button"\n      aria-label="Mover painel com as setas"\n      title="Arraste para mover ou use as setas"\n    ></span\n    ><b\n      ><svg aria-hidden="true" viewBox="0 0 24 24">\n        <path d="M3 3l18 10-8 1-4 7Z" /></svg\n      >Open Designer</b\n    ><small id="status"></small\n    ><button id="expand" title="Ampliar painel" aria-label="Ampliar painel">\n      <svg viewBox="0 0 24 24">\n        <path d="M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6" />\n      </svg></button\n    ><button id="fold" aria-label="Recolher ou expandir" title="Recolher">\n      −\n    </button>\n  </header>\n  <nav>\n    <button id="browse" title="Alt + N">\n      <svg aria-hidden="true" viewBox="0 0 24 24">\n        <path\n          d="M8 10V5a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6a8 8 0 0 1-14 5l-4-7a2 2 0 0 1 3-2l3 3Z"\n        /></svg\n      >Navegar</button\n    ><button id="pick" class="on" title="Alt + I">\n      <svg aria-hidden="true" viewBox="0 0 24 24">\n        <path d="M4 3l16 10-7 1-4 7Z" /></svg\n      >Inspecionar</button\n    ><button id="crop" title="Alt + R">\n      <svg aria-hidden="true" viewBox="0 0 24 24">\n        <path d="M3 7h14v14M7 3v14h14" /></svg\n      >Recorte\n    </button>\n  </nav>\n  <div id="body">\n    <div id="scroll">\n      <p id="info">Clique para selecionar · Sem seleção vale a página</p>\n      <div id="edit" hidden>\n        <div class="row">\n          <button id="parent" title="Selecionar elemento pai">\n            <svg aria-hidden="true" viewBox="0 0 24 24">\n              <path d="M6 8l6-5 6 5M12 3v12q0 4 4 4h4" /></svg\n            >Pai</button\n          ><select aria-label="Escopo" id="scope">\n            <option value="instance">Só este item</option>\n            <option value="shared">Todos iguais</option>\n          </select>\n          <button id="undo" aria-label="Desfazer" title="Desfazer">\n            <svg aria-hidden="true" viewBox="0 0 24 24">\n              <path d="M9 5 3 11l6 6M3 11h11q7 0 7 8" />\n            </svg></button\n          ><button id="redo" aria-label="Refazer" title="Refazer">\n            <svg aria-hidden="true" viewBox="0 0 24 24">\n              <path d="M15 5l6 6-6 6M21 11H10q-7 0-7 8" />\n            </svg></button\n          ><button id="compare">Ver antes</button>\n        </div>\n        <div id="fields"></div>\n      </div>\n      <details id="context">\n        <summary>Detalhes do elemento</summary>\n        <button id="save" title="Exportar JSON">\n          <svg aria-hidden="true" viewBox="0 0 24 24">\n            <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" /></svg\n          >Exportar JSON\n        </button>\n        <pre></pre>\n      </details>\n    </div>\n    <div id="composer">\n      <textarea\n        id="prompt"\n        rows="2"\n        maxlength="4000"\n        aria-label="Pedido"\n        placeholder="O que você quer mudar?"\n      ></textarea>\n      <footer>\n        <small>Ctrl + Enter para enviar</small\n        ><button id="send" title="Ctrl + Enter">\n          Enviar ao agente\n          <svg aria-hidden="true" viewBox="0 0 24 24">\n            <path d="M12 20V4m-7 7 7-7 7 7" />\n          </svg>\n        </button>\n      </footer>\n    </div>\n    <p id="notice" role="status"></p>\n    <div id="jobs" aria-live="polite"></div>\n  </div>\n</section>\n';

  // inspector/panel.js
  function attachPanel(ui, $, panel) {
    let drag;
    $("fold").onclick = () => {
      $("body").hidden = !$("body").hidden;
      $("fold").textContent = $("body").hidden ? "+" : "−";
      clamp();
    };
    const positionKey = "od:panel-position";
    let position;
    try {
      const saved = JSON.parse(localStorage.getItem(positionKey));
      if (Array.isArray(saved) && saved.length === 2 && saved.every(Number.isFinite))
        position = saved;
    } catch {
    }
    function clamp() {
      if (!position) {
        panel.style.removeProperty("inset");
        return;
      }
      const [x, y] = position;
      panel.style.inset = Math.max(4, Math.min(y, innerHeight - panel.offsetHeight - 4)) + "px auto auto " + Math.max(4, Math.min(x, innerWidth - panel.offsetWidth - 4)) + "px";
    }
    function remember() {
      try {
        localStorage.setItem(positionKey, JSON.stringify(position ?? null));
      } catch {
      }
    }
    function expand(wide) {
      panel.style.setProperty("--panel-width", wide ? "468px" : "396px");
      $("expand").setAttribute("aria-pressed", String(wide));
      $("expand").title = wide ? "Reduzir painel" : "Ampliar painel";
      $("expand").setAttribute("aria-label", $("expand").title);
      clamp();
    }
    expand(sessionStorage.getItem("od:roomy") === "true");
    $("expand").onclick = () => {
      const wide = $("expand").getAttribute("aria-pressed") !== "true";
      sessionStorage.setItem("od:roomy", String(wide));
      expand(wide);
    };
    new ResizeObserver(() => clamp()).observe(panel);
    window.addEventListener("resize", () => clamp());
    const header = ui.querySelector("header");
    header.ondblclick = (e) => {
      if (e.target.closest("button")) return;
      position = void 0;
      remember();
      clamp();
    };
    $("grip").onkeydown = (e) => {
      const step = e.shiftKey ? 40 : 10;
      const delta = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step]
      }[e.key];
      if (!delta) return;
      e.preventDefault();
      position = [panel.offsetLeft + delta[0], panel.offsetTop + delta[1]];
      clamp();
      remember();
    };
    header.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || e.target.closest("button")) return;
      header.setAttribute("data-moving", "");
      drag = [e.clientX - panel.offsetLeft, e.clientY - panel.offsetTop];
      header.setPointerCapture(e.pointerId);
    };
    header.onpointermove = (e) => {
      if (drag) {
        position = [e.clientX - drag[0], e.clientY - drag[1]];
        clamp();
      }
    };
    header.onlostpointercapture = () => {
      drag = null;
      header.removeAttribute("data-moving");
      if (position) position = [panel.offsetLeft, panel.offsetTop];
      remember();
    };
  }

  // inspector/geometry.js
  function visible(n) {
    if (!n.isConnected || getComputedStyle(n).visibility !== "visible") return;
    const b = n.getBoundingClientRect();
    let x = Math.max(0, b.left), y = Math.max(0, b.top), r = Math.min(innerWidth, b.right), d = Math.min(innerHeight, b.bottom);
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === "visible" && s.overflowY === "visible") continue;
      const a = p.getBoundingClientRect();
      if (s.overflowX !== "visible") {
        x = Math.max(x, a.left);
        r = Math.min(r, a.right);
      }
      if (s.overflowY !== "visible") {
        y = Math.max(y, a.top);
        d = Math.min(d, a.bottom);
      }
    }
    if (r > x && d > y) return { x, y, width: r - x, height: d - y };
  }
  function draw(el, b) {
    el.hidden = !b;
    if (b) {
      const css = "left:" + b.x + "px;top:" + b.y + "px;width:" + b.width + "px;height:" + b.height + "px";
      if (el.getAttribute("style") !== css) el.setAttribute("style", css);
    }
  }

  // inspector/icons.js
  var candidates = 'svg, img, i, [role="img"], [data-icon], [class*="icon" i], [class*="fa-"]';
  var shapes = "path, circle, ellipse, rect, line, polygon, polyline, use, text";
  function isIcon(el) {
    if (!el?.matches(candidates)) return false;
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && width <= 96 && height <= 96;
  }
  function hitTarget(x, y, host, precise = false) {
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit === host || hit === document.body || hit === document.documentElement)
      return null;
    const svg = hit.closest("svg");
    if (svg) return !precise && isIcon(svg) ? svg : hit;
    if (precise || isIcon(hit)) return hit;
    const box = hit.getBoundingClientRect();
    if (!hit.matches('button,a,label,[role="button"]') && (box.width > 400 || box.height > 150))
      return hit;
    for (const icon of hit.querySelectorAll(candidates)) {
      if (!isIcon(icon) || getComputedStyle(icon).opacity === "0") continue;
      const b = visible(icon);
      if (b && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height)
        return icon;
    }
    return hit;
  }
  function paintTargets(element, property) {
    if (element.localName !== "svg" || !["stroke", "fill", "stroke-width"].includes(property))
      return [element];
    const channel = property === "fill" ? "fill" : "stroke";
    const parts = [...element.querySelectorAll(shapes)].filter(
      (part) => !part.closest("defs,clipPath,mask,symbol") && getComputedStyle(part).getPropertyValue(channel) !== "none"
    );
    return parts.length ? parts : [element];
  }

  // inspector/picker.js
  function attachPicker({
    host,
    panel,
    $,
    selection,
    select,
    reconcile,
    cancelSync
  }) {
    let mode = "pick", start, hover;
    function paint() {
      const modal = [...document.querySelectorAll("dialog:modal")].at(-1);
      if (host.parentElement !== (modal || document.body))
        (modal || document.body).append(host);
      const nodes = mode === "browse" ? [] : [
        ...selection(),
        ...hover && !selection().includes(hover) ? [hover] : []
      ];
      const marks = $("marks");
      while (marks.children.length > nodes.length) marks.lastChild.remove();
      nodes.forEach((n, i) => {
        let mark = marks.children[i];
        if (!mark) {
          mark = document.createElement("div");
          mark.className = "mark";
          mark.append(document.createElement("i"));
          marks.append(mark);
        }
        const label = i < selection().length ? String(i + 1) : n.localName;
        if (mark.firstChild.textContent !== label)
          mark.firstChild.textContent = label;
        draw(mark, visible(n));
      });
      requestAnimationFrame(paint);
    }
    function setMode(value) {
      if (value === "browse") cancelSync();
      if (value === "pick" && mode === "browse") reconcile();
      panel.toggleAttribute("data-browse", value === "browse");
      if (mode === "crop" && value !== "crop")
        $("info").textContent = selection().length ? selection().length + " selecionados" : "Clique para selecionar · Sem seleção vale a página";
      mode = value;
      start = hover = null;
      $("cropBox").hidden = true;
      for (const k of ["pick", "browse", "crop"])
        $(k).classList.toggle("on", k === mode);
      if (mode === "crop")
        $("info").textContent = "Arraste uma região · Esc cancela";
    }
    for (const k of ["pick", "browse", "crop"]) $(k).onclick = () => setMode(k);
    function region(e) {
      return {
        x: Math.min(start.x, e.clientX),
        y: Math.min(start.y, e.clientY),
        width: Math.abs(start.x - e.clientX),
        height: Math.abs(start.y - e.clientY)
      };
    }
    for (const type of [
      "pointerdown",
      "pointermove",
      "pointerup",
      "click",
      "mousedown",
      "mouseup",
      "pointercancel"
    ]) {
      window.addEventListener(
        type,
        (e) => {
          if (mode === "browse" || !start && e.composedPath().includes(host)) {
            hover = null;
            return;
          }
          if (type === "pointercancel") {
            setMode("pick");
            return;
          }
          const target = hitTarget(e.clientX, e.clientY, host, e.altKey);
          if (type === "pointermove") {
            if (start) draw($("cropBox"), region(e));
            else hover = mode === "pick" ? target : null;
            return;
          }
          e.preventDefault();
          e.stopImmediatePropagation();
          if (type === "pointerdown" && mode === "crop")
            start = { x: e.clientX, y: e.clientY };
          if (type === "pointerup" && start) {
            const a = region(e);
            setMode("pick");
            select(
              [...document.querySelectorAll("body *")].filter((n) => {
                if (n === host) return false;
                if (n.ownerSVGElement && isIcon(n.ownerSVGElement)) return false;
                const b = visible(n);
                if (!b || b.x < a.x || b.y < a.y || b.x + b.width > a.x + a.width || b.y + b.height > a.y + a.height)
                  return false;
                return n.contains(
                  hitTarget(b.x + b.width / 2, b.y + b.height / 2, host)
                );
              })
            );
          } else if (type === "pointerup" && mode === "pick" && target) {
            select(
              e.shiftKey ? selection().includes(target) ? selection().filter((n) => n !== target) : [...selection(), target] : [target]
            );
            if ($("body").hidden) $("fold").click();
          }
        },
        true
      );
    }
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && mode !== "browse") {
          setMode("browse");
          select([]);
          return;
        }
        if (e.altKey && ["i", "r", "n"].includes(e.key))
          setMode({ i: "pick", r: "crop", n: "browse" }[e.key]);
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") $("send").click();
        if (mode !== "browse" && !e.composedPath().includes(host) && (e.ctrlKey || e.metaKey) && e.key === "z") {
          e.preventDefault();
          $(e.shiftKey ? "redo" : "undo").click();
        }
      },
      true
    );
    paint();
  }

  // inspector/fields.js
  function buildFields($, change) {
    const groups = {
      Cores: { "background-color": "Fundo", color: "Texto" },
      Vetor: {
        fill: "Preenchimento",
        stroke: "Traço",
        "stroke-width": "Espessura"
      },
      Tipografia: {
        "font-family": "Família",
        "font-size": "Tamanho",
        "font-weight": "Peso",
        "line-height": "Altura",
        "letter-spacing": "Espaçamento",
        "text-align": "Texto"
      },
      Espaçamento: { padding: "Padding", margin: "Margem", gap: "Intervalo" },
      Aparência: {
        border: "Borda",
        "border-radius": "Raio",
        "box-shadow": "Sombra",
        opacity: "Opacidade"
      },
      Layout: {
        width: "Largura",
        height: "Altura",
        display: "Display",
        "align-items": "Itens",
        "justify-content": "Distribuição",
        "flex-direction": "Direção"
      }
    };
    const inputs = {};
    for (const [name, fields] of Object.entries(groups)) {
      const details = document.createElement("details");
      details.innerHTML = "<summary>" + name + "</summary>";
      details.open = name === "Cores";
      if (name === "Vetor") {
        details.id = "vector";
        details.open = true;
        details.hidden = true;
      }
      for (const [prop, title] of Object.entries(fields)) {
        const label = document.createElement("label"), input = document.createElement("input");
        label.textContent = title;
        input.type = name === "Cores" || ["stroke", "fill"].includes(prop) ? "color" : "text";
        input.id = prop;
        input.autocomplete = "off";
        input.oninput = () => {
          const v = input.value.trim();
          if (v && (!CSS.supports(prop, v) || /url\s*\(|\\/i.test(v))) return;
          change(prop, v);
        };
        inputs[prop] = input;
        label.append(input);
        details.append(label);
      }
      $("fields").append(details);
    }
    return inputs;
  }

  // inspector/connection.js
  function connect($, token) {
    let last = "", busy = false, rev;
    async function rpc(message) {
      const res = await fetch("/__open_designer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token
        },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(4e3)
      });
      if (!res.ok) throw Error("Pedido recusado (" + res.status + ")");
      const next = res.headers.get("x-od-rev");
      if (next !== null && rev !== void 0 && next !== rev) location.reload();
      rev = next;
      const jobs = await res.json();
      $("status").textContent = "";
      $("status").setAttribute("data-online", "");
      const snapshot = JSON.stringify(jobs);
      if (snapshot === last) return;
      last = snapshot;
      $("jobs").replaceChildren();
      for (const j of jobs.reverse()) {
        const p = document.createElement("p");
        const waiting = j.status === "queued" || j.status === "active" && !j.feedback;
        const label = waiting ? "Na fila · aguardando o agente" : {
          active: "Em andamento",
          done: "Concluído",
          failed: "Falhou",
          cancelled: "Cancelado"
        }[j.status];
        p.dataset.state = j.status;
        const heading = document.createElement("strong"), description = document.createElement("span");
        heading.textContent = label;
        description.textContent = waiting ? j.prompt.slice(0, 70) + " · Se a conversa parou, peça para verificar a fila." : j.feedback || j.prompt.slice(0, 70);
        p.append(heading, description);
        if (["queued", "active"].includes(j.status)) {
          const button = document.createElement("button");
          button.textContent = "Cancelar";
          button.onclick = () => rpc({ action: "cancel", id: j.id }).catch(error);
          p.append(button);
        }
        $("jobs").append(p);
      }
    }
    function error(e) {
      $("notice").textContent = e.message;
    }
    async function poll() {
      if (busy) return;
      busy = true;
      try {
        await rpc({ action: "poll" });
      } catch {
        $("status").removeAttribute("data-online");
        $("status").textContent = "Reconectando…";
      } finally {
        busy = false;
      }
    }
    return { rpc, error, poll };
  }

  // inspector/main.js
  if (!document.querySelector("open-designer")) mount();
  function mount() {
    const host = document.createElement("open-designer");
    document.body.append(host);
    const ui = host.attachShadow({ mode: "open" });
    ui.innerHTML = "<style>" + panel_default + "</style>" + panel_default2;
    const $ = (id) => ui.getElementById(id), panel = ui.querySelector("section");
    const inputs = buildFields($, (prop, v) => {
      const next = { ...changes };
      if (v) next[prop] = v;
      else delete next[prop];
      undo.push(changes);
      redo = [];
      changes = next;
      before = false;
      preview();
    });
    const describe = (el) => describeElement(el, inputs);
    let items = [], original = [], changes = {}, undo = [], redo = [], before = false, restore = [];
    function reconcile() {
      if (!items.length) return false;
      const next = items.map((n, i) => {
        const target = original[i];
        if (target.record) return resolveRecord(target);
        return n.isConnected && instance(n) === target.path && source(n) === target.source ? n : null;
      });
      if (next.includes(null)) {
        select([]);
        $("info").textContent = "A lista mudou. Selecione o item novamente.";
        return false;
      }
      if (next.some((n, i) => n !== items[i] || instance(n) !== original[i].path)) {
        reset();
        items = next;
        original = items.map(describe);
        preview(true);
        saveDraft();
      }
      return true;
    }
    function payload() {
      const seen = /* @__PURE__ */ new Set();
      const context = original.map((item, i) => {
        const current = items[i];
        const geometry = describe(current);
        const key = JSON.stringify([item.source, item.styles, item.variables]);
        const repeat = seen.has(key);
        seen.add(key);
        return {
          ...item,
          path: geometry.path,
          box: geometry.box,
          scroll: geometry.scroll,
          styles: repeat ? {} : item.styles,
          variables: repeat ? {} : item.variables
        };
      });
      return {
        viewport: [innerWidth, innerHeight],
        scroll: [scrollX, scrollY],
        items: context,
        scope: $("scope").value,
        changes
      };
    }
    function reset() {
      for (const [el, key, v, p] of restore) el.style.setProperty(key, v, p);
      restore = [];
    }
    function preview(refresh = false) {
      reset();
      const key = (n) => source(n) && n.localName + " " + source(n);
      const sources = new Set(items.map(key).filter(Boolean));
      const targets = new Set(items);
      if ($("scope").value === "shared") {
        for (const tag of new Set(items.map((n) => n.localName)))
          for (const n of document.getElementsByTagName(tag))
            if (sources.has(key(n))) targets.add(n);
      }
      if (!before)
        for (const target of targets)
          for (const [k, v] of Object.entries(changes)) {
            for (const n of paintTargets(target, k)) {
              restore.push([
                n,
                k,
                n.style.getPropertyValue(k),
                n.style.getPropertyPriority(k)
              ]);
              n.style.setProperty(k, v, "important");
            }
          }
      $("compare").textContent = before ? "Ver depois" : "Ver antes";
      $("undo").disabled = !undo.length;
      $("redo").disabled = !redo.length;
      if (refresh && items.length)
        for (const [k, input] of Object.entries(inputs)) {
          const val = getComputedStyle(items[0]).getPropertyValue(k);
          if (input.type === "color")
            input.value = "#" + (val.match(/\d+/g) || ["0", "0", "0"]).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
          else {
            input.value = changes[k] || "";
            input.placeholder = val;
          }
        }
      ui.querySelector("pre").textContent = JSON.stringify(payload(), null, 2);
      sync();
    }
    function select(list) {
      reset();
      items = [...new Set(list)].slice(0, 40);
      original = items.map(describe);
      changes = {};
      undo = [];
      redo = [];
      before = false;
      $("edit").hidden = !items.length;
      $("vector").hidden = !items.length || !items.every((n) => n instanceof SVGElement);
      $("send").disabled = !token || sending;
      saveDraft();
      $("info").textContent = "Clique para selecionar · Sem seleção vale a página";
      if (items.length) {
        const title = document.createElement("strong");
        const detail = document.createElement("small");
        const tag = items[0].localName;
        title.textContent = items.length > 1 ? items.length + " elementos" : isIcon(items[0]) ? "Ícone" : {
          article: "Cartão",
          aside: "Menu lateral",
          button: "Botão",
          svg: "Gráfico",
          path: "Forma",
          strong: "Texto",
          td: "Célula",
          h1: "Título",
          h2: "Título",
          section: "Seção",
          div: "Bloco"
        }[tag] || tag;
        detail.textContent = list.length > 40 ? "Limite de 40 itens" : source(items[0]) || "";
        $("info").replaceChildren(title, detail);
      }
      preview(true);
    }
    $("scope").onchange = () => preview();
    $("parent").onclick = () => select(
      items.map((n) => n.parentElement).filter((n) => n && n !== document.body)
    );
    $("compare").onclick = () => {
      before = !before;
      preview();
    };
    function historyStep(from, to) {
      if (from.length) {
        to.push(changes);
        changes = from.pop();
        before = false;
        preview(true);
      }
    }
    $("undo").onclick = () => historyStep(undo, redo);
    $("redo").onclick = () => historyStep(redo, undo);
    attachPanel(ui, $, panel);
    attachPicker({
      host,
      panel,
      $,
      selection: () => items,
      select,
      reconcile,
      cancelSync: () => clearTimeout(timer)
    });
    attachExport($, payload);
    let sending = false;
    const { token, saveDraft, restoreDraft } = attachDraft(
      $,
      () => original,
      select
    );
    const { rpc, error, poll } = connect($, token);
    let timer;
    function sync() {
      if (token) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (items.some((n) => !n.isConnected)) return;
          rpc({ action: "select", selection: payload() }).catch(error);
        }, 180);
      }
    }
    let retry;
    $("send").disabled = true;
    $("send").onclick = async () => {
      if (sending || !token || items.length && !reconcile()) return;
      const prompt = $("prompt").value.trim();
      if (!prompt) {
        $("notice").textContent = "Escreva um pedido.";
        return;
      }
      const data = { action: "submit", selection: payload(), prompt };
      if (!retry || retry.body !== JSON.stringify(data))
        retry = { body: JSON.stringify(data), id: crypto.randomUUID() };
      sending = $("send").disabled = true;
      $("notice").textContent = "Enviando…";
      try {
        await rpc({ ...data, id: retry.id });
        retry = null;
        if ($("prompt").value.trim() === prompt) $("prompt").value = "";
        saveDraft();
        $("notice").textContent = "";
      } catch (e) {
        error(e);
      } finally {
        sending = false;
        $("send").disabled = false;
      }
    };
    if (token) {
      $("send").disabled = false;
      if (document.readyState === "complete") restoreDraft();
      else window.addEventListener("load", () => restoreDraft(), { once: true });
      poll();
      setInterval(poll, 1500);
    } else
      $("notice").textContent = "Prévia local · Abra pelo agente para enviar.";
  }
})();
