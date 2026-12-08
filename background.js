let activeSession = null;
let pendingExport = null;

async function setStatus(patch) {
  const current = (await chrome.storage.local.get("status")).status || {};
  await chrome.storage.local.set({ status: { ...current, ...patch, updatedAt: Date.now() } });
}

async function ensureOffscreenDocument() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["USER_MEDIA"],
    justification: "Capturer et encoder l’audio ou la vidéo de l’onglet Chrome choisi par l’utilisateur."
  });
}

async function sendToOffscreen(message) {
  return chrome.runtime.sendMessage({ ...message, target: "offscreen" });
}

async function stopCapture() {
  if (!activeSession) return;
  await sendToOffscreen({ type: "STOP_CAPTURE" });
}

async function startSession(message, mode) {
  if (activeSession) throw new Error("Une session est déjà en cours.");
  const tab = await chrome.tabs.get(message.tabId);
  let initialState = { hasVideo: false, playing: true, ended: false };
  try { initialState = await chrome.tabs.sendMessage(tab.id, { type: "GET_VIDEO_STATE" }); } catch (_) {}
  await ensureOffscreenDocument();
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
  const filename = (message.filename || "formation").trim().replace(/[\\/:*?"<>|]+/g, "-") || "formation";
  activeSession = { tabId: tab.id, filename, mode };
  const result = await sendToOffscreen({
    type: mode === "video" ? "START_VIDEO_CAPTURE" : "START_CAPTURE",
    streamId, initialState, filename
  });
  if (!result?.ok) throw new Error(result?.error || "La capture n’a pas pu démarrer.");
  await setStatus({
    state: initialState.hasVideo && !initialState.playing ? "paused" : "recording",
    mode, filename,
    message: mode === "video" ? "Capture vidéo démarrée." : "Capture audio démarrée."
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target === "offscreen") return false;

  if (message.type === "START_SESSION" || message.type === "START_VIDEO_SESSION") {
    const mode = message.type === "START_VIDEO_SESSION" ? "video" : "audio";
    startSession(message, mode)
      .then(() => sendResponse({ ok: true }))
      .catch(async error => {
        activeSession = null;
        await setStatus({ state: "idle", mode: null, message: error.message || "Impossible de démarrer la capture." });
        sendResponse({ ok: false, error: error.message || String(error) });
      });
    return true;
  }

  if (message.type === "DOWNLOAD_HLS_SOURCE" || message.type === "DOWNLOAD_HLS_AUDIO_SOURCE") {
    (async () => {
      if (!activeSession && message.url) {
        await ensureOffscreenDocument();
      }
      const result = await sendToOffscreen({
        type: message.type === "DOWNLOAD_HLS_AUDIO_SOURCE" ? "DOWNLOAD_HLS_AUDIO" : "DOWNLOAD_HLS",
        url: message.url,
        referrer: message.referrer,
        filename: message.filename || "formation"
      });
      if (!result?.ok) throw new Error(result?.error || "Récupération HLS impossible.");
      sendResponse({ ok: true });
    })().catch(error => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }

  if (message.type === "DOWNLOAD_MEDIA_SOURCE") {
    (async () => {
      const url = new URL(message.url);
      if (!["http:", "https:"].includes(url.protocol) || !/\.(mp4|m4v|webm|mov|mp3|m4a|aac|wav|ogg|oga|flac)$/i.test(url.pathname)) {
        throw new Error("Cette source n’est pas un fichier média direct pris en charge.");
      }
      const filename = (message.filename || url.pathname.split("/").pop() || "media")
        .replace(/[\\/:*?"<>|]+/g, "-").slice(0, 150);
      const downloadId = await chrome.downloads.download({
        url: url.href,
        referrer: typeof message.referrer === "string" && message.referrer.startsWith("https://") || typeof message.referrer === "string" && message.referrer.startsWith("http://") ? message.referrer : undefined,
        filename: "Enregistrements/" + filename,
        conflictAction: "uniquify",
        saveAs: true
      });
      sendResponse({ ok: true, downloadId });
    })().catch(error => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }

  if (message.type === "VIDEO_STATE" && activeSession && sender.tab?.id === activeSession.tabId) {
    (async () => {
      if (message.state?.ended) { await stopCapture(); return; }
      await sendToOffscreen({ type: "VIDEO_STATE", state: message.state });
    })().catch(() => {});
    return false;
  }

  if (message.type === "STOP_SESSION") {
    stopCapture().then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "OFFSCREEN_STATUS") {
    setStatus(message.status || {});
    if (message.status?.state === "idle" && !["audio", "video"].includes(message.status?.mode)) activeSession = null;
    return false;
  }

  if (message.type === "ENCODED_AUDIO" || message.type === "ENCODED_VIDEO" || message.type === "ENCODED_HLS" || message.type === "ENCODED_HLS_AUDIO") {
    const isVideo = message.type === "ENCODED_VIDEO";
    const isHls = message.type === "ENCODED_HLS";
    const isHlsAudio = message.type === "ENCODED_HLS_AUDIO";
    pendingExport = {
      blobUrl: message.blobUrl,
      filename: message.filename || activeSession?.filename || "formation",
      format: isVideo ? "webm" : isHls ? "ts" : isHlsAudio ? "aac" : "mp3"
    };
    activeSession = null;
    setStatus({
      state: "exporting", mode: isVideo ? "video" : isHls ? "hls" : isHlsAudio ? "hls-audio" : "audio",
      message: isHls ? "Flux HLS récupéré. Préparation du fichier vidéo…" : isHlsAudio ? "Piste AAC extraite. Préparation du téléchargement…" : isVideo ? "Vidéo finalisée. Préparation du téléchargement…" : "MP3 finalisé. Préparation du téléchargement…"
    });
    chrome.tabs.create({ url: chrome.runtime.getURL("save.html"), active: true });
    return false;
  }

  if (message.type === "SAVE_PAGE_READY") {
    sendResponse(pendingExport);
    pendingExport = null;
    return true;
  }

  if (message.type === "DOWNLOAD_STARTED") {
    if (message.blobUrl) sendToOffscreen({ type: "REVOKE_BLOB_URL", url: message.blobUrl }).catch(() => {});
    setStatus({ state: "idle", mode: null, message: "Fichier prêt. Téléchargement lancé." });
    return false;
  }

  if (message.type === "GET_STATUS") {
    chrome.storage.local.get("status").then(result => sendResponse(result.status || { state: "idle" }));
    return true;
  }
  return false;
});

chrome.tabs.onRemoved.addListener(tabId => {
  if (activeSession?.tabId === tabId) stopCapture().catch(() => {});
});