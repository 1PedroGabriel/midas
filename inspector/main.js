import { attachExport, attachDraft } from "./draft.js";
import styles from "./panel.css";
import markup from "./panel.html";
import {
  source,
  resolveRecord,
  instance,
  describeElement,
} from "./identity.js";
import { attachPanel } from "./panel.js";
import { attachPicker } from "./picker.js";
import { buildFields } from "./fields.js";
import { connect } from "./connection.js";
import { isIcon, paintTargets } from "./icons.js";
if (!document.querySelector("open-designer")) mount();
function mount() {
  const host = document.createElement("open-designer");
  document.body.append(host);
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = "<style>" + styles + "</style>" + markup;
  const $ = (id) => ui.getElementById(id),
    panel = ui.querySelector("section");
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
  let items = [],
    original = [],
    changes = {},
    undo = [],
    redo = [],
    before = false,
    restore = [];
  function reconcile() {
    if (!items.length) return false;
    const next = items.map((n, i) => {
      const target = original[i];
      if (target.record) return resolveRecord(target);
      return n.isConnected &&
        instance(n) === target.path &&
        source(n) === target.source
        ? n
        : null;
    });
    if (next.includes(null)) {
      select([]);
      $("info").textContent = "A lista mudou. Selecione o item novamente.";
      return false;
    }
    if (
      next.some((n, i) => n !== items[i] || instance(n) !== original[i].path)
    ) {
      reset();
      items = next;
      original = items.map(describe);
      preview(true);
      saveDraft();
    }
    return true;
  }
  function payload() {
    const seen = new Set();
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
        variables: repeat ? {} : item.variables,
      };
    });
    return {
      viewport: [innerWidth, innerHeight],
      scroll: [scrollX, scrollY],
      items: context,
      scope: $("scope").value,
      changes,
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
    if ($("scope").value === "shared")
      for (const tag of new Set(items.map((n) => n.localName)))
        for (const n of document.getElementsByTagName(tag))
          if (sources.has(key(n))) targets.add(n);
    if (!before)
      for (const target of targets)
        for (const [k, v] of Object.entries(changes)) {
          for (const n of paintTargets(target, k)) {
            restore.push([
              n,
              k,
              n.style.getPropertyValue(k),
              n.style.getPropertyPriority(k),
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
          input.value =
            "#" +
            (val.match(/\d+/g) || ["0", "0", "0"])
              .slice(0, 3)
              .map((n) => Number(n).toString(16).padStart(2, "0"))
              .join("");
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
    $("vector").hidden =
      !items.length || !items.every((n) => n instanceof SVGElement);
    $("send").disabled = !token || sending;
    saveDraft();
    $("info").textContent =
      "Clique para selecionar · Sem seleção vale a página";
    if (items.length) {
      const title = document.createElement("strong");
      const detail = document.createElement("small");
      const tag = items[0].localName;
      title.textContent =
        items.length > 1
          ? items.length + " elementos"
          : isIcon(items[0])
            ? "Ícone"
            : {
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
                div: "Bloco",
              }[tag] || tag;
      detail.textContent =
        list.length > 40 ? "Limite de 40 itens" : source(items[0]) || "";
      $("info").replaceChildren(title, detail);
    }
    preview(true);
  }
  $("scope").onchange = () => preview();
  $("parent").onclick = () =>
    select(
      items.map((n) => n.parentElement).filter((n) => n && n !== document.body),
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
    cancelSync: () => clearTimeout(timer),
  });
  attachExport($, payload);
  let sending = false;
  const { token, saveDraft, restoreDraft } = attachDraft(
    $,
    () => original,
    select,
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
    if (sending || !token || (items.length && !reconcile())) return;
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
