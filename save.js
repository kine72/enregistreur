const message = document.getElementById("message");
chrome.runtime.sendMessage({ type: "SAVE_PAGE_READY" }, async payload => {
  if (chrome.runtime.lastError || !payload?.blobUrl) {
    message.textContent = "Impossible de récupérer le fichier. Relance l’export depuis l’extension.";
    return;
  }
  try {
    const safeName = (payload.filename || "formation").replace(/[\\/:*?"<>|]+/g, "-").replace(/\.(mp3|webm|ts|aac)$/i, "");
    const extension = payload.format === "webm" ? "webm" : payload.format === "ts" ? "ts" : payload.format === "aac" ? "aac" : "mp3";
    await chrome.downloads.download({
      url: payload.blobUrl,
      filename: safeName + "." + extension,
      saveAs: true
    });
    chrome.runtime.sendMessage({ type: "DOWNLOAD_STARTED", blobUrl: payload.blobUrl }).catch(() => {});
    message.textContent = "Téléchargement " + extension.toUpperCase() + " lancé. Tu peux fermer cet onglet.";
    setTimeout(() => window.close(), 1800);
  } catch (error) {
    message.textContent = "Erreur de téléchargement : " + (error.message || error);
  }
});