(function (root, factory) {
  "use strict";
  const common = typeof module === "object" && module.exports;
  const policy = factory(root, common ? require("./journal-media-policy.js") : root.MentorJournalData?.MediaPolicy);
  if (common) module.exports = policy;
  (root.MentorJournalData = root.MentorJournalData || {}).AVPolicy = policy;
})(typeof window !== "undefined" ? window : globalThis, function (root, imagePolicy) {
  "use strict";
  const MIME_TYPES = Object.freeze({ audio: Object.freeze(["audio/wav", "audio/x-wav", "audio/mpeg", "audio/webm", "audio/mp4"]), video: Object.freeze(["video/mp4", "video/webm"]) });
  const LIMITS = Object.freeze({ maxAudioBytes: 25 * 1024 * 1024, maxVideoBytes: 100 * 1024 * 1024, maxAudioDuration: 600, maxVideoDuration: 300, maxRecordingDuration: 300, maxRecordingBytes: 25 * 1024 * 1024 });
  const isId = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9._:-]{0,159}$/i.test(value);
  const requireValue = (condition, message) => { if (!condition) throw Object.assign(new Error(message), { code: "JOURNAL_MEDIA_INVALID" }); };
  function validateDuration(kind, duration) {
    requireValue(["audio", "video"].includes(kind) && Number.isFinite(duration) && duration > 0 && duration <= (kind === "audio" ? LIMITS.maxAudioDuration : LIMITS.maxVideoDuration), "Media duration exceeds its supported bounds.");
    return duration;
  }
  function mimeBase(type) {
    requireValue(typeof type === "string" && /^(audio|video)\/[a-z0-9-]+(?:\s*;\s*codecs\s*=\s*[a-z0-9.,_ -]+)?$/i.test(type), "Media MIME type is invalid.");
    return type.split(";", 1)[0].trim().toLowerCase();
  }
  function validateBlob(blob, kind) {
    requireValue(Boolean(MIME_TYPES[kind]) && blob && typeof blob === "object" && typeof blob.slice === "function" && Number.isSafeInteger(blob.size) && blob.size > 0 && blob.size <= (kind === "audio" ? LIMITS.maxAudioBytes : LIMITS.maxVideoBytes), "Local media size or kind is invalid.");
    requireValue(MIME_TYPES[kind].includes(mimeBase(blob.type)), "Unsupported local media format.");
    return blob;
  }
  function validateAttributes(kind, attrs, options = {}) {
    const keys = ["id", "mediaId", "caption", "duration", "durationEstimated", "placement", ...(kind === "video" ? ["intrinsicWidth", "intrinsicHeight"] : [])];
    requireValue(Boolean(MIME_TYPES[kind]) && attrs && typeof attrs === "object" && !Array.isArray(attrs) && Object.keys(attrs).every((key) => keys.includes(key)), "Media attributes contain unsupported properties.");
    requireValue(((options.requireId === false && attrs.id == null) || isId(attrs.id)) && isId(attrs.mediaId), "Media identity is invalid.");
    imagePolicy.validateCaption(attrs.caption);
    validateDuration(kind, attrs.duration);
    requireValue(attrs.durationEstimated === undefined || typeof attrs.durationEstimated === "boolean", "Estimated duration flag is invalid.");
    if (kind === "video") imagePolicy.validateDimensions(attrs.intrinsicWidth, attrs.intrinsicHeight);
    if (attrs.placement != null) {
      const placement = typeof module === "object" && module.exports ? require("./journal-placement.js") : root.MentorJournalData?.Placement;
      requireValue(Boolean(placement), "Placement validation is unavailable."); placement.validate(attrs.placement);
    }
    return attrs;
  }
  function validateRecord(record) {
    requireValue(record && isId(record.id) && isId(record.journalId) && record.entityType === "journal" && record.entityId === record.journalId && Boolean(MIME_TYPES[record.kind]), "Media record ownership is invalid.");
    validateBlob(record.blob, record.kind);
    requireValue(record.mimeType === record.blob.type && record.byteSize === record.blob.size && /^[a-f0-9]{64}$/i.test(record.sha256), "Media Blob metadata is invalid.");
    validateDuration(record.kind, record.duration);
    requireValue(record.durationEstimated === undefined || typeof record.durationEstimated === "boolean", "Estimated duration flag is invalid.");
    if (record.kind === "video") imagePolicy.validateDimensions(record.width, record.height);
    return record;
  }
  const ascii = (bytes, start, count) => String.fromCharCode(...bytes.subarray(start, start + count));
  async function read(blob, options) {
    if (typeof blob.arrayBuffer === "function") return new Uint8Array(await blob.arrayBuffer());
    const Constructor = options.FileReaderCtor || root.FileReader;
    requireValue(typeof Constructor === "function", "Media reading is unavailable.");
    return new Promise((resolve, reject) => {
      const reader = new Constructor();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.onerror = reader.onabort = () => reject(Object.assign(new Error("Media could not be read."), { code: "JOURNAL_MEDIA_INVALID" }));
      reader.readAsArrayBuffer(blob);
    });
  }
  function inspectWav(bytes, view) {
    requireValue(bytes.length >= 44 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE" && view.getUint32(4, true) + 8 === bytes.length, "WAV container is invalid.");
    let position = 12, format = null, data = 0;
    while (position + 8 <= bytes.length) {
      const name = ascii(bytes, position, 4), size = view.getUint32(position + 4, true), at = position + 8;
      requireValue(at + size <= bytes.length, "WAV chunk is truncated.");
      if (name === "fmt ") {
        requireValue(size >= 16, "WAV format header is truncated.");
        format = { code: view.getUint16(at, true), channels: view.getUint16(at + 2, true), rate: view.getUint32(at + 4, true), bytesPerSecond: view.getUint32(at + 8, true), align: view.getUint16(at + 12, true), bits: view.getUint16(at + 14, true) };
        requireValue(format.channels > 0 && format.rate > 0 && format.bytesPerSecond > 0 && format.align > 0, "WAV format is invalid.");
        if (format.code === 1) requireValue([8, 16, 24, 32].includes(format.bits) && format.align === format.channels * format.bits / 8 && format.bytesPerSecond === format.rate * format.align, "WAV PCM format is invalid.");
      }
      if (name === "data") data += size;
      position = at + size + (size & 1);
    }
    requireValue(position === bytes.length && format && data > 0, "WAV audio data is missing.");
    validateDuration("audio", data / format.bytesPerSecond);
  }
  function inspectMp3(bytes, view) {
    let position = 0;
    if (ascii(bytes, 0, 3) === "ID3") {
      requireValue(bytes.length >= 10 && bytes[3] >= 2 && bytes[3] <= 4 && bytes.slice(6, 10).every((byte) => byte < 128), "MP3 ID3 header is invalid.");
      position = 10 + bytes.slice(6, 10).reduce((value, byte) => value * 128 + byte, 0) + ((bytes[5] & 16) && bytes[3] === 4 ? 10 : 0);
    }
    requireValue(position + 4 <= bytes.length && bytes[position] === 255 && (bytes[position + 1] & 224) === 224, "MP3 frame is missing.");
    const header = view.getUint32(position), version = (header >>> 19) & 3, layer = (header >>> 17) & 3, bitrate = (header >>> 12) & 15, rate = (header >>> 10) & 3;
    requireValue(version !== 1 && layer !== 0 && bitrate > 0 && bitrate < 15 && rate !== 3 && position + 5 < bytes.length, "MP3 frame header is invalid.");
  }
  function inspectWebm(bytes) {
    requireValue(bytes.length > 16 && [26, 69, 223, 163].every((value, index) => bytes[index] === value), "WebM EBML signature is invalid.");
    let found = false, segment = false;
    // Only inspect the bounded EBML header; codec/track decoding belongs to the browser probe.
    for (let i = 4; i < Math.min(bytes.length - 3, 4096); i++) {
      if (bytes[i] === 0x42 && bytes[i + 1] === 0x82 && bytes[i + 2] === 0x84 && ascii(bytes, i + 3, 4) === "webm") found = true;
      if (bytes[i] === 0x18 && bytes[i + 1] === 0x53 && bytes[i + 2] === 0x80 && bytes[i + 3] === 0x67) segment = true;
    }
    requireValue(found && segment, "WebM document type or segment is missing.");
  }
  function inspectMp4(bytes, view) {
    let position = 0, typeFound = false, metadata = false, data = false;
    while (position + 8 <= bytes.length) {
      let size = view.getUint32(position), header = 8;
      const type = ascii(bytes, position + 4, 4);
      if (size === 1) {
        requireValue(position + 16 <= bytes.length, "MP4 extended box is truncated.");
        size = view.getUint32(position + 8) * 4294967296 + view.getUint32(position + 12); header = 16;
      } else if (size === 0) size = bytes.length - position;
      requireValue(Number.isSafeInteger(size) && size >= header && position + size <= bytes.length, "MP4 box bounds are invalid.");
      if (type === "ftyp") { requireValue(size >= header + 8, "MP4 format box is invalid."); typeFound = true; }
      if (type === "moov" || type === "moof") metadata = size > header;
      if (type === "mdat") data = size > header;
      position += size;
    }
    requireValue(position === bytes.length && typeFound && metadata && data, "MP4 media boxes are incomplete.");
  }
  async function inspect(blob, kind, options = {}) {
    validateBlob(blob, kind);
    const bytes = await read(blob, options);
    requireValue(bytes.length === blob.size, "Media bytes changed while reading.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), mime = mimeBase(blob.type);
    if (mime.endsWith("/wav") || mime.endsWith("/x-wav")) inspectWav(bytes, view);
    else if (mime.endsWith("/mpeg")) inspectMp3(bytes, view);
    else if (mime.endsWith("/webm")) inspectWebm(bytes);
    else inspectMp4(bytes, view);
    const crypto = options.cryptoApi || root.crypto;
    requireValue(typeof crypto?.subtle?.digest === "function", "Media checksum support is unavailable.");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return { mimeType: blob.type, byteSize: blob.size, sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") };
  }
  return Object.freeze({ MIME_TYPES, LIMITS, inspect, validateRecord, validateAttributes, validateDuration, validateBlob });
});
