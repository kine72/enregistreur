const message = document.getElementById("message");
chrome.runtime.sendMessage({ type: "SAVE_PAGE_READY" }, async payload => {
  if (chrome.runtime.lastError || !payload?.blob) {
    message.textContent = "Impossible de récupérer le fichier MP3. Relance l’export depuis l’extension.";
    return;
  }
  try {
    const url = URL.createObjectURL(payload.blob);
    const safeName = (payload.filename || "formation").replace(/[\\/:*?"<>|]+/g, "-");
    await chrome.downloads.download({
      url,
      filename: safeName.toLowerCase().endsWith(".mp3") ? safeName : safeName + ".mp3",
      saveAs: true
    });
    message.textContent = "Téléchargement MP3 lancé. Tu peux fermer cet onglet.";
    setTimeout(() => window.close(), 1800);
  } catch (error) {
    message.textContent = "Erreur de téléchargement : " + (error.message || error);
  }
});