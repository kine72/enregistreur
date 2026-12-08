const $ = id => document.getElementById(id);
const audioButton = $("start-audio");
const videoButton = $("start-video");
const stopButton = $("stop");

const labels = {
  idle: ["Prêt à enregistrer", "Choisis le type de capture à démarrer."],
  recording: ["Enregistrement en cours", "La capture est active."],
  paused: ["En pause", "L’enregistrement reprendra avec la lecture de la vidéo."],
  exporting: ["Finalisation du fichier", "Préparation du téléchargement. Ne ferme pas Chrome."],
  error: ["Une erreur est survenue", "Vérifie que l’onglet contient bien une vidéo ou une source audio."]
};

function render(status = {}) {
  const state = status.state || "idle";
  const [title, fallback] = labels[state] || labels.idle;
  $("status-title").textContent = title;
  $("status-message").textContent = status.message || fallback;
  $("status-dot").className = "dot " + state;
  $("timer").textContent = status.mode === "video" ? "WEBM" : status.mode === "audio" ? "MP3" : "PRÊT";
  $("status-detail").textContent = status.mode === "video"
    ? "Image et son capturés ensemble. La pause suit le lecteur vidéo."
    : status.mode === "audio"
      ? "Le son de l’onglet est enregistré et reste audible."
      : "La capture vidéo suit la lecture et les pauses du lecteur Chrome.";
  const busy = ["recording", "paused", "exporting"].includes(state);
  audioButton.disabled = busy;
  videoButton.disabled = busy;
  stopButton.disabled = !["recording", "paused"].includes(state);
  stopButton.textContent = status.mode === "video"
    ? "Arrêter et enregistrer la vidéo"
    : "Arrêter et enregistrer le MP3";
}

async function refresh() {
  const status = await chrome.runtime.sendMessage({ type: "GET_STATUS" });
  render(status);
}

async function start(mode) {
  $("error").textContent = "";
  audioButton.disabled = true;
  videoButton.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Aucun onglet actif.");
    const result = await chrome.runtime.sendMessage({
      type: mode === "video" ? "START_VIDEO_SESSION" : "START_SESSION",
      tabId: tab.id,
      filename: $("filename").value || "formation"
    });
    if (!result?.ok) throw new Error(result?.error || "Le démarrage a échoué.");
    await refresh();
  } catch (error) {
    $("error").textContent = error.message || String(error);
    audioButton.disabled = false;
    videoButton.disabled = false;
  }
}

audioButton.addEventListener("click", () => start("audio"));
videoButton.addEventListener("click", () => start("video"));

stopButton.addEventListener("click", async () => {
  $("error").textContent = "";
  stopButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "STOP_SESSION" });
    if (!result?.ok) throw new Error(result?.error || "L’arrêt a échoué.");
    await refresh();
  } catch (error) {
    $("error").textContent = error.message || String(error);
    stopButton.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.status) render(changes.status.newValue);
});
refresh().catch(() => {});