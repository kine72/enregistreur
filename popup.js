const $ = id => document.getElementById(id);
const audioButton = $("start-audio");
const videoButton = $("start-video");
const stopButton = $("stop");
const scanButton = $("scan-sources");
const sourceList = $("source-list");
const manualHlsButton = $("download-hls-manual");
const manualHlsAudioButton = $("download-hls-audio");
const rssLoadButton = $("load-rss");
const podcastList = $("podcast-list");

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
  scanButton.disabled = busy;
  manualHlsButton.disabled = busy;
  manualHlsAudioButton.disabled = busy;
  rssLoadButton.disabled = busy;
  stopButton.disabled = !["recording", "paused"].includes(state);
  stopButton.textContent = status.mode === "video" ? "Arrêter et enregistrer la vidéo" : "Arrêter et enregistrer le MP3";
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

function showSources(sources, sourceTab) {
  sourceList.replaceChildren();
  if (!sources.length) {
    const empty = document.createElement("p");
    empty.className = "source-empty";
    empty.textContent = "Aucune source directe détectée. Le lecteur utilise peut-être un flux segmenté ou une source masquée.";
    sourceList.append(empty);
    return;
  }
  for (const source of sources) {
    const item = document.createElement("div");
    item.className = "source-item";
    const info = document.createElement("div");
    info.className = "source-info";
    const name = document.createElement("strong");
    name.textContent = source.name;
    const type = document.createElement("small");
    type.textContent = source.kind === "file" ? "Fichier média direct" : source.kind === "hls" ? "Flux HLS détecté (.m3u8)" : "Flux DASH détecté (.mpd)";
    info.append(name, type);
    item.append(info);
    if (source.downloadable || source.kind === "hls") {
      const button = document.createElement("button");
      button.className = "download-source";
      button.textContent = source.kind === "hls" ? "Récupérer la vidéo" : "Télécharger";
      button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = source.kind === "hls" ? "Récupération…" : "Préparation…";
        try {
          const result = await chrome.runtime.sendMessage({
            type: source.kind === "hls" ? "DOWNLOAD_HLS_SOURCE" : "DOWNLOAD_MEDIA_SOURCE",
            url: source.url,
            referrer: sourceTab?.url,
            filename: source.name.replace(/\.m3u8$/i, "") || "formation"
          });
          if (!result?.ok) throw new Error(result?.error || "Téléchargement impossible.");
          button.textContent = "Lancé";
        } catch (error) {
          button.disabled = false;
          button.textContent = "Réessayer";
          $("error").textContent = error.message || String(error);
        }
      });
      item.append(button);
    } else {
      const note = document.createElement("small");
      note.className = "source-note";
      note.textContent = "Détection uniquement pour le moment";
      item.append(note);
    }
    sourceList.append(item);
  }
}

manualHlsButton.addEventListener("click", async () => {
  $("error").textContent = "";
  const rawUrl = $("hls-url").value.trim();
  let playlistUrl;
  try {
    playlistUrl = new URL(rawUrl);
    if (!["http:", "https:"].includes(playlistUrl.protocol) || !/\.m3u8$/i.test(playlistUrl.pathname)) {
      throw new Error("Colle une adresse HTTP(S) qui se termine par .m3u8.");
    }
  } catch (error) {
    $("error").textContent = error.message || "Adresse de playlist invalide.";
    return;
  }
  manualHlsButton.disabled = true;
  manualHlsButton.textContent = "Récupération en cours…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.runtime.sendMessage({
      type: "DOWNLOAD_HLS_SOURCE",
      url: playlistUrl.href,
      referrer: tab?.url,
      filename: $("filename").value.trim() || playlistUrl.pathname.split("/").pop().replace(/\.m3u8$/i, "") || "formation"
    });
    if (!result?.ok) throw new Error(result?.error || "Récupération HLS impossible.");
    manualHlsButton.textContent = "Téléchargement préparé";
  } catch (error) {
    $("error").textContent = error.message || String(error);
    manualHlsButton.disabled = false;
    manualHlsButton.textContent = "Réessayer";
  }
});


