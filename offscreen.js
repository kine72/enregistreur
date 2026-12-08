let audioContext;
let stream;
let source;
let processor;
let silentMonitor;
let encoder;
let mp3Chunks = [];
let recordingActive = false;
let currentFilename = "formation";
let currentMode = "audio";
let stopping = false;
let videoRecorder = null;
let videoChunks = [];
let hlsDownloadActive = false;

async function fetchHlsText(url, referrer) {
  const options = { credentials: "include", cache: "no-store" };
  if (referrer && /^https?:\/\//i.test(referrer)) {
    options.referrer = referrer;
    options.referrerPolicy = "strict-origin-when-cross-origin";
  }
  const response = await fetch(url, options);
  if (!response.ok) throw new Error("Erreur HTTP " + response.status + " lors de la lecture de la playlist.");
  return { text: await response.text(), url: response.url || url };
}

function getHlsSigningContext(rawUrl) {
  const playlistUrl = new URL(rawUrl);
  const signedNames = ["URLPrefix", "Expires", "KeyName", "Signature"];
  const rawQuery = (rawUrl.split("#", 1)[0].split("?", 2)[1] || "");
  const rawSignedParts = rawQuery.split("&").filter(part => {
    const rawName = part.split("=", 1)[0];
    let name;
    try { name = decodeURIComponent(rawName.replace(/\\+/g, " ")); }
    catch { name = rawName; }
    return signedNames.includes(name);
  });
  const signedParams = new URLSearchParams(playlistUrl.search);
  const signedValues = {};
  for (const name of signedNames) {
    signedValues[name] = signedParams.get(name);
  }
  const presentCount = signedNames.filter(name => signedValues[name]).length;
  if (presentCount === 0) return null;
  const encodedPrefix = signedValues.URLPrefix;
  let prefixUrl = null;
  if (encodedPrefix) {
    let decodedPrefix;
    try {
      decodedPrefix = atob(encodedPrefix.replace(/-/g, "+").replace(/_/g, "/"));
    } catch {
      throw new Error("Le préfixe de signature HLS est invalide.");
    }
    prefixUrl = new URL(decodedPrefix);
    if (!["http:", "https:"].includes(prefixUrl.protocol) ||
        prefixUrl.origin !== playlistUrl.origin ||
        !prefixUrl.pathname.endsWith("/") ||
        prefixUrl.username || prefixUrl.password) {
      throw new Error("Le préfixe signé HLS ne correspond pas au domaine de la playlist.");
    }
  }
  if (rawSignedParts.length !== signedNames.length ||
      signedNames.some(name => !signedValues[name])) {
    throw new Error("Les paramètres de signature HLS sont incomplets.");
  }
  return { prefixUrl, rawSignedQuery: rawSignedParts.join("&"), signedNames };
}

function addHlsSignature(url, signingContext) {
  const result = new URL(url);
  if (!signingContext) return result.href;
  if (signingContext.prefixUrl &&
      (result.origin !== signingContext.prefixUrl.origin ||
       !result.pathname.startsWith(signingContext.prefixUrl.pathname))) {
    throw new Error("Un segment HLS sort du chemin autorisé par la signature. Téléchargement interrompu.");
  }
  for (const name of signingContext.signedNames) result.searchParams.delete(name);
  const unsignedUrl = result.href;
  return unsignedUrl + (result.search ? "&" : "?") + signingContext.rawSignedQuery;
}

