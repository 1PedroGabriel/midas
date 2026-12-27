import {
  extractGazeFeatures,
  GazeCalibrator,
  OneEuroFilter,
  trimAnchorBurst,
} from "./gaze-math.js";
import { GazeFramePreprocessor } from "../gaze-preprocess.js";
import { hitTarget } from "./icons.js";
import { visible, draw } from "./geometry.js";
import { t } from "./i18n.js";

const MODEL_KEY = "midas:gaze-model";
const STATUS_URL = "/__midas/gaze/status";
const SETUP_URL = "/__midas/gaze/setup";
const PROFILE_URL = "/__midas/gaze/profile";
const STUDIO_URL = "/__midas/vision";
const BUNDLE_URL = "/__midas/gaze/assets/vision_bundle.mjs";
const WASM_URL = "/__midas/gaze/assets/wasm";
const MODEL_URL = "/__midas/gaze/assets/face_landmarker.task";
const POLL_MS = 400;
const SAVE_THROTTLE_MS = 2000;
const CLICK_MAX_AGE_MS = 250;
const RING_SIZE = 8;
const CAL_SAMPLES = 6;
const CAL_POINTS = [0.1, 0.5, 0.9].flatMap((y) =>
  [0.1, 0.5, 0.9].map((x) => [x, y]),
);
const PROBE_OFFSETS = [[0, 0]];
for (const r of [36, 72]) {
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    PROBE_OFFSETS.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
}
const SEMANTIC =
  'button,a,input,select,textarea,article,section,header,nav,h1,h2,h3,li,tr,td,[role="button"],[data-record-id]';

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

function hasSourceMeta(el) {
  if (el.hasAttribute?.("data-midas-source")) return true;
  if ("__svelte_meta" in el || "__file" in el) return true;
  for (const key of Object.keys(el)) {
    if (key.startsWith("__reactFiber")) return true;
  }
  return false;
}

function rectDistance(x, y, b) {
  const dx = x < b.x ? b.x - x : x > b.x + b.width ? x - (b.x + b.width) : 0;
  const dy = y < b.y ? b.y - y : y > b.y + b.height ? y - (b.y + b.height) : 0;
  return Math.hypot(dx, dy);
}

