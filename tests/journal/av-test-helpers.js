"use strict";
const policy = require("../../js/journal/data/journal-av-policy");
function wav() {
  const b = Buffer.alloc(16044); b.write("RIFF"); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(16000, 40);
  return new Blob([b], { type: "audio/wav" });
}
// Structural container fixtures; actual codecs/playback are left to browser acceptance.
const webm = Buffer.from([26,69,223,163,135,66,130,132,119,101,98,109,24,83,128,103,255,0]);
function video() { const box = (name, data) => { const b = Buffer.alloc(data.length + 8); b.writeUInt32BE(b.length); b.write(name, 4); data.copy(b, 8); return b; }; return new Blob([box("ftyp", Buffer.from("isom\0\0\0\0")), box("moov", Buffer.from([0])), box("mdat", Buffer.from([1]))], { type: "video/mp4" }); }
async function record(journalId, kind = "audio", id = "av-media") {
  const blob = kind === "audio" ? wav() : video();
  return { id, kind, entityType: "journal", entityId: journalId, journalId, blob, ...await policy.inspect(blob, kind), duration: 1, durationEstimated: false, ...(kind === "video" ? { width: 640, height: 360 } : {}) };
}
function setupMedia(w, options = {}) {
  w.Blob = Blob;
  w.HTMLMediaElement.prototype.canPlayType = () => "probably";
  w.HTMLMediaElement.prototype.pause = function () { Object.defineProperty(this, "paused", { configurable: true, value: true }); this.dispatchEvent(new w.Event("pause")); };
  w.HTMLMediaElement.prototype.play = function () { Object.defineProperty(this, "paused", { configurable: true, value: false }); this.dispatchEvent(new w.Event("play")); return Promise.resolve(); };
  w.HTMLMediaElement.prototype.load = function () {
    const src = this.getAttribute("src"); if (!src) return;
    const element = this;
    const ready = () => {
      if (element.getAttribute("src") !== src) return;
      Object.defineProperty(element, "duration", { configurable: true, value: options.duration ?? 1 });
      const video = element.tagName === "VIDEO" && element.dataset.journalProbeKind !== "audio";
      Object.defineProperty(element, "videoWidth", { configurable: true, value: video ? 640 : 0 });
      Object.defineProperty(element, "videoHeight", { configurable: true, value: video ? 360 : 0 });
      element.dispatchEvent(new w.Event("loadedmetadata"));
    };
    if (element.dataset.journalProbeKind && options.onProbe) options.onProbe(element, ready); else queueMicrotask(ready);
  };
  return w;
}
function microphone(w, options = {}) {
  const streams = [], recorders = [];
  const makeStream = () => { const track = { stopped: false, stop() { this.stopped = true; } }; const stream = { track, getTracks: () => [track] }; streams.push(stream); return stream; };
  Object.defineProperty(w.navigator, "mediaDevices", { configurable: true, value: { getUserMedia: options.permission || (async () => makeStream()) } });
  w.MediaRecorder = class {
    static isTypeSupported(type) { return type.startsWith("audio/webm"); }
    constructor(stream, config) { this.stream = stream; this.mimeType = config.mimeType; this.state = "inactive"; recorders.push(this); }
    start() { this.state = "recording"; }
    stop() { if (this.state === "inactive") return; this.state = "inactive"; queueMicrotask(() => { this.ondataavailable?.({ data: new Blob([webm], { type: this.mimeType }) }); this.onstop?.(); }); }
  };
  return { streams, recorders, makeStream };
}
module.exports = { wav, video, webm, record, setupMedia, microphone };
