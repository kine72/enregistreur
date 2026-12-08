(() => {
  // Un ancien content script peut survivre dans un onglet après le rechargement
  // de l'extension. Dans ce cas, son contexte Chrome n'est plus valide.
  let contextValid = true;
  const videos = new Set();

  function sendState() {
    if (!contextValid || !chrome.runtime?.id) return;
    const list = [...videos].filter(video => video.isConnected);
    const hasVideo = list.length > 0;
    const playing = list.some(video => !video.paused && !video.ended);
    const ended = hasVideo && list.every(video => video.ended);

    try {
      chrome.runtime.sendMessage({
        type: "VIDEO_STATE",
        state: { hasVideo, playing, ended }
      }).catch(() => {
        contextValid = false;
      });
    } catch (_) {
      contextValid = false;
    }
  }

  function watch(video) {
    if (!(video instanceof HTMLVideoElement) || videos.has(video)) return;
    videos.add(video);

    // Les événements sont capturés aussi lorsqu'ils viennent d'un lecteur
    // intégré dans un élément ou un conteneur imbriqué.
    ["play", "playing", "pause", "ended", "emptied", "waiting", "stalled"].forEach(name => {
      video.addEventListener(name, sendState, true);
    });
  }

  function scan(root = document) {
    if (root instanceof HTMLVideoElement) watch(root);
    if (root.querySelectorAll) root.querySelectorAll("video").forEach(watch);
  }

  scan();

  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) scan(node);
    }
    sendState();
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "GET_VIDEO_STATE") {
      scan();
      const list = [...videos].filter(video => video.isConnected);
      const hasVideo = list.length > 0;
      sendResponse({
        hasVideo,
        playing: list.some(video => !video.paused && !video.ended),
        ended: hasVideo && list.every(video => video.ended)
      });
    }
  });
})();