export function attachGaze({ $, ui, host, panel, token, select, isClosed }) {
  void ui;
  void panel;
  const btn = $("gaze");
  const bar = $("gazeBar");
  const barText = $("gazeBarText");
  const recalBtn = $("gazeRecal");
  const glassesBtn = $("gazeGlasses");
  const studio = $("gazeStudio");
  const dot = $("gazeDot");
  const targetBox = $("gazeTarget");
  const cal = $("gazeCal");
  const calText = $("gazeCalText");
  const calDot = $("gazeCalDot");
  const calCancel = $("gazeCalCancel");
  const notice = $("notice");
  const defaultBarText = barText?.textContent || "Gaze · Alt+G";

  const calibrator = new GazeCalibrator();
  const preprocessor = new GazeFramePreprocessor();
  const filterX = new OneEuroFilter({ minCutoff: 1.2, beta: 0.04, dCutoff: 1.0 });
  const filterY = new OneEuroFilter({ minCutoff: 1.2, beta: 0.04, dCutoff: 1.0 });
  let glassesMode = true;
  let lastLandmarks = null;
  let landmarker = null;
  let stream = null;
  let video = null;
  let raf = 0;
  let pollTimer = 0;
  let saveTimer = 0;
  let noticeTimer = 0;
  let runId = 0;
  let active = false;
  let starting = false;
  let downloading = false;
  let forceCal = false;
  let calibrated = false;
  let calibrating = false;
  let calIndex = 0;
  let prevModel = null;
  let lastVideoTime = -1;
  let lastFeatures = null;
  let lastFeatureAt = 0;
  let featureRing = [];
  let candidates = [];
  let lastNotice = "";
  let driftErrors = [];
  let rejectedStreak = 0;
  let drifted = false;

  function setDrift(on) {
    if (drifted === on) return;
    drifted = on;
    bar?.toggleAttribute("data-drift", on);
    if (barText) barText.textContent = on ? t("gazeDriftHint") : defaultBarText;
  }

  function resetDrift() {
    driftErrors = [];
    rejectedStreak = 0;
    setDrift(false);
  }

  const authHeaders = () => ({ Authorization: "Bearer " + token });

  const syncStudioHref = () => {
    if (studio && token) studio.href = STUDIO_URL + "#midas=" + token;
  };
  syncStudioHref();

  function resetFilters() {
    filterX.reset();
    filterY.reset();
  }

  function showNotice(text, warn = false, ttl = 0) {
    clearTimeout(noticeTimer);
    noticeTimer = 0;
    lastNotice = text;
    if (warn) notice.setAttribute("data-warn", "");
    else notice.removeAttribute("data-warn");
    notice.textContent = text;
    if (ttl > 0) {
      noticeTimer = setTimeout(() => {
        noticeTimer = 0;
        if (notice.textContent === text) {
          notice.removeAttribute("data-warn");
          notice.textContent = "";
        }
      }, ttl);
    }
  }

  function clearOwnNotice() {
    clearTimeout(noticeTimer);
    noticeTimer = 0;
    downloading = false;
    if (lastNotice && notice.textContent === lastNotice) {
      notice.removeAttribute("data-warn");
      notice.textContent = "";
    }
    lastNotice = "";
  }

  function setPressed(on) {
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
  }

  function syncGlassesBtn() {
    if (!glassesBtn) return;
    glassesBtn.classList.toggle("on", glassesMode);
    glassesBtn.setAttribute("aria-pressed", String(glassesMode));
  }

  async function loadModel() {
    if (token) {
      try {
        const res = await fetch(PROFILE_URL, { headers: authHeaders() });
        if (res.ok) {
          const { profile } = await res.json();
          if (profile && calibrator.load(profile)) {
            glassesMode = Boolean(calibrator.settings?.glassesMode);
            syncGlassesBtn();
            if (calibrator.isReady()) {
              try {
                localStorage.setItem(
                  MODEL_KEY,
                  JSON.stringify(calibrator.serialize()),
                );
              } catch {}
              return true;
            }
          }
        }
      } catch {}
    }
    try {
      const raw = localStorage.getItem(MODEL_KEY);
      if (!raw) return false;
      const loaded = calibrator.load(JSON.parse(raw));
      if (loaded) {
        glassesMode = Boolean(calibrator.settings?.glassesMode);
        syncGlassesBtn();
      }
      return loaded && calibrator.isReady();
    } catch {
      return false;
    }
  }

  function saveModelNow() {
    let body;
    try {
      body = JSON.stringify(calibrator.serialize());
    } catch {
      return;
    }
    try {
      localStorage.setItem(MODEL_KEY, body);
    } catch {}
    if (token) {
      fetch(PROFILE_URL, {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body,
      }).catch(() => {});
    }
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      if (calibrated) saveModelNow();
    }, SAVE_THROTTLE_MS);
  }

  function hideOverlays() {
    dot.hidden = true;
    targetBox.hidden = true;
  }

  function wait(ms) {
    return new Promise((resolve) => {
      pollTimer = setTimeout(() => {
        pollTimer = 0;
        resolve();
      }, ms);
    });
  }

  async function ensureModelReady(id) {
    const headers = authHeaders();
    const readStatus = async () => {
      const res = await fetch(STATUS_URL, { headers });
      if (!res.ok) throw new Error(res.statusText || String(res.status));
      return res.json();
    };
    let status = await readStatus();
    if (status.ready) return;
    downloading = true;
    showNotice(t("gazeDownloading", status.progress || 0));
    let setupError = null;
    fetch(SETUP_URL, { method: "POST", headers })
      .then((res) => {
        if (!res.ok)
          setupError = new Error(res.statusText || String(res.status));
      })
      .catch((err) => {
        setupError = err;
      });
    while (!status.ready) {
      if (id !== runId || isClosed?.()) return;
      if (setupError) throw setupError;
      if (status.error) throw new Error(status.error);
      await wait(POLL_MS);
      if (id !== runId || isClosed?.()) return;
      status = await readStatus();
      if (!status.ready) {
        showNotice(t("gazeDownloading", Math.round(status.progress || 0)));
      }
    }
    clearOwnNotice();
  }

  async function ensureLandmarker() {
    if (landmarker) return landmarker;
    const vision = await import(/* @vite-ignore */ BUNDLE_URL);
    const { FilesetResolver, FaceLandmarker } = vision;
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    try {
      landmarker = await FaceLandmarker.createFromOptions(
        fileset,
        options("GPU"),
      );
    } catch {
      landmarker = await FaceLandmarker.createFromOptions(
        fileset,
        options("CPU"),
      );
    }
    return landmarker;
  }

  function snapCandidates(gx, gy) {
    const found = new Map();
    for (const [ox, oy] of PROBE_OFFSETS) {
      const px = gx + ox;
      const py = gy + oy;
      if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) continue;
      const el = hitTarget(px, py, host);
      if (
        !el ||
        el === host ||
        el === document.body ||
        el === document.documentElement ||
        host.contains(el)
      )
        continue;
      const probeDist = Math.hypot(ox, oy);
      const prev = found.get(el);
      if (prev === undefined || probeDist < prev) found.set(el, probeDist);
    }
    const maxW = innerWidth * 0.85;
    const maxH = innerHeight * 0.85;
    const scored = [];
    for (const [el, probeDist] of found) {
      const box = visible(el);
      if (!box) continue;
      const dist = rectDistance(gx, gy, box);
      const reasonable = box.width < maxW || box.height < maxH;
      const semantic = el.matches?.(SEMANTIC);
      const meta = hasSourceMeta(el);
      let score = 0;
      if (reasonable) score += 100;
      if (semantic) score += 28;
      if (meta) score += 14;
      score -= dist * 0.8;
      score -= probeDist * 0.25;
      score -= (box.width * box.height) / (innerWidth * innerHeight || 1) * 18;
      scored.push({ el, box, dist, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  function showCalPoint(idx) {
    const [px, py] = CAL_POINTS[idx];
    calDot.style.left = px * 100 + "%";
    calDot.style.top = py * 100 + "%";
    calText.textContent = t("gazeCalProgress", idx + 1, CAL_POINTS.length);
  }

  function startCalibration() {
    if (calibrating) return;
    prevModel = calibrated ? calibrator.serialize() : null;
    if (typeof calibrator.reset === "function") calibrator.reset();
    resetDrift();
    calIndex = 0;
    calibrating = true;
    hideOverlays();
    showCalPoint(0);
    cal.hidden = false;
  }

  function cancelCalibration() {
    if (!calibrating) return;
    calibrating = false;
    cal.hidden = true;
    const restore = prevModel;
    prevModel = null;
    if (restore) {
      try {
        calibrated = calibrator.load(restore) && calibrator.isReady();
      } catch {
        calibrated = false;
      }
      barText.textContent = defaultBarText;
    } else if (!calibrated) {
      stop();
    }
  }

  function handleCalClick() {
    if (!calibrating || calIndex >= CAL_POINTS.length) return;
    const [px, py] = CAL_POINTS[calIndex];
    const rawSamples = featureRing.length
      ? featureRing.slice(-CAL_SAMPLES).map((entry) => entry.feat)
      : lastFeatures
        ? [lastFeatures]
        : [];
    const samples = trimAnchorBurst(rawSamples, 0.65);
    for (const feat of samples) calibrator.addAnchor(feat, px, py);
    featureRing = [];
    calIndex += 1;
    if (calIndex < CAL_POINTS.length) {
      showCalPoint(calIndex);
      return;
    }
    const ok = calibrator.fit();
    calibrating = false;
    cal.hidden = true;
    const restore = prevModel;
    prevModel = null;
    if (ok) {
      calibrated = true;
      resetDrift();
      saveModelNow();
      resetFilters();
      barText.textContent = defaultBarText;
      showNotice(t("gazeCalDone"), false, 2500);
    } else if (restore) {
      calibrator.load(restore);
      calibrated = calibrator.isReady();
      barText.textContent = defaultBarText;
      showNotice(t("gazeError", "calibration failed"), true);
    } else {
      calibrated = false;
      stop();
      showNotice(t("gazeError", "calibration failed"), true);
    }
  }

  function loop(now) {
    if (!active || isClosed?.()) return;
    raf = requestAnimationFrame(loop);
    if (!video || !landmarker || video.readyState < 2) return;
    if (video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    const proc = preprocessor.process(video, lastLandmarks, { glassesMode });
    let res;
    try {
      res = landmarker.detectForVideo(proc.source, now);
    } catch {
      return;
    }
    lastLandmarks = res.faceLandmarks?.[0] || null;
    const feat = extractGazeFeatures(
      lastLandmarks,
      res.facialTransformationMatrixes?.[0]?.data,
      res.faceBlendshapes?.[0]?.categories,
      {
        glareLeft: proc.glareLeft,
        glareRight: proc.glareRight,
        eyeLeft: proc.eyeLeft,
        eyeRight: proc.eyeRight,
      },
    );
    if (feat) {
      lastFeatures = feat;
      lastFeatureAt = now;
      featureRing.push({ feat, t: now });
      if (featureRing.length > RING_SIZE) featureRing.shift();
    }
    if (!calibrated || calibrating || !feat) {
      if (!calibrated || calibrating) hideOverlays();
      return;
    }
    const pred = calibrator.predict(feat);
    if (!pred || !Number.isFinite(pred.x) || !Number.isFinite(pred.y)) {
      hideOverlays();
      candidates = [];
      return;
    }
    const tSec = now / 1000;
    // Filter normalized 0..1 coordinates BEFORE scaling to pixels so OneEuro beta behaves correctly.
    const fx = clamp(filterX.filter(pred.x, tSec), 0, 1);
    const fy = clamp(filterY.filter(pred.y, tSec), 0, 1);
    const gx = clamp(fx * innerWidth, 0, Math.max(0, innerWidth - 1));
    const gy = clamp(fy * innerHeight, 0, Math.max(0, innerHeight - 1));
    dot.style.left = gx + "px";
    dot.style.top = gy + "px";
    dot.hidden = false;
    candidates = snapCandidates(gx, gy);
    draw(targetBox, candidates[0]?.box || null);
  }

  function stopTracks(media) {
    if (!media) return;
    for (const track of media.getTracks()) track.stop();
  }

  function stop() {
    runId += 1;
    active = false;
    starting = false;
    forceCal = false;
    calibrating = false;
    prevModel = null;
    cancelAnimationFrame(raf);
    raf = 0;
    clearTimeout(pollTimer);
    pollTimer = 0;
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (downloading) clearOwnNotice();
    stopTracks(stream);
    stream = null;
    if (video) {
      video.srcObject = null;
      video = null;
    }
    lastVideoTime = -1;
    lastFeatures = null;
    lastFeatureAt = 0;
    lastLandmarks = null;
    featureRing = [];
    candidates = [];
    resetDrift();
    preprocessor.reset();
    resetFilters();
    hideOverlays();
    cal.hidden = true;
    bar.hidden = true;
    setPressed(false);
  }

  async function start(withCalibration = false) {
    if (isClosed?.() || !token) return;
    if (active || starting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      showNotice(t("gazeUnavailable"), true);
      return;
    }
    starting = true;
    forceCal = withCalibration;
    const id = ++runId;
    setPressed(true);
    try {
      await ensureModelReady(id);
      if (id !== runId || isClosed?.()) return;
      await ensureLandmarker();
      if (id !== runId || isClosed?.()) return;
      const media = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });
      if (id !== runId || isClosed?.()) {
        stopTracks(media);
        return;
      }
      stream = media;
      video = document.createElement("video");
      video.playsInline = true;
      video.muted = true;
      video.srcObject = media;
      await video.play();
      if (id !== runId || isClosed?.()) {
        stop();
        return;
      }
      starting = false;
      active = true;
      lastVideoTime = -1;
      resetFilters();
      resetDrift();
      barText.textContent = defaultBarText;
      bar.hidden = false;
      calibrated = await loadModel();
      if (id !== runId || isClosed?.()) {
        stop();
        return;
      }
      const shouldCal = forceCal || !calibrated;
      forceCal = false;
      if (shouldCal) startCalibration();
      raf = requestAnimationFrame(loop);
    } catch (err) {
      if (id !== runId) return;
      stop();
      showNotice(t("gazeError", err?.message || String(err)), true);
    }
  }

  function recalibrate() {
    if (isClosed?.() || !token) return;
    if (active) startCalibration();
    else if (starting) forceCal = true;
    else start(true);
  }

  function freezeAndSelect() {
    const live = candidates.filter((c) => c.el?.isConnected);
    if (!live.length) return [];
    const primary = live[0];
    const targets = [primary.el];
    const isSmall = primary.box.width < 48 || primary.box.height < 48;
    const isAmbiguous =
      live.length > 1 && primary.score - live[1].score < 20;
    if (isSmall || isAmbiguous) {
      for (let i = 1; i < live.length && targets.length < 3; i++) {
        const el = live[i].el;
        if (!targets.includes(el)) targets.push(el);
      }
    }
    select(targets);
    return targets;
  }

  btn.addEventListener("click", () => {
    if (isClosed?.() || !token) return;
    if (active || starting) stop();
    else start();
  });
  btn.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    recalibrate();
  });
  recalBtn.addEventListener("click", () => recalibrate());
  if (glassesBtn) {
    syncGlassesBtn();
    glassesBtn.addEventListener("click", () => {
      if (isClosed?.() || !token) return;
      glassesMode = !glassesMode;
      calibrator.setSettings?.({ glassesMode });
      resetFilters();
      syncGlassesBtn();
      if (calibrated) scheduleSave();
    });
  }
  studio?.addEventListener("click", syncStudioHref);
  calDot.addEventListener("click", handleCalClick);
  calCancel.addEventListener("click", cancelCalibration);

  window.addEventListener(
    "click",
    (e) => {
      if (!active || !calibrated || calibrating) return;
      if (e.composedPath().includes(host)) return;
      if (!lastFeatures || performance.now() - lastFeatureAt >= CLICK_MAX_AGE_MS)
        return;
      if (!innerWidth || !innerHeight) return;
      const clickNx = clamp(e.clientX / innerWidth, 0, 1);
      const clickNy = clamp(e.clientY / innerHeight, 0, 1);
      const pred = calibrator.predict(lastFeatures);
      const err = pred ? Math.hypot(pred.x - clickNx, pred.y - clickNy) : 0;
      const accepted = calibrator.addClick(lastFeatures, clickNx, clickNy);
      if (accepted) {
        rejectedStreak = 0;
        if (err <= 0.12) {
          driftErrors = [];
          setDrift(false);
        } else if (err > 0.16) {
          driftErrors.push(err);
          if (driftErrors.length > 4) driftErrors.shift();
          if (driftErrors.length >= 3) setDrift(true);
        }
        if (calibrator.fit()) scheduleSave();
      } else if (err > 0.16 && err < 0.45) {
        rejectedStreak += 1;
        if (rejectedStreak >= 3) setDrift(true);
      }
    },
    true,
  );

  window.addEventListener(
    "keydown",
    (e) => {
      if (isClosed?.()) return;
      if (e.key === "Escape" && calibrating) {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelCalibration();
        return;
      }
      if (
        active &&
        !calibrating &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        e.code === "KeyG"
      ) {
        e.preventDefault();
        freezeAndSelect();
      }
    },
    true,
  );

  window.addEventListener("pagehide", stop);

  return {
    isActive: () => active,
    start,
    stop,
    recalibrate,
    freezeAndSelect,
  };
}