function parseHlsPlaylist(text, baseUrl, signingContext) {
  if (!text.trimStart().startsWith("#EXTM3U")) throw new Error("La réponse reçue n’est pas une playlist HLS valide.");
  if (/#EXT-X-(?:SESSION-)?KEY\s*:/i.test(text)) throw new Error("Playlist chiffrée détectée. La récupération automatique des flux protégés n’est pas prise en charge.");
  if (/#EXT-X-MAP\s*:/i.test(text)) throw new Error("Playlist HLS fMP4 détectée. Cette première version prend en charge les segments MPEG-TS uniquement.");
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const variants = [];
  let pendingBandwidth = 0;
  for (const line of lines) {
    if (line.startsWith("#EXT-X-STREAM-INF:")) {
      const match = line.match(/BANDWIDTH=(\d+)/i);
      pendingBandwidth = match ? Number(match[1]) : 0;
    } else if (pendingBandwidth && !line.startsWith("#")) {
      const variant = new URL(line, baseUrl);
      variants.push({ url: addHlsSignature(variant.href, signingContext), bandwidth: pendingBandwidth });
      pendingBandwidth = 0;
    }
  }
  if (variants.length) return { variants };
  if (!lines.includes("#EXT-X-ENDLIST")) throw new Error("La playlist n’est pas complète : #EXT-X-ENDLIST est absent.");
  const segments = [];
  for (const line of lines) {
    if (line.startsWith("#")) continue;
    const segment = signingContext?.prefixUrl
      ? new URL(line, signingContext.prefixUrl)
      : new URL(line, baseUrl);
    if (!["http:", "https:"].includes(segment.protocol)) throw new Error("URL de segment non prise en charge.");
    segments.push(addHlsSignature(segment.href, signingContext));
  }
  if (!segments.length) throw new Error("Aucun segment vidéo trouvé dans la playlist.");
  if (segments.length > 3000) throw new Error("La playlist contient trop de segments pour cette première version.");
  return { segments };
}


function extractAacFromTransportStream(buffer) {
  const data = new Uint8Array(buffer);
  const packetSize = 188;
  if (data.length < packetSize || data[0] !== 0x47) throw new Error("Le flux MPEG-TS est invalide.");
  let pmtPid = -1;
  let audioPid = -1;
  const pesParts = [];
  let currentPes = [];
  const appendPes = () => {
    if (currentPes.length) pesParts.push(concatBytes(currentPes));
    currentPes = [];
  };
  for (let offset = 0; offset + packetSize <= data.length; offset += packetSize) {
    if (data[offset] !== 0x47) continue;
    const pusi = !!(data[offset + 1] & 0x40);
    const pid = ((data[offset + 1] & 0x1f) << 8) | data[offset + 2];
    const adaptation = (data[offset + 3] >> 4) & 3;
    if (adaptation === 0 || adaptation === 2) continue;
    let pos = offset + 4;
    if (adaptation === 3) pos += 1 + data[pos];
    if (pos >= offset + packetSize) continue;
    if (pid === 0 && pusi) {
      const pointer = data[pos++];
      pos += pointer;
      if (pos + 12 > offset + packetSize) continue;
      const sectionLength = ((data[pos + 1] & 0x0f) << 8) | data[pos + 2];
      let q = pos + 8;
      const end = Math.min(pos + 3 + sectionLength - 4, offset + packetSize);
      while (q + 4 <= end) {
        const program = (data[q] << 8) | data[q + 1];
        const candidate = ((data[q + 2] & 0x1f) << 8) | data[q + 3];
        if (program) { pmtPid = candidate; break; }
        q += 4;
      }
    } else if (pid === pmtPid && pusi) {
      const pointer = data[pos++];
      pos += pointer;
      if (pos + 12 > offset + packetSize) continue;
      const sectionLength = ((data[pos + 1] & 0x0f) << 8) | data[pos + 2];
      const programInfoLength = ((data[pos + 10] & 0x0f) << 8) | data[pos + 11];
      let q = pos + 12 + programInfoLength;
      const end = Math.min(pos + 3 + sectionLength - 4, offset + packetSize);
      while (q + 5 <= end) {
        const streamType = data[q];
        const candidate = ((data[q + 1] & 0x1f) << 8) | data[q + 2];
        const infoLength = ((data[q + 3] & 0x0f) << 8) | data[q + 4];
        if (streamType === 0x0f) { audioPid = candidate; break; }
        q += 5 + infoLength;
      }
    } else if (pid === audioPid && audioPid >= 0) {
      if (pusi) {
        appendPes();
        if (pos + 9 > offset + packetSize || data[pos] !== 0 || data[pos + 1] !== 0 || data[pos + 2] !== 1) continue;
        const headerLength = data[pos + 8];
        pos += 9 + headerLength;
      }
      if (pos < offset + packetSize) currentPes.push(data.slice(pos, offset + packetSize));
    }
  }
  appendPes();
  if (audioPid < 0) throw new Error("Aucune piste AAC ADTS (stream type 0x0F) trouvée dans les segments vidéo.");
  const elementary = concatBytes(pesParts);
  const frames = [];
  let cursor = 0;
  while (cursor + 7 <= elementary.length) {
    if (elementary[cursor] !== 0xff || (elementary[cursor + 1] & 0xf6) !== 0xf0) { cursor++; continue; }
    const protectionAbsent = elementary[cursor + 1] & 1;
    const headerLength = protectionAbsent ? 7 : 9;
    const frameLength = ((elementary[cursor + 3] & 3) << 11) |
      (elementary[cursor + 4] << 3) | ((elementary[cursor + 5] >> 5) & 7);
    if (frameLength < headerLength || cursor + frameLength > elementary.length) break;
    frames.push(elementary.slice(cursor, cursor + frameLength));
    cursor += frameLength;
  }
  if (!frames.length) throw new Error("La piste audio a été repérée, mais aucun frame AAC ADTS exploitable n’a été trouvé.");
  return new Blob(frames, { type: "audio/aac" });
}

function concatBytes(parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

async function downloadHls(url, filename, referrer, audioOnly = false) {
  if (hlsDownloadActive) throw new Error("Un téléchargement HLS est déjà en cours.");
  hlsDownloadActive = true;
  try {
    let playlistUrl = new URL(url);
    if (!["http:", "https:"].includes(playlistUrl.protocol)) throw new Error("Adresse de playlist non valide.");
    let signingContext = getHlsSigningContext(playlistUrl.href);
    let playlistResponse = await fetchHlsText(playlistUrl.href, referrer);
    playlistUrl = new URL(playlistResponse.url);
    let parsed = parseHlsPlaylist(playlistResponse.text, playlistUrl.href, signingContext);
    if (parsed.variants) {
      parsed.variants.sort((a, b) => b.bandwidth - a.bandwidth);
      playlistUrl = new URL(parsed.variants[0].url);
      signingContext = getHlsSigningContext(playlistUrl.href);
      playlistResponse = await fetchHlsText(playlistUrl.href, referrer);
      playlistUrl = new URL(playlistResponse.url);
      parsed = parseHlsPlaylist(playlistResponse.text, playlistUrl.href, signingContext);
      if (parsed.variants) throw new Error("Playlist HLS imbriquée non prise en charge.");
    }
    const chunks = [];
    const total = parsed.segments.length;
    for (let i = 0; i < total; i++) {
      const fetchOptions = { credentials: "include", cache: "no-store" };
      if (referrer && /^https?:\/\//i.test(referrer)) {
        fetchOptions.referrer = referrer;
        fetchOptions.referrerPolicy = "strict-origin-when-cross-origin";
      }
      const response = await fetch(parsed.segments[i], fetchOptions);
      if (!response.ok) throw new Error("Échec du segment " + (i + 1) + "/" + total + " (HTTP " + response.status + ").");
      chunks.push(await response.blob());
      if ((i + 1) % 10 === 0 || i + 1 === total) {
        chrome.runtime.sendMessage({
          type: "HLS_PROGRESS",
          current: i + 1,
          total
        }).catch(() => {});
      }
    }
    const transportStream = new Blob(chunks, { type: "video/mp2t" });
    if (!transportStream.size) throw new Error("Le fichier récupéré est vide.");
    const blob = audioOnly
      ? extractAacFromTransportStream(await transportStream.arrayBuffer())
      : transportStream;
    const blobUrl = URL.createObjectURL(blob);
    chrome.runtime.sendMessage({
      type: audioOnly ? "ENCODED_HLS_AUDIO" : "ENCODED_HLS",
      blobUrl,
      filename: filename || "formation"
    }).catch(() => {});
    return { ok: true, segments: total, bytes: blob.size, format: audioOnly ? "aac" : "ts" };
  } finally {
    hlsDownloadActive = false;
  }
}

function report(state, message) {
  chrome.runtime.sendMessage({
    type: "OFFSCREEN_STATUS",
    status: { state, message, filename: currentFilename, mode: currentMode }
  }).catch(() => {});
}

async function openTabStream(streamId, withVideo) {
  const audioConstraints = { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } };
  if (!withVideo) return navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
  const videoConstraints = { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } };
  return navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: videoConstraints });
}