manualHlsAudioButton.addEventListener("click", async () => {
  $("error").textContent = "";
  const rawUrl = $("hls-url").value.trim();
  let playlistUrl;
  try {
    playlistUrl = new URL(rawUrl);
    if (!["http:", "https:"].includes(playlistUrl.protocol) || !/\.m3u8$/i.test(playlistUrl.pathname)) {
      throw new Error("Colle une adresse HTTP(S) qui se termine par .m3u8.");
    }
  } catch (error) {
    $("error").textContent = error.message || "Adresse de playlist invalide.";
    return;
  }
  manualHlsAudioButton.disabled = true;
  manualHlsAudioButton.textContent = "Extraction audio en cours…";
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const result = await chrome.runtime.sendMessage({
      type: "DOWNLOAD_HLS_AUDIO_SOURCE",
      url: playlistUrl.href,
      referrer: tab?.url,
      filename: $("filename").value.trim() || playlistUrl.pathname.split("/").pop().replace(/\.m3u8$/i, "") || "formation"
    });
    if (!result?.ok) throw new Error(result?.error || "Extraction audio impossible.");
    manualHlsAudioButton.textContent = "Audio extrait";
  } catch (error) {
    $("error").textContent = error.message || String(error);
    manualHlsAudioButton.disabled = false;
    manualHlsAudioButton.textContent = "Réessayer l’extraction audio";
  }
});

scanButton.addEventListener("click", async () => {
  $("error").textContent = "";
  sourceList.textContent = "Analyse des sources de la page…";
  scanButton.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("Aucun onglet actif.");
    const result = await chrome.tabs.sendMessage(tab.id, { type: "SCAN_MEDIA_SOURCES" });
    showSources(result?.sources || [], tab);
    if (result?.feeds?.length) {
      const feed = result.feeds[0];
      $("rss-url").value = feed.url;
      await loadPodcastFeed(feed.url, tab?.url || "");
    }
  } catch (error) {
    sourceList.textContent = "Impossible d’analyser cette page. Recharge l’onglet puis réessaie.";
    $("error").textContent = error.message || String(error);
  } finally {
    scanButton.disabled = false;
  }
});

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

function safeFilename(value) {
  return (value || "podcast").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 130) || "podcast";
}

function podcastExtension(url, mime = "") {
  const path = new URL(url).pathname.toLowerCase();
  const match = path.match(/\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac)(?:$)/);
  if (match) return match[1];
  if (/mpeg|mp3/i.test(mime)) return "mp3";
  if (/mp4|m4a/i.test(mime)) return "m4a";
  if (/aac/i.test(mime)) return "aac";
  if (/ogg|opus/i.test(mime)) return "ogg";
  if (/wav/i.test(mime)) return "wav";
  return "mp3";
}

function formatEpisodeDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("fr-FR");
}

async function loadPodcastFeed(rawUrl, pageReferrer = "") {
  $("error").textContent = "";
  podcastList.replaceChildren();
  const url = rawUrl.trim();
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
    if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error();
  } catch (_) {
    $("error").textContent = "Colle une adresse RSS valide en HTTP ou HTTPS.";
    return;
  }
  rssLoadButton.disabled = true;
  rssLoadButton.textContent = "Lecture du flux…";
  const loading = document.createElement("p");
  loading.className = "source-empty";
  loading.textContent = "Récupération du flux RSS…";
  podcastList.append(loading);
  try {
    const requestOptions = {
      credentials: "include",
      cache: "no-store",
      headers: { "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" }
    };
    if (pageReferrer && /^https?:\\/\\//i.test(pageReferrer)) {
      requestOptions.referrer = pageReferrer;
      requestOptions.referrerPolicy = "strict-origin-when-cross-origin";
    }
    const response = await fetch(parsedUrl.href, requestOptions);
    if (!response.ok) {
      if (response.status === 403) {
        throw new Error("HTTP 403 : l’hébergeur refuse l’accès au flux depuis Chrome. La requête inclut maintenant la page d’origine et les cookies disponibles, mais certains serveurs bloquent encore les accès externes. Essaie d’ouvrir le flux depuis le site du podcast, puis « Analyser les sources ». Si le refus persiste, envoie-moi l’adresse du flux RSS pour que j’identifie le type de protection.");
      }
      throw new Error("Le serveur a répondu HTTP " + response.status + ".");
    }
    const xmlText = await response.text();
    const xml = new DOMParser().parseFromString(xmlText, "application/xml");
    if (xml.querySelector("parsererror")) throw new Error("Le document reçu n’est pas un flux RSS/Atom XML valide.");
    const feedTitle = xml.querySelector("channel > title, feed > title");
    const items = [...xml.querySelectorAll("item, entry")];
    const episodes = items.map((item, index) => {
      const enclosure = item.querySelector("enclosure[url], link[rel='enclosure'][href]");
      const mediaContent = item.querySelector("content[url], content[url]");
      const audioUrl = enclosure?.getAttribute("url") || enclosure?.getAttribute("href") ||
        (mediaContent?.getAttribute("type") || "").startsWith("audio/") && mediaContent.getAttribute("url");
      if (!audioUrl) return null;
      let absoluteUrl;
      try { absoluteUrl = new URL(audioUrl, parsedUrl.href).href; } catch (_) { return null; }
      if (!/^https?:/i.test(absoluteUrl)) return null;
      const title = item.querySelector("title")?.textContent?.trim() || "Épisode " + (index + 1);
      const date = item.querySelector("pubDate, published, updated, date")?.textContent?.trim() || "";
      const duration = item.getElementsByTagNameNS("*", "duration")[0]?.textContent?.trim() || "";
      const mime = enclosure?.getAttribute("type") || mediaContent?.getAttribute("type") || "";
      return { title, date, duration, url: absoluteUrl, mime };
    }).filter(Boolean);
    if (!episodes.length) throw new Error("Aucun épisode avec fichier audio (balise enclosure) n’a été trouvé.");
    const heading = document.createElement("p");
    heading.className = "podcast-heading";
    heading.textContent = (feedTitle?.textContent?.trim() || "Podcast") + " · " + episodes.length + " épisode(s)";
    podcastList.replaceChildren(heading);
    episodes.slice(0, 60).forEach(episode => {
      const row = document.createElement("div");
      row.className = "episode-item";
      const details = document.createElement("div");
      details.className = "episode-info";
      const title = document.createElement("strong");
      title.textContent = episode.title;
      const meta = document.createElement("small");
      meta.textContent = [formatEpisodeDate(episode.date), episode.duration].filter(Boolean).join(" · ") || "Épisode audio";
      details.append(title, meta);
      const download = document.createElement("button");
      download.className = "episode-download";
      download.textContent = "Télécharger";
      download.addEventListener("click", async () => {
        download.disabled = true;
        download.textContent = "En cours…";
        try {
          const extension = podcastExtension(episode.url, episode.mime);
          const filename = safeFilename(episode.title) + "." + extension;
          await chrome.downloads.download({
            url: episode.url,
            filename: "Podcasts/" + filename,
            conflictAction: "uniquify",
            saveAs: true
          });
          download.textContent = "Lancé";
        } catch (error) {
          download.disabled = false;
          download.textContent = "Réessayer";
          $("error").textContent = "Téléchargement impossible : " + (error.message || error);
        }
      });
      row.append(details, download);
      podcastList.append(row);
    });
    if (episodes.length > 60) {
      const note = document.createElement("small");
      note.textContent = "Affichage limité aux 60 épisodes les plus récents du flux.";
      podcastList.append(note);
    }
  } catch (error) {
    podcastList.replaceChildren();
    $("error").textContent = error.message || "Impossible de lire ce flux RSS. Certains serveurs bloquent les requêtes externes.";
  } finally {
    rssLoadButton.disabled = false;
    rssLoadButton.textContent = "Recharger les épisodes";
  }
}

rssLoadButton.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  loadPodcastFeed($("rss-url").value, tab?.url || "");
});
