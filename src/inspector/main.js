import { attachExport, attachDraft } from "./session.js";
import styles from "./panel.css";
import markup from "./panel.html";
import {
  source,
  resolveRecord,
  instance,
  describeGeometry,
  describeElement,
} from "./identity.js";
import { attachPanel } from "./panel.js";
import { attachPicker } from "./picker.js";
import { buildFields, toHex } from "./fields.js";
import { connect } from "./connection.js";
import { isIcon, paintTargets } from "./icons.js";
import { t, localize } from "./i18n.js";
import { watchProblems } from "./problems.js";
import { attachVoice } from "./voice.js";
import { attachGaze } from "./gaze.js";
import { visible, draw } from "./geometry.js";
if (!document.querySelector("midas-panel")) {
  if (document.body) mount();
  else
    window.addEventListener(
      "DOMContentLoaded",
      () => {
        if (!document.querySelector("midas-panel") && document.body) mount();
      },
      { once: true },
    );
}
function mount() {
  const host = document.createElement("midas-panel");
  document.body.append(host);
  const ui = host.attachShadow({ mode: "open" });
  let hasAdopted = false;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(styles);
    ui.adoptedStyleSheets = [sheet];
    hasAdopted = true;
  } catch {}
  ui.innerHTML =
    (hasAdopted ? "" : "<style>" + styles + "</style>") + localize(markup);
  const $ = (id) => ui.getElementById(id),
    panel = ui.querySelector("section"),
    pre = ui.querySelector("pre");
  // The app must not take keys typed or clicks made in the panel for its own.
  for (const type of [
    "keydown",
    "keyup",
    "keypress",
    "beforeinput",
    "input",
    "change",
    "paste",
    "copy",
    "cut",
    "pointerdown",
    "pointerup",
    "pointermove",
    "mousedown",
    "mouseup",
    "mousemove",
    "click",
    "dblclick",
    "contextmenu",
    "touchstart",
    "touchend",
    "focusin",
    "focusout",
  ])
    host.addEventListener(type, (e) => e.stopPropagation());
  let items = [],
    original = [],
    selectedRegion = null,
    changes = {},
    undo = [],
    redo = [],
    before = false,
    restore = [],
    typing = false,
    pause,
    nextChipFocus = -1,
    wasLimited = false;
  // One undo step per burst of typing or swatch drag: it ends on a 500 ms pause, blur or Enter.
  function commit() {
    typing = false;
    clearTimeout(pause);
  }
  function setChange(prop, v) {
    if (v.length > 240) v = v.slice(0, 240);
    if ((changes[prop] || "") === v) return;
    const next = { ...changes };
    if (v) next[prop] = v;
    else delete next[prop];
    if (!typing) undo.push(changes);
    redo = [];
    typing = true;
    clearTimeout(pause);
    pause = setTimeout(commit, 500);
    changes = next;
    before = false;
    preview();
  }
  const inputs = buildFields($, setChange);
  $("fields").addEventListener("change", commit);
  const describe = (el) => describeElement(el, inputs);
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
      $("info").textContent = t("listChanged");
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
      const key = JSON.stringify([item.source, item.styles, item.variables]);
      // Full context for the first items only: big selections stay cheap for the model to read.
      const brief = seen.has(key) || i >= 3;
      seen.add(key);
      const geometry = describeGeometry(items[i], brief);
      return {
        ...item,
        path: geometry.path,
        box: geometry.box,
        scroll: geometry.scroll,
        styles: brief ? {} : item.styles,
        variables: brief ? {} : item.variables,
        parents: brief ? [] : item.parents,
        related: brief ? [] : item.related,
      };
    });
    return {
      viewport: [innerWidth, innerHeight],
      scroll: [scrollX, scrollY],
      items: context,
      scope: $("scope").value,
      changes,
      ...(selectedRegion && { region: selectedRegion }),
    };
  }
  const inline = (el, prop) => [
    el.style.getPropertyValue(prop),
    el.style.getPropertyPriority(prop),
  ];
  function paint(layer) {
    for (const e of layer) {
      e.old = inline(e.el, e.prop);
      e.el.style.setProperty(e.prop, e.value, "important");
      e.now = inline(e.el, e.prop);
    }
  }
  // Inline CSS the app changed meanwhile (e.g. the agent's edit over HMR) is kept.
  function unpaint(layer) {
    for (const { el, prop, old, now } of [...layer].reverse())
      if (inline(el, prop).join() === now.join())
        el.style.setProperty(prop, ...old);
  }
  function reset() {
    unpaint(restore);
    restore = [];
  }
  let cachedSharedItems = null,
    cachedSharedScope = null,
    cachedSharedTargets = null,
    cachedSharedHasSources = false,
    lastRenderedChanges = null;
  function preview(refresh = false) {
    reset();
    let base;
    if (refresh && items.length) {
      const s = getComputedStyle(items[0]);
      base = {};
      for (const k of Object.keys(inputs))
        base[k] = s.getPropertyValue(k).trim();
    }
    const scope = $("scope").value;
    let targets, hasSources;
    if (scope === "shared") {
      if (
        cachedSharedItems === items &&
        cachedSharedScope === scope &&
        cachedSharedTargets
      ) {
        targets = cachedSharedTargets;
        hasSources = cachedSharedHasSources;
      } else {
        const key = (n) => source(n) && n.localName + " " + source(n);
        const sources = new Set(items.map(key).filter(Boolean));
        targets = new Set(items);
        if (sources.size)
          for (const tag of new Set(items.map((n) => n.localName)))
            for (const n of document.getElementsByTagName(tag))
              if (sources.has(key(n))) targets.add(n);
        hasSources = sources.size > 0;
        cachedSharedItems = items;
        cachedSharedScope = scope;
        cachedSharedTargets = targets;
        cachedSharedHasSources = hasSources;
      }
    } else {
      targets = items;
      hasSources = false;
    }
    const noSourceNotice = t("noSourceShared");
    if (scope === "shared" && items.length && !hasSources) {
      $("notice").setAttribute("data-warn", "");
      $("notice").textContent = noSourceNotice;
    } else if ($("notice").textContent === noSourceNotice) {
      $("notice").removeAttribute("data-warn");
      $("notice").textContent = "";
    }
    const hasChanges = Object.keys(changes).length > 0;
    if (!hasChanges) before = false;
    if (!before && hasChanges) {
      const entries = Object.entries(changes);
      for (const target of targets)
        for (const [k, v] of entries)
          for (const el of paintTargets(target, k))
            restore.push({ el, prop: k, value: v });
      paint(restore);
    }
    $("compare").disabled = !hasChanges;
    $("compare").title = t(before ? "after" : "before");
    $("compare").setAttribute("aria-label", $("compare").title);
    $("compare").setAttribute("aria-pressed", String(before));
    $("undo").disabled = !undo.length;
    $("redo").disabled = !redo.length;
    if (items.length) {
      const computed =
        refresh && !restore.length ? null : getComputedStyle(items[0]);
      for (const [k, input] of Object.entries(inputs)) {
        if (!refresh && !input.swatch) continue;
        const val = computed ? computed.getPropertyValue(k).trim() : base[k];
        if (refresh) {
          input.value = changes[k] || "";
          input.placeholder = base[k];
          input.removeAttribute("aria-invalid");
          input.why.textContent = "";
        }
        // Swatches follow the live preview, including named and var() colors.
        if (input.swatch) {
          const hex = toHex(val);
          input.swatch.value = hex || "#ffffff";
          input.swatch.toggleAttribute("data-transparent", !hex);
        }
      }
    }
    if (changes !== lastRenderedChanges) {
      lastRenderedChanges = changes;
      const focusIdx = nextChipFocus;
      nextChipFocus = -1;
      renderChanges(focusIdx);
    }
    saveDraft();
    pre.textContent = JSON.stringify(payload(), null, 2);
    sync();
  }
  // Pending CSS shows above the prompt, so a request never carries hidden edits.
  function renderChanges(focusIndex = -1) {
    const chips = Object.entries(changes).map(([k, v], idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.title = t("removeChange", k);
      chip.setAttribute("aria-label", chip.title);
      chip.textContent = k + ": " + v;
      chip.onclick = () => {
        const wasFocused = ui.activeElement === chip;
        if (inputs[k]) inputs[k].value = "";
        commit();
        nextChipFocus = wasFocused ? idx : -1;
        setChange(k, "");
        commit();
      };
      return chip;
    });
    $("changes").replaceChildren(...chips);
    if (focusIndex >= 0) {
      const next = chips[Math.min(focusIndex, chips.length - 1)] || $("prompt");
      next?.focus();
    }
  }
  function renderInfo() {
    if (!items.length && !selectedRegion) {
      $("info").textContent = t("idle");
      return;
    }
    const title = document.createElement("strong");
    const detail = document.createElement("small");
    const clearBtn = document.createElement("button");
    if (selectedRegion) {
      title.textContent = t(
        "regionLabel",
        selectedRegion.box[2],
        selectedRegion.box[3],
      );
      detail.textContent = items.length
        ? source(items[0]) || original[0]?.tag || ""
        : "";
    } else {
      const { component, tag } = original[0];
      title.textContent =
        items.length > 1
          ? t("elements", items.length)
          : isIcon(items[0])
            ? t("icon")
            : component
              ? component + " · " + tag
              : tag;
      detail.textContent = wasLimited ? t("limit") : source(items[0]) || "";
    }
    detail.title = detail.textContent;
    clearBtn.id = "deselect";
    clearBtn.type = "button";
    clearBtn.title = t("deselect");
    clearBtn.setAttribute("aria-label", t("deselect"));
    clearBtn.innerHTML =
      '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg>';
    clearBtn.onclick = () => {
      select([]);
      $("prompt").focus();
    };
    $("info").replaceChildren(title, detail, clearBtn);
  }
  function select(list, region = null) {
    reset();
    selectedRegion = region;
    wasLimited = list.length > 40;
    items = [...new Set(list)].slice(0, 40);
    if (items.length || selectedRegion) blockedByMissing = false;
    original = items.map(describe);
    changes = {};
    undo = [];
    redo = [];
    before = false;
    commit();
    $("edit").hidden = !items.length;
    $("parent").disabled = !items.some(
      (n) => n.parentElement && n.parentElement !== document.body,
    );
    $("vector").hidden =
      !items.length || !items.every((n) => n instanceof SVGElement);
    $("send").disabled = !token || sending || closed;
    $("prompt").placeholder = t(
      items.length || selectedRegion ? "placeholder" : "placeholderPage",
    );
    renderInfo();
    preview(true);
    picker?.schedule();
  }
  $("scope").onchange = () => preview();
  $("parent").onclick = () =>
    select(
      items.map((n) => n.parentElement).filter((n) => n && n !== document.body),
    );
  $("tweaksToggle").onclick = () => {
    const open = $("tweaks").hidden;
    $("tweaks").hidden = !open;
    $("tweaksToggle").setAttribute("aria-expanded", String(open));
  };
  $("compare").onclick = () => {
    before = !before;
    preview();
  };
  function historyStep(from, to) {
    commit();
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
  let blockedByMissing = false,
    closed = false;
  const picker = attachPicker({
    host,
    panel,
    $,
    selection: () => items,
    region: () => selectedRegion,
    select,
    renderInfo,
    reconcile,
    cancelSync: () => clearTimeout(timer),
    isClosed: () => closed,
  });
  attachExport($, payload);
  let sending = false;
  const { token, saveDraft, restoreDraft, autoVision } = attachDraft(
    $,
    () => original,
    () => changes,
    (nodes, css) => {
      select(nodes);
      changes = Object.fromEntries(
        Object.entries(css || {}).filter(
          ([k, v]) => inputs[k] && typeof v === "string" && CSS.supports(k, v),
        ),
      );
      preview(true);
    },
  );
  $("prompt").addEventListener("input", () => {
    blockedByMissing = false;
  });
  // Previews of sent requests, oldest first, held under the composer's own preview.
  const pendingPreviews = new Map();
  function releasePending(ids) {
    unpaint(restore);
    for (const layer of [...pendingPreviews.values()].reverse()) unpaint(layer);
    for (const id of ids) pendingPreviews.delete(id);
    for (const layer of pendingPreviews.values()) paint(layer);
    paint(restore);
  }
  function flashNodes(nodes) {
    const layer = $("flashes");
    if (!layer || !nodes.length) return;
    const boxes = [];
    for (const n of nodes.slice(0, 6)) {
      const box = visible(n);
      if (!box) continue;
      const el = document.createElement("div");
      el.className = "flash";
      draw(el, box);
      boxes.push(el);
    }
    if (!boxes.length) return;
    layer.replaceChildren(...boxes);
    setTimeout(() => {
      for (const el of boxes) if (el.parentNode === layer) el.remove();
    }, 950);
  }
  function onJobs(jobs) {
    try {
      const raw = sessionStorage.getItem("midas:lastTarget");
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved?.id && Date.now() - saved.at < 15000) {
          const hit = jobs.find(
            (j) => j.id === saved.id && j.status === "done",
          );
          if (hit) {
            sessionStorage.removeItem("midas:lastTarget");
            const connected = items.filter((n) => n.isConnected);
            let targets = [];
            if (saved.sources?.length) {
              const wanted = new Set(saved.sources);
              targets = connected.filter((n) => wanted.has(source(n)));
              if (!targets.length) {
                for (const n of document.querySelectorAll("body *")) {
                  if (n === host) continue;
                  const s = source(n);
                  if (s && wanted.has(s)) {
                    targets.push(n);
                    if (targets.length >= 6) break;
                  }
                }
              }
            } else {
              targets = connected;
            }
            if (targets.length) flashNodes(targets);
          }
        } else {
          sessionStorage.removeItem("midas:lastTarget");
        }
      }
    } catch {}
    // A job missing from the list is not finished: a poll older than the submit can answer late.
    const done = jobs
      .filter(
        (j) =>
          pendingPreviews.has(j.id) && !["queued", "active"].includes(j.status),
      )
      .map((j) => j.id);
    if (!done.length) return;
    releasePending(done);
    reset();
    // The selection was described with the held CSS on: read its real styles again.
    original = original.map((item, i) => {
      if (!items[i].isConnected) return item;
      const { styles, variables } = describe(items[i]);
      return { ...item, styles, variables };
    });
    // A refresh rewrites the fields, so skip it while the user types in one.
    preview(!$("fields").contains(ui.activeElement));
  }
  let voice, gaze;
  const { rpc, error, start } = connect(
    $,
    token,
    () => {
      closed = $("send").disabled = true;
      voice?.stop();
      gaze?.stop();
      releasePending([...pendingPreviews.keys()]);
      $("browse").click();
      for (const id of ["browse", "pick", "crop", "mic", "gaze"])
        $(id).disabled = true;
    },
    onJobs,
  );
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
    if (sending || closed || !token) return;
    if ((items.length && !reconcile()) || blockedByMissing) {
      blockedByMissing = true;
      $("notice").setAttribute("data-warn", "");
      $("notice").textContent = t("listChanged");
      return;
    }
    // CSS tweaks alone are a valid request.
    const prompt =
      $("prompt").value.trim() ||
      (Object.keys(changes).length ? t("applyChanges") : "");
    if (!prompt) {
      $("notice").removeAttribute("data-warn");
      $("notice").textContent = t("empty");
      $("prompt").focus();
      return;
    }
    const data = { action: "submit", selection: payload(), prompt };
    if (!retry || retry.body !== JSON.stringify(data))
      retry = { body: JSON.stringify(data), id: crypto.randomUUID() };
    sending = $("send").disabled = true;
    $("notice").removeAttribute("data-warn");
    $("notice").textContent = t("sending");
    try {
      const jobId = retry.id,
        sent = changes,
        sentSources = original
          .slice(0, 6)
          .map((o) => o.source)
          .filter(Boolean);
      await rpc({ ...data, id: jobId });
      retry = null;
      try {
        sessionStorage.setItem(
          "midas:lastTarget",
          JSON.stringify({ id: jobId, sources: sentSources, at: Date.now() }),
        );
      } catch {}
      if ($("prompt").value.trim() === prompt) $("prompt").value = "";
      // Clear composer chips immediately, but hold previewed CSS inline until the job finishes.
      // CSS or a selection changed while sending is not part of this request and stays.
      if (changes === sent && Object.keys(sent).length) {
        if (restore.length && !closed) {
          pendingPreviews.set(jobId, restore);
          restore = [];
        }
        select(items);
      }
      saveDraft(false, true);
      $("notice").textContent = "";
    } catch (e) {
      error(e);
    } finally {
      sending = false;
      $("send").disabled = closed;
    }
  };
  gaze = attachGaze({
    $,
    ui,
    host,
    panel,
    token,
    select,
    isClosed: () => closed,
  });
  voice = attachVoice({
    $,
    ui,
    panel,
    token,
    onBeforeStart: () => {
      if (gaze?.isActive()) gaze.freezeAndSelect();
    },
    onSubmit: () => {
      if ($("prompt").value.trim()) $("send").click();
    },
    isClosed: () => closed,
  });
  if (token) {
    watchProblems();
    $("send").disabled = false;
    if (document.readyState === "complete") restoreDraft();
    else window.addEventListener("load", () => restoreDraft(), { once: true });
    if (autoVision) gaze?.start();
    start();
  } else {
    // Without a session this tab cannot send, so leave the app clickable.
    $("mic").disabled = true;
    $("gaze").disabled = true;
    $("notice").textContent = t("offline");
    $("browse").click();
  }
  // A new session link pasted into this tab replaces the old token.
  window.addEventListener("hashchange", () => {
    if (/^#midas=[a-f0-9]{64}$/.test(location.hash)) location.reload();
  });
}