async function startAudioCapture(streamId, initialState, filename) {
  if (audioContext) await cleanupAudio();
  currentMode = "audio";
  currentFilename = filename || "formation";
  mp3Chunks = [];
  stopping = false;
  stream = await openTabStream(streamId, false);

  audioContext = new AudioContext();
  await audioContext.resume();
  source = audioContext.createMediaStreamSource(stream);
  processor = audioContext.createScriptProcessor(4096, 2, 2);
  encoder = new Worker("encoder-worker.js");
  encoder.onmessage = event => {
    if (event.data.type === "chunk" && event.data.buffer?.byteLength) mp3Chunks.push(event.data.buffer);
    if (event.data.type === "done") finishAudioExport();
    if (event.data.type === "error") report("error", event.data.message || "Erreur pendant l’encodage MP3.");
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

  source.connect(audioContext.destination);
  silentMonitor = audioContext.createGain();
  silentMonitor.gain.value = 0;
  source.connect(processor);
  processor.connect(silentMonitor);
  silentMonitor.connect(audioContext.destination);
  recordingActive = !(initialState?.hasVideo && !initialState.playing);
  report(recordingActive ? "recording" : "paused", recordingActive ? "Enregistrement audio en cours." : "En attente de la lecture vidéo.");
}

function chooseVideoMimeType() {
  const candidates = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
  return candidates.find(type => MediaRecorder.isTypeSupported(type)) || "";
}

async function startVideoCapture(streamId, initialState, filename) {
  if (audioContext || videoRecorder) await cleanupVideo();
  currentMode = "video";
  currentFilename = filename || "formation";
  videoChunks = [];
  stopping = false;
  stream = await openTabStream(streamId, true);
  const audioTracks = stream.getAudioTracks();
  const videoTracks = stream.getVideoTracks();
  if (!videoTracks.length) throw new Error("Chrome n’a pas fourni l’image de cet onglet.");
  if (audioTracks.length) {
    audioContext = new AudioContext();
    await audioContext.resume();
    source = audioContext.createMediaStreamSource(new MediaStream(audioTracks));
    source.connect(audioContext.destination);
  }

  const mimeType = chooseVideoMimeType();
  videoRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  videoRecorder.ondataavailable = event => {
    if (event.data && event.data.size) videoChunks.push(event.data);
  };
  videoRecorder.onerror = event => report("error", event.error?.message || "Erreur pendant l’enregistrement vidéo.");
  videoRecorder.onstop = finishVideoExport;
  videoRecorder.start(1000);

  recordingActive = !(initialState?.hasVideo && !initialState.playing);
  if (!recordingActive && videoRecorder.state === "recording") videoRecorder.pause();
  report(recordingActive ? "recording" : "paused", recordingActive ? "Capture vidéo en cours." : "En attente de la lecture vidéo.");
}

async function finishAudioExport() {
  if (!stopping) return;
  stopping = false;
  const blob = new Blob(mp3Chunks, { type: "audio/mpeg" });
  mp3Chunks = [];
  await cleanupAudio();
  if (!blob.size) { report("idle", "Aucun son n’a été enregistré."); return; }
  const blobUrl = URL.createObjectURL(blob);
  chrome.runtime.sendMessage({ type: "ENCODED_AUDIO", blobUrl, filename: currentFilename }).catch(() => {});
}

async function finishVideoExport() {
  if (!stopping) return;
  stopping = false;
  const blob = new Blob(videoChunks, { type: videoRecorder?.mimeType || "video/webm" });
  videoChunks = [];
  await cleanupVideo();
  if (!blob.size) { report("idle", "Aucune vidéo n’a été enregistrée."); return; }
  const blobUrl = URL.createObjectURL(blob);
  chrome.runtime.sendMessage({ type: "ENCODED_VIDEO", blobUrl, filename: currentFilename }).catch(() => {});
}

async function stopCapture() {
  if (stopping) return;
  stopping = true;
  recordingActive = false;
  report("exporting", currentMode === "video" ? "Finalisation de la vidéo…" : "Finalisation du MP3…");
  if (currentMode === "video") {
    if (videoRecorder && videoRecorder.state !== "inactive") videoRecorder.stop();
    else {
      stopping = false;
      await cleanupVideo();
      report("idle", "Aucune vidéo à exporter.");
    }
  } else if (encoder) {
    encoder.postMessage({ type: "finish" });
  } else {
    stopping = false;
    await cleanupAudio();
    report("idle", "Aucun audio à exporter.");
  }
}

async function cleanupAudio() {
  recordingActive = false;
  if (processor) { processor.disconnect(); processor.onaudioprocess = null; processor = null; }
  if (source) { source.disconnect(); source = null; }
  if (silentMonitor) { silentMonitor.disconnect(); silentMonitor = null; }
  if (stream) { stream.getTracks().forEach(track => track.stop()); stream = null; }
  if (audioContext) { await audioContext.close().catch(() => {}); audioContext = null; }
  if (encoder) { encoder.terminate(); encoder = null; }
}

async function cleanupVideo() {
  recordingActive = false;
  if (source) { source.disconnect(); source = null; }
  if (stream) { stream.getTracks().forEach(track => track.stop()); stream = null; }
  if (audioContext) { await audioContext.close().catch(() => {}); audioContext = null; }
  videoRecorder = null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== "offscreen") return false;
  if (message.type === "DOWNLOAD_HLS" || message.type === "DOWNLOAD_HLS_AUDIO") {
    downloadHls(message.url, message.filename, message.referrer, message.type === "DOWNLOAD_HLS_AUDIO")
      .then(result => sendResponse(result))
      .catch(error => {
        report("error", error.message || "Échec de la récupération HLS.");
        sendResponse({ ok: false, error: error.message || String(error) });
      });
    return true;
  }
  if (message.type === "START_CAPTURE" || message.type === "START_VIDEO_CAPTURE") {
    const start = message.type === "START_VIDEO_CAPTURE" ? startVideoCapture : startAudioCapture;
    start(message.streamId, message.initialState, message.filename)
      .then(() => sendResponse({ ok: true }))
      .catch(async error => {
        await cleanupAudio();
        await cleanupVideo();
        report("error", error.message || "Impossible de démarrer la capture.");
        sendResponse({ ok: false, error: error.message || String(error) });
      });
    return true;
  }
  if (message.type === "VIDEO_STATE") {
    const state = message.state || {};
    if (state.ended) stopCapture();
    else if (state.hasVideo) {
      recordingActive = !!state.playing;
      if (currentMode === "video" && videoRecorder) {
        if (recordingActive && videoRecorder.state === "paused") videoRecorder.resume();
        if (!recordingActive && videoRecorder.state === "recording") videoRecorder.pause();
      }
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