(() => {
  const videos = new Set();

  function state() {
    const list = [...videos].filter(video => video.isConnected);
    const playing = list.some(video => !video.paused && !video.ended);
    return {
      hasVideo: list.length > 0,
      playing,
      ended: list.length > 0 && list.every(video => video.ended)
    };
  }

  function notify() {
    chrome.runtime.sendMessage({ type: "VIDEO_STATE", state: state() }).catch(() => {});
  }

  function watch(video) {
    if (!(video instanceof HTMLVideoElement) || videos.has(video)) return;
    videos.add(video);
    ["play", "playing", "pause", "ended", "emptied"].forEach(eventName => {
      video.addEventListener(eventName, notify);
    });
  }

  document.querySelectorAll("video").forEach(watch);

  const observer = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof HTMLVideoElement) watch(node);
        if (node.querySelectorAll) node.querySelectorAll("video").forEach(watch);
      }
    }
    notify();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "GET_VIDEO_STATE") {
      document.querySelectorAll("video").forEach(watch);
      sendResponse(state());
    }
  });
})();