import { t } from "./i18n.js";

const PTT_WAIT_MS = 450;
const PTT_REVIEW_MS = 1200;

function joinSpeech(a, b) {
  if (!a) return b;
  if (!b) return a;
  return /\s$/.test(a) || /^\s/.test(b) ? a + b : a + " " + b;
}

function isEditable(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    Boolean(el.isContentEditable)
  );
}

export function attachVoice({
  $,
  ui,
  panel,
  token,
  onBeforeStart,
  onSubmit,
  isClosed,
}) {
  const mic = $("mic"),
    composer = $("composer"),
    prompt = $("prompt"),
    notice = $("notice");
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  let listening = false,
    pttMode = false,
    prefix = "",
    session = 0,
    pttSeq = 0,
    lastNotice = "",
    reviewTimer = 0,
    recognition = null,
    recorder = null,
    stream = null,
    transcribeAbort = null,
    donePromise = null,
    resolveDone = null;
  const ac = new AbortController();

  function setListeningUI(on) {
    if (mic) {
      if (on) mic.setAttribute("data-listening", "");
      else mic.removeAttribute("data-listening");
      mic.setAttribute("aria-pressed", on ? "true" : "false");
    }
    if (composer) {
      if (on) composer.setAttribute("data-listening", "");
      else composer.removeAttribute("data-listening");
    }
  }

  function showNotice(msg) {
    if (!notice) return;
    notice.textContent = msg;
    lastNotice = msg;
  }

  function clearNotice() {
    if (notice && lastNotice && notice.textContent === lastNotice)
      notice.textContent = "";
    lastNotice = "";
  }

  function cancelReview() {
    if (!reviewTimer) return;
    clearTimeout(reviewTimer);
    reviewTimer = 0;
    clearNotice();
  }

  function applyTranscript(text) {
    if (!prompt) return;
    const clean = text.trim();
    if (!clean) return;
    prompt.value = prefix ? prefix + " " + clean : clean;
    prompt.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function finishDone() {
    if (resolveDone) {
      const fn = resolveDone;
      resolveDone = null;
      donePromise = null;
      fn();
    }
  }

  function beginDone() {
    finishDone();
    donePromise = new Promise((resolve) => {
      resolveDone = resolve;
    });
    return donePromise;
  }

  function releaseStream() {
    if (!stream) return;
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }

  function isForeignEditable(e) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    const target = path[0] || e.target;
    if (panel && path.includes(panel)) return false;
    if (ui && ui.host && path.includes(ui.host)) return false;
    return isEditable(target);
  }

  function startSpeech(id) {
    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    recognition = rec;
    beginDone();

    rec.onresult = (e) => {
      if (id !== session) return;
      let finalText = "",
        interimText = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        const chunk = res[0]?.transcript || "";
        if (res.isFinal) finalText = joinSpeech(finalText, chunk);
        else interimText = joinSpeech(interimText, chunk);
      }
      const combined = joinSpeech(finalText, interimText);
      if (combined.trim()) {
        applyTranscript(combined);
        clearNotice();
      }
    };

    rec.onerror = (e) => {
      if (id !== session) return;
      const err = e?.error;
      if (err === "not-allowed" || err === "service-not-allowed")
        showNotice(t("micDenied"));
      else if (err === "audio-capture") showNotice(t("micUnavailable"));
      else if (err && err !== "aborted" && err !== "no-speech")
        showNotice(t("micError", err));
      if (err !== "no-speech") {
        listening = false;
        pttMode = false;
        recognition = null;
        setListeningUI(false);
        finishDone();
      }
    };

    rec.onend = () => {
      if (id === session) {
        listening = false;
        recognition = null;
        setListeningUI(false);
        finishDone();
      }
    };

    try {
      rec.start();
    } catch (err) {
      recognition = null;
      listening = false;
      pttMode = false;
      setListeningUI(false);
      showNotice(t("micError", err?.message || "start"));
      finishDone();
    }
  }

  async function startRecorder(id) {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      listening = false;
      pttMode = false;
      setListeningUI(false);
      showNotice(t("micUnavailable"));
      finishDone();
      return;
    }

    beginDone();
    let media;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      if (id !== session) return;
      listening = false;
      pttMode = false;
      setListeningUI(false);
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError")
        showNotice(t("micDenied"));
      else if (name === "NotFoundError" || name === "DevicesNotFoundError")
        showNotice(t("micUnavailable"));
      else showNotice(t("micError", err?.message || name || "unknown"));
      finishDone();
      return;
    }

    // Stop was called while waiting for microphone permission.
    if (id !== session || !listening || isClosed?.() || !token) {
      for (const track of media.getTracks()) track.stop();
      finishDone();
      return;
    }

    stream = media;
    const chunks = [];
    let rec;
    try {
      rec = new MediaRecorder(media);
    } catch (err) {
      releaseStream();
      listening = false;
      pttMode = false;
      setListeningUI(false);
      showNotice(t("micError", err?.message || "recorder"));
      finishDone();
      return;
    }

    recorder = rec;
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = async () => {
      const mimeType = rec.mimeType || "audio/webm";
      releaseStream();
      if (recorder === rec) recorder = null;
      const blob = new Blob(chunks, { type: mimeType });
      try {
        if (!blob.size || !token || isClosed?.()) return;
        transcribeAbort?.abort();
        const fetchAc = (transcribeAbort = new AbortController());
        const signal =
          typeof AbortSignal.any === "function" &&
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.any([fetchAc.signal, AbortSignal.timeout(30000)])
            : fetchAc.signal;
        const res = await fetch("/__midas/transcribe", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": blob.type || "audio/webm",
            "X-Midas-Lang": navigator.language || "en-US",
          },
          body: blob,
          signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.error) {
          showNotice(t("micError", data.error || String(res.status)));
          return;
        }
        if (typeof data.text === "string" && data.text.trim()) {
          applyTranscript(data.text);
          clearNotice();
        }
      } catch (err) {
        if (err?.name !== "AbortError" && !isClosed?.())
          showNotice(t("micError", err?.message || "network"));
      } finally {
        transcribeAbort = null;
        finishDone();
      }
    };

    try {
      rec.start();
    } catch (err) {
      releaseStream();
      recorder = null;
      listening = false;
      pttMode = false;
      setListeningUI(false);
      showNotice(t("micError", err?.message || "start"));
      finishDone();
    }
  }

  function start(ptt = false) {
    if (isClosed?.() || !token) return;
    if (listening) return;
    pttSeq++;
    cancelReview();
    const id = ++session;
    listening = true;
    pttMode = Boolean(ptt);
    prefix = prompt ? prompt.value.trimEnd() : "";
    clearNotice();
    setListeningUI(true);
    if (SpeechRecognition) startSpeech(id);
    else startRecorder(id);
  }

  function stop() {
    cancelReview();
    const pending = donePromise;
    if (!listening && !recognition && !recorder && !stream) {
      setListeningUI(false);
      return pending || Promise.resolve();
    }
    listening = false;
    setListeningUI(false);
    clearNotice();

    if (recognition) {
      const rec = recognition;
      recognition = null;
      try {
        rec.stop();
      } catch {
        finishDone();
      }
      return pending || Promise.resolve();
    }

    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch {
        releaseStream();
        recorder = null;
        finishDone();
      }
      return pending || Promise.resolve();
    }

    session++;
    releaseStream();
    recorder = null;
    finishDone();
    return pending || Promise.resolve();
  }

  if (mic) {
    mic.addEventListener("click", () => {
      if (listening) {
        pttMode = false;
        stop();
      } else {
        start(false);
      }
    });
  }

  if (prompt) {
    prompt.addEventListener("input", () => {
      if (!listening) cancelReview();
    });
  }
  const sendBtn = $("send");
  if (sendBtn) {
    sendBtn.addEventListener("click", () => cancelReview());
  }

  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && reviewTimer) {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancelReview();
        return;
      }
      if (
        !e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.code !== "KeyV" ||
        e.repeat
      )
        return;
      if (isClosed?.() || !token) return;
      if (isForeignEditable(e)) return;
      e.preventDefault();
      if (!listening) {
        onBeforeStart?.();
        start(true);
      }
    },
    { capture: true, signal: ac.signal },
  );

  window.addEventListener(
    "keyup",
    (e) => {
      if (!pttMode) return;
      if (e.code !== "KeyV" && e.key !== "Alt") return;
      e.preventDefault();
      pttMode = false;
      const runId = ++pttSeq;
      const wait = stop();
      const timeout = new Promise((resolve) =>
        setTimeout(resolve, PTT_WAIT_MS),
      );
      Promise.race([wait, timeout]).then(() => {
        if (
          runId !== pttSeq ||
          listening ||
          isClosed?.() ||
          !prompt?.value.trim()
        )
          return;
        cancelReview();
        showNotice(t("micAutoSend"));
        reviewTimer = setTimeout(() => {
          reviewTimer = 0;
          clearNotice();
          if (runId === pttSeq && !isClosed?.() && prompt?.value.trim())
            onSubmit?.();
        }, PTT_REVIEW_MS);
      });
    },
    { capture: true, signal: ac.signal },
  );

  window.addEventListener(
    "pagehide",
    () => {
      pttMode = false;
      pttSeq++;
      cancelReview();
      stop();
    },
    { signal: ac.signal },
  );

  return {
    isListening: () => listening,
    start,
    stop,
    close() {
      pttMode = false;
      pttSeq++;
      transcribeAbort?.abort();
      ac.abort();
      stop();
    },
  };
}
