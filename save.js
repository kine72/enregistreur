const message = document.getElementById("message");
chrome.runtime.sendMessage({ type: "SAVE_PAGE_READY" }, async payload => {
  if (chrome.runtime.lastError || !payload?.blobUrl) {
    message.textContent = "Impossible de récupérer le fichier MP3. Relance l’export depuis l’extension.";
    return;
  }
  try {
    const safeName = (payload.filename || "formation").replace(/[\\/:*?"<>|]+/g, "-");
    await chrome.downloads.download({
      url: payload.blobUrl,
      filename: safeName.toLowerCase().endsWith(".mp3") ? safeName : safeName + ".mp3",
      saveAs: true
    });
    chrome.runtime.sendMessage({ type: "DOWNLOAD_STARTED", blobUrl: payload.blobUrl }).catch(() => {});
    message.textContent = "Téléchargement MP3 lancé. Tu peux fermer cet onglet.";
    setTimeout(() => window.close(), 1800);
  } catch (error) {
    message.textContent = "Erreur de téléchargement : " + (error.message || error);
  }
});