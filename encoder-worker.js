importScripts("vendor/lame.min.js");

let mp3Encoder;
let channels = 2;

function toInt16(floatBuffer) {
  const output = new Int16Array(floatBuffer.length);
  for (let i = 0; i < floatBuffer.length; i++) {
    const sample = Math.max(-1, Math.min(1, floatBuffer[i]));
    output[i] = sample < 0 ? sample * 32768 : sample * 32767;
  }
  return output;
}

self.onmessage = event => {
  const data = event.data || {};
  try {
    if (data.type === "init") {
      mp3Encoder = new lamejs.Mp3Encoder(channels, data.sampleRate, 128);
      return;
    }
    if (data.type === "encode" && mp3Encoder) {
      const left = toInt16(data.left);
      const right = toInt16(data.right);
      const frameSize = 1152;
      for (let offset = 0; offset < left.length; offset += frameSize) {
        const leftFrame = left.subarray(offset, Math.min(offset + frameSize, left.length));
        const rightFrame = right.subarray(offset, Math.min(offset + frameSize, right.length));
        const encoded = mp3Encoder.encodeBuffer(leftFrame, rightFrame);
        if (encoded.length) {
          const buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
          self.postMessage({ type: "chunk", buffer }, [buffer]);
        }
      }
      return;
    }
    if (data.type === "finish" && mp3Encoder) {
      const tail = mp3Encoder.flush();
      if (tail.length) {
        const buffer = tail.buffer.slice(tail.byteOffset, tail.byteOffset + tail.byteLength);
        self.postMessage({ type: "chunk", buffer }, [buffer]);
      }
      mp3Encoder = null;
      self.postMessage({ type: "done" });
    }
  } catch (error) {
    self.postMessage({ type: "error", message: error.message || String(error) });
  }
};