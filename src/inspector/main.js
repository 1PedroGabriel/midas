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
import { buildFields, propNames, propSet, toHex } from "./fields.js";
import { connect } from "./connection.js";
import { isIcon, paintTargets } from "./icons.js";
import { t, localize } from "./i18n.js";
import { watchProblems } from "./problems.js";
import { attachVoice } from "./voice.js";
import { flashFinished, rememberTarget } from "./flash.js";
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
    host.addEventListener(
      type,
      (e) => e.stopPropagation(),
      type === "touchstart" || type === "touchend"
        ? { passive: true }
        : undefined,
    );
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
  let inputs = null;
  function ensureFields() {
    if (!inputs) {
      inputs = buildFields($, setChange);
      $("fields").addEventListener("change", commit);
    }
    $("vector").hidden =
      !items.length || !items.every((n) => n instanceof SVGElement);
    return inputs;
  }
  const describe = (el, i = 0) => describeElement(el, propNames, i >= 3);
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
      // Ignore width/height when deduplicating sibling components so cards with different text dedupe cleanly.
      let brief = i >= 3;
      if (!brief) {
        const { width: _w, height: _h, ...stableStyles } = item.styles || {};
        const key = JSON.stringify([item.source, stableStyles, item.variables]);
        brief = seen.has(key);
        seen.add(key);
      }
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
    paintCache = new WeakMap(),
    lastRenderedChanges = null;
  function getPaintTargets(el, prop) {
    if (el.localName !== "svg") return [el];
    let map = paintCache.get(el);
    if (!map) paintCache.set(el, (map = new Map()));
    let hit = map.get(prop);
    if (!hit) map.set(prop, (hit = paintTargets(el, prop)));
    return hit;
  }
  function preview(refresh = false) {
    reset();
    const tweaksVisible = !$("tweaks").hidden;
    const activeInputs = tweaksVisible ? ensureFields() : inputs;
    let base;
    if (refresh && tweaksVisible && items.length) {
      const s = getComputedStyle(items[0]);
      base = {};
      for (const k of propNames) base[k] = s.getPropertyValue(k).trim();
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
        const key = (n) => {
          const s = source(n);
          return s && n.localName + " " + s;
        };
        const classKey = (n) => {
          const list = [...n.classList].sort().join(" ");
          return list ? n.localName + "." + list : "";
        };
        const sources = new Set(items.map(key).filter(Boolean));
        const classes = new Set(items.map(classKey).filter(Boolean));
        targets = new Set(items);
        const tags = new Set(items.map((n) => n.localName));
        if (sources.size)
          for (const tag of tags)
            for (const n of document.getElementsByTagName(tag))
              if (sources.has(key(n))) targets.add(n);
        // When source coordinates are unique per item (e.g. static HTML or separate lines),
        // fall back to matching elements that share the same tag and class list.
        if (targets.size === items.length && classes.size)
          for (const tag of tags)
            for (const n of document.getElementsByTagName(tag))
              if (classes.has(classKey(n))) targets.add(n);
        hasSources = sources.size > 0 || classes.size > 0;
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
          for (const el of getPaintTargets(target, k))
            restore.push({ el, prop: k, value: v });
      paint(restore);
    }
    $("compare").disabled = !hasChanges;
    $("compare").title = t(before ? "after" : "before");
    $("compare").setAttribute("aria-label", $("compare").title);
    $("compare").setAttribute("aria-pressed", String(before));
    $("undo").disabled = !undo.length;
    $("redo").disabled = !redo.length;
    if (tweaksVisible && items.length && activeInputs) {
      const computed =
        refresh && !restore.length ? null : getComputedStyle(items[0]);
      for (const [k, input] of Object.entries(activeInputs)) {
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
    const entries = Object.entries(changes);
    const box = $("changes");
    const existing = box.children;
    if (
      focusIndex < 0 &&
      existing.length === entries.length &&
      entries.every(([k], i) => existing[i].dataset.prop === k)
    ) {
      entries.forEach(([k, v], i) => {
        const label = k + ": " + v;
        if (existing[i].textContent !== label) existing[i].textContent = label;
      });
      return;
    }
    const chips = entries.map(([k, v], idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.dataset.prop = k;
      chip.title = t("removeChange", k);
      chip.setAttribute("aria-label", chip.title);
      chip.textContent = k + ": " + v;
      chip.onclick = () => {
        const wasFocused = ui.activeElement === chip;
        if (inputs?.[k]) inputs[k].value = "";
        commit();
        nextChipFocus = wasFocused ? idx : -1;
        setChange(k, "");
        commit();
      };
      return chip;
    });
    box.replaceChildren(...chips);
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
    paintCache = new WeakMap();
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
    if (inputs)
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
  function openTweaks() {
    $("tweaks").hidden = false;
    $("tweaksToggle").setAttribute("aria-expanded", "true");
    ensureFields();
    if (items.length) preview(true);
  }
  $("tweaksToggle").onclick = () => {
    const open = $("tweaks").hidden;
    if (open) {
      openTweaks();
    } else {
      $("tweaks").hidden = true;
      $("tweaksToggle").setAttribute("aria-expanded", "false");
    }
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
    openTweaks,
    cancelSync: () => clearTimeout(timer),
    isClosed: () => closed,
  });
  attachExport($, payload);
  let sending = false;
  const { token, saveDraft, restoreDraft } = attachDraft(
    $,
    () => original,
    () => changes,
    (nodes, css) => {
      select(nodes);
      changes = Object.fromEntries(
        Object.entries(css || {}).filter(
          ([k, v]) =>
            propSet.has(k) && typeof v === "string" && CSS.supports(k, v),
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
  function onJobs(jobs) {
    flashFinished(jobs, $("flashes"), items);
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
    paintCache = new WeakMap();
    // The selection was described with the held CSS on: read its real styles again.
    original = original.map((item, i) => {
      if (i >= 3 || !items[i].isConnected) return item;
      const { styles, variables } = describe(items[i], i);
      return { ...item, styles, variables };
    });
    // A refresh rewrites the fields, so skip it while the user types in one.
    preview(!$("fields").contains(ui.activeElement));
  }
  let voice, stopProblems;
  const { rpc, error, start } = connect(
    $,
    token,
    () => {
      closed = $("send").disabled = true;
      voice?.close ? voice.close() : voice?.stop();
      stopProblems?.();
      picker.close?.();
      releasePending([...pendingPreviews.keys()]);
      $("browse").click();
      for (const id of ["browse", "pick", "crop", "mic"]) $(id).disabled = true;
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
      rememberTarget(jobId, sentSources);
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
  voice = attachVoice({
    $,
    ui,
    panel,
    token,
    onSubmit: () => {
      if ($("prompt").value.trim()) $("send").click();
    },
    isClosed: () => closed,
  });
  if (token) {
    stopProblems = watchProblems();
    $("send").disabled = false;
    if (document.readyState === "complete") restoreDraft();
    else window.addEventListener("load", () => restoreDraft(), { once: true });
    start();
  } else {
    // Without a session this tab cannot send, so leave the app clickable.
    $("mic").disabled = true;
    $("notice").textContent = t("offline");
    $("browse").click();
  }
  // A new session link pasted into this tab replaces the old token.
  window.addEventListener("hashchange", () => {
    if (/^#midas=[a-f0-9]{64}$/.test(location.hash)) location.reload();
  });
}
