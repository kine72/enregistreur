const $ = id => document.getElementById(id);
const startButton = $("start");
const stopButton = $("stop");
let currentState = "idle";

const labels = {
  idle: ["Prêt à enregistrer", "Ouvre une vidéo dans cet onglet, puis démarre une session."],
  recording: ["Enregistrement en cours", "La vidéo est en lecture. Le son est capturé."],
  paused: ["En pause", "L’enregistrement reprendra automatiquement avec la vidéo."],
  exporting: ["Préparation du MP3", "L’encodage est en cours. Ne ferme pas Chrome."],
  error: ["Une erreur est survenue", "Vérifie que l’onglet contient bien une source audio."]
};

function render(status = {}) {
  currentState = status.state || "idle";
  const [title, fallback] = labels[currentState] || labels.idle;
  $("status-title").textContent = title;
  $("status-message").textContent = status.message || fallback;
  $("status-dot").className = "dot " + currentState;
  $("status-detail").textContent = currentState === "recording" ? "La vidéo pilote l’enregistrement." :
    currentState === "paused" ? "Aucun son n’est ajouté pendant la pause." :
    "La lecture et les pauses seront suivies automatiquement.";
  startButton.disabled = ["recording", "paused", "exporting"].includes(currentState);
  stopButton.disabled = !["recording", "paused"].includes(currentState);
  if (status.filename && !$("filename").value) $("filename").value = status.filename;
}

async function refresh() {
  const status = await chrome.runtime.sendMessage({ type: "GET_STATUS" });
  render(status);
}

startButton.addEventListener("click", async () => {
  $("error").textContent = "";
  startButton.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Aucun onglet actif.");
    const result = await chrome.runtime.sendMessage({
      type: "START_SESSION",
      tabId: tab.id,
      filename: $("filename").value || "formation"
    });
    if (!result?.ok) throw new Error(result?.error || "Le démarrage a échoué.");
    await refresh();
  } catch (error) {
    $("error").textContent = error.message || String(error);
    startButton.disabled = false;
  }
});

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

$("open-transcriber").addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("transcribe.html") });
});
