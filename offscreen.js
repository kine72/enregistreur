let audioContext;
let stream;
let source;
let processor;
let silentMonitor;
let encoder;
let mp3Chunks = [];
let recordingActive = false;
let currentFilename = "formation";
let stopping = false;

function report(state, message) {
  chrome.runtime.sendMessage({ type: "OFFSCREEN_STATUS", status: { state, message, filename: currentFilename } }).catch(() => {});
}

async function startCapture(streamId, initialState, filename) {
  if (audioContext) await cleanup();
  currentFilename = filename || "formation";
  mp3Chunks = [];
  stopping = false;

  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: "tab",
        chromeMediaSourceId: streamId
      }
    },
    video: false
  });

  audioContext = new AudioContext();
  await audioContext.resume();
  source = audioContext.createMediaStreamSource(stream);
  processor = audioContext.createScriptProcessor(4096, 2, 2);
  encoder = new Worker("encoder-worker.js");
  encoder.onmessage = event => {
    if (event.data.type === "chunk" && event.data.buffer?.byteLength) {
      mp3Chunks.push(event.data.buffer);
    }
    if (event.data.type === "done") finishExport();
    if (event.data.type === "error") {
      report("error", event.data.message || "Erreur pendant l’encodage MP3.");
    }
  };
  encoder.onerror = event => report("error", event.message || "Erreur du moteur MP3.");
  encoder.postMessage({ type: "init", sampleRate: audioContext.sampleRate });

  processor.onaudioprocess = event => {
    const input = event.inputBuffer;
    const output = event.outputBuffer;
    const leftIn = input.getChannelData(0);
    const rightIn = input.numberOfChannels > 1 ? input.getChannelData(1) : leftIn;
    output.getChannelData(0).set(leftIn);
    if (output.numberOfChannels > 1) output.getChannelData(1).set(rightIn);

    if (recordingActive && encoder) {
      const left = new Float32Array(leftIn);
      const right = new Float32Array(rightIn);
      encoder.postMessage({ type: "encode", left, right }, [left.buffer, right.buffer]);
    }
  };

  // Le son original est envoyé directement aux haut-parleurs.
  // Le ScriptProcessor travaille sur une branche séparée et silencieuse,
  // afin que l'encodage ne puisse pas couper ou altérer l'écoute.
  source.connect(audioContext.destination);
  silentMonitor = audioContext.createGain();
  silentMonitor.gain.value = 0;
  source.connect(processor);
  processor.connect(silentMonitor);
  silentMonitor.connect(audioContext.destination);

  recordingActive = !(initialState?.hasVideo && !initialState.playing);
  report(recordingActive ? "recording" : "paused", recordingActive ? "Enregistrement en cours." : "En attente de la lecture vidéo.");
}

async function finishExport() {
  if (!stopping) return;
  stopping = false;
  const blob = new Blob(mp3Chunks, { type: "audio/mpeg" });
  mp3Chunks = [];
  await cleanup();
  if (!blob.size) {
    report("idle", "Aucun son n’a été enregistré.");
    return;
  }
  const blobUrl = URL.createObjectURL(blob);
  chrome.runtime.sendMessage({
    type: "ENCODED_AUDIO",
    blobUrl,
    filename: currentFilename
  }).catch(() => {});
  report("idle", "Fichier MP3 prêt au téléchargement.");
}

async function stopCapture() {
  if (!encoder || stopping) return;
  stopping = true;
  recordingActive = false;
  report("exporting", "Finalisation du fichier MP3…");
  encoder.postMessage({ type: "finish" });
}

async function cleanup() {
  recordingActive = false;
  if (processor) {
    processor.disconnect();
    processor.onaudioprocess = null;
    processor = null;
  }
  if (source) {
    source.disconnect();
    source = null;
  }
  if (silentMonitor) {
    silentMonitor.disconnect();
    silentMonitor = null;
  }
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }
  if (audioContext) {
    await audioContext.close().catch(() => {});
    audioContext = null;
  }
  if (encoder) {
    encoder.terminate();
    encoder = null;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== "offscreen") return false;

  if (message.type === "START_CAPTURE") {
    startCapture(message.streamId, message.initialState, message.filename)
      .then(() => sendResponse({ ok: true }))
      .catch(async error => {
        await cleanup();
        report("error", error.message || "Impossible de capturer le son de cet onglet.");
        sendResponse({ ok: false, error: error.message || String(error) });
      });
    return true;
  }

  if (message.type === "VIDEO_STATE") {
    const state = message.state || {};
    if (state.ended) {
      stopCapture();
    } else if (state.hasVideo) {
      recordingActive = !!state.playing;
      report(recordingActive ? "recording" : "paused", recordingActive ? "Vidéo en lecture." : "Vidéo en pause.");
    }
    return false;
  }

  if (message.type === "STOP_CAPTURE") {
    stopCapture().then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === "REVOKE_BLOB_URL") {
    if (message.url) URL.revokeObjectURL(message.url);
    return false;
  }
  return false;
});