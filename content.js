(() => {
  let contextValid = true;
  const videos = new Set();

  function sendState() {
    if (!contextValid || !chrome.runtime?.id) return;
    const list = [...videos].filter(video => video.isConnected);
    const hasVideo = list.length > 0;
    const playing = list.some(video => !video.paused && !video.ended);
    const ended = hasVideo && list.every(video => video.ended);
    try {
      chrome.runtime.sendMessage({ type: "VIDEO_STATE", state: { hasVideo, playing, ended } }).catch(() => { contextValid = false; });
    } catch (_) { contextValid = false; }
  }

  function watch(video) {
    if (!(video instanceof HTMLVideoElement) || videos.has(video)) return;
    videos.add(video);
    ["play", "playing", "pause", "ended", "emptied", "waiting", "stalled"].forEach(name => video.addEventListener(name, sendState, true));
  }

  function scan(root = document) {
    if (root instanceof HTMLVideoElement) watch(root);
    if (root.querySelectorAll) root.querySelectorAll("video").forEach(watch);
  }

  function collectMediaSources() {
    scan();
    const found = new Map();
    const add = (rawUrl, source) => {
      if (!rawUrl || typeof rawUrl !== "string") return;
      let url;
      try { url = new URL(rawUrl, location.href); } catch (_) { return; }
      if (!["http:", "https:"].includes(url.protocol)) return;
      const path = url.pathname.toLowerCase();
      let kind = null;
      if (/\.(m3u8)$/.test(path)) kind = "hls";
      else if (/\.(mpd)$/.test(path)) kind = "dash";
      else if (/\.(mp4|m4v|webm|mov|mp3|m4a|aac|wav|ogg|oga|flac)$/.test(path)) kind = "file";
      if (!kind) return;
      const key = url.href;
      if (!found.has(key)) {
        let name = url.pathname.split("/").pop() || url.hostname;
        try { name = decodeURIComponent(name); } catch (_) {}
        found.set(key, {
          url: key,
          kind,
          name: name.slice(0, 100),
          source,
          downloadable: kind === "file"
        });
      }
    };

    document.querySelectorAll("video, audio").forEach(media => {
      add(media.currentSrc, "lecteur");
      add(media.src, "lecteur");
      media.querySelectorAll("source").forEach(source => add(source.src, "source HTML"));
    });

    try {
      performance.getEntriesByType("resource").forEach(entry => add(entry.name, "réseau de la page"));
    } catch (_) {}

    const feeds = new Map();
    document.querySelectorAll('link[rel~="alternate"][type*="rss"], link[rel~="alternate"][type*="atom"], link[type="application/rss+xml"], link[type="application/atom+xml"]').forEach(link => {
      try {
        const url = new URL(link.href, location.href);
        if (["http:", "https:"].includes(url.protocol)) feeds.set(url.href, { url: url.href, title: link.title || link.getAttribute("title") || "Flux RSS" });
      } catch (_) {}
    });
    document.querySelectorAll('a[href]').forEach(anchor => {
      if (/\\.(rss|xml)(?:$|[?#])/i.test(anchor.href)) {
        try {
          const url = new URL(anchor.href, location.href);
          if (["http:", "https:"].includes(url.protocol)) feeds.set(url.href, { url: url.href, title: anchor.textContent.trim() || "Flux RSS" });
        } catch (_) {}
      }
    });
    return { sources: [...found.values()].slice(0, 40), feeds: [...feeds.values()].slice(0, 10) };
  }

  scan();
  const observer = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) scan(node);
    sendState();
  });
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "GET_VIDEO_STATE") {
      scan();
      const list = [...videos].filter(video => video.isConnected);
      const hasVideo = list.length > 0;
      sendResponse({ hasVideo, playing: list.some(video => !video.paused && !video.ended), ended: hasVideo && list.every(video => video.ended) });
      return false;
    }
    if (message.type === "SCAN_MEDIA_SOURCES") {
      sendResponse(collectMediaSources());
      return false;
    }
  });
})();