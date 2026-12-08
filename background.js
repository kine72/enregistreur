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
    justification: "Capturer et encoder le son de l’onglet Chrome choisi par l’utilisateur."
  });
}

async function sendToOffscreen(message) {
  return chrome.runtime.sendMessage({ ...message, target: "offscreen" });
}

async function stopCapture() {
  if (!activeSession) return;
  await sendToOffscreen({ type: "STOP_CAPTURE" });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target === "offscreen") return false;

  if (message.type === "START_SESSION") {
    (async () => {
      if (activeSession) throw new Error("Une session est déjà en cours.");
      const tab = await chrome.tabs.get(message.tabId);
      let initialState = { hasVideo: false, playing: true, ended: false };
      try {
        initialState = await chrome.tabs.sendMessage(tab.id, { type: "GET_VIDEO_STATE" });
      } catch (_) {
        // Si aucun script de contenu n'est disponible, on capture l'onglet sans synchronisation vidéo.
      }
      await ensureOffscreenDocument();
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      activeSession = {
        tabId: tab.id,
        filename: (message.filename || "formation").trim().replace(/[\\/:*?"<>|]+/g, "-") || "formation"
      };
      const result = await sendToOffscreen({
        type: "START_CAPTURE",
        streamId,
        initialState,
        filename: activeSession.filename
      });
      if (!result?.ok) throw new Error(result?.error || "La capture audio n’a pas pu démarrer.");
      await setStatus({
        state: initialState.hasVideo && !initialState.playing ? "paused" : "recording",
        filename: activeSession.filename,
        message: "Session démarrée."
      });
      sendResponse({ ok: true });
    })().catch(async error => {
      activeSession = null;
      await setStatus({ state: "idle", message: error.message || "Impossible de démarrer la capture." });
      sendResponse({ ok: false, error: error.message || String(error) });
    });
    return true;
  }

  if (message.type === "VIDEO_STATE" && activeSession && sender.tab?.id === activeSession.tabId) {
    (async () => {
      if (message.state?.ended) {
        await stopCapture();
        return;
      }
      await sendToOffscreen({ type: "VIDEO_STATE", state: message.state });
    })().catch(() => {});
    return false;
  }

  if (message.type === "STOP_SESSION") {
    stopCapture().then(() => sendResponse({ ok: true })).catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message.type === "OFFSCREEN_STATUS") {
    setStatus(message.status || {});
    if (message.status?.state === "idle") activeSession = null;
    return false;
  }

  if (message.type === "ENCODED_AUDIO") {
    pendingExport = { blobUrl: message.blobUrl, filename: message.filename || activeSession?.filename || "formation" };
    activeSession = null;
    setStatus({ state: "exporting", message: "Conversion MP3 terminée. Préparation du téléchargement…" });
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
    setStatus({ state: "idle", message: "Fichier MP3 prêt. Téléchargement lancé." });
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
