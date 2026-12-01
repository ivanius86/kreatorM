(function (root, factory) {
  "use strict";
  const common = typeof module === "object" && module.exports;
  const policy = factory(root, common ? require("./journal-placement.js") : root.MentorJournalData?.Placement,
    common ? require("./journal-photo-frames.js") : root.MentorJournalData?.PhotoFrames);
  if (typeof module === "object" && module.exports) module.exports = policy;
  const namespace = root.MentorJournalData = root.MentorJournalData || {};
  namespace.MediaPolicy = policy;
})(typeof window !== "undefined" ? window : globalThis, function (root, placement, frames) {
  "use strict";
  const SYMBOLS = Object.freeze({ star: "✦", heart: "♡", leaf: "❧", sun: "☀", moon: "☾", flower: "❀" });
  const LIMITS = Object.freeze({ maxFileBytes: 10 * 1024 * 1024, maxBatchFiles: 8, maxBatchBytes: 40 * 1024 * 1024, maxPixels: 24000000, maxSide: 12000, maxCaptionLength: 200 });
  const MIME_TYPES = Object.freeze(["image/png", "image/jpeg", "image/webp"]);
  const isId = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9._:-]{0,159}$/i.test(value);
  function fail(message) { throw Object.assign(new Error(message), { code: "JOURNAL_MEDIA_INVALID" }); }
  function requireValue(condition, message) { if (!condition) fail(message); }
  function validateDimensions(width, height) {
    requireValue(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width <= LIMITS.maxSide && height <= LIMITS.maxSide && width * height <= LIMITS.maxPixels, "Image dimensions exceed the supported bounds.");
    return { width, height };
  }
  function validateCaption(caption) {
    requireValue(typeof caption === "string" && caption.length <= LIMITS.maxCaptionLength && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(caption), "Image caption is invalid.");
    return caption;
  }
  function validateImageAttributes(attrs, options = {}) {
    requireValue(attrs && typeof attrs === "object" && !Array.isArray(attrs) && Object.keys(attrs).every((key) => ["id", "mediaId", "caption", "intrinsicWidth", "intrinsicHeight", "placement", "frameKey"].includes(key)), "Image attributes contain unsupported properties.");
    requireValue(attrs.frameKey == null || frames?.has(attrs.frameKey), "Image frame is invalid.");
    requireValue((options.requireId === false && attrs.id == null) || isId(attrs.id), "Image node identity is invalid.");
    requireValue(isId(attrs.mediaId), "Image media reference is invalid.");
    validateCaption(attrs.caption);
    validateDimensions(attrs.intrinsicWidth, attrs.intrinsicHeight);
    if (attrs.placement != null) { requireValue(Boolean(placement), "Placement validation is unavailable."); placement.validate(attrs.placement); }
    return attrs;
  }
  function validateBlob(blob) {
    requireValue(blob && typeof blob === "object" && typeof blob.slice === "function" && Number.isSafeInteger(blob.size) && blob.size > 0 && blob.size <= LIMITS.maxFileBytes && MIME_TYPES.includes(blob.type), "Only supported local image files within the size limit are accepted.");
  }
  function validateBatch(blobs) {
    requireValue(Array.isArray(blobs) && blobs.length > 0 && blobs.length <= LIMITS.maxBatchFiles, "Image batch count is invalid.");
    blobs.forEach(validateBlob);
    requireValue(blobs.reduce((total, blob) => total + blob.size, 0) <= LIMITS.maxBatchBytes, "Image batch exceeds its size limit.");
    return blobs;
  }
  function validateRecord(record) {
    requireValue(record && isId(record.id) && isId(record.journalId) && record.entityType === "journal" && record.entityId === record.journalId && record.kind === "image", "Image record ownership is invalid.");
    validateBlob(record.blob);
    requireValue(record.mimeType === record.blob.type && record.byteSize === record.blob.size && /^[a-f0-9]{64}$/i.test(record.sha256), "Image record metadata does not match its Blob.");
    validateDimensions(record.width, record.height);
    return record;
  }
  async function readBlob(blob, options) {
    if (typeof blob.arrayBuffer === "function") return new Uint8Array(await blob.arrayBuffer());
    const Constructor = options.FileReaderCtor || root.FileReader;
    requireValue(typeof Constructor === "function", "Blob reading is unavailable.");
    return new Promise((resolve, reject) => {
      const reader = new Constructor();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.onerror = () => reject(Object.assign(new Error("Image file could not be read."), { code: "JOURNAL_MEDIA_INVALID" }));
      reader.onabort = reader.onerror;
      reader.readAsArrayBuffer(blob);
    });
  }
  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
    return (crc ^ 0xffffffff) >>> 0;
  }
  const ascii = (bytes, start, length) => String.fromCharCode(...bytes.subarray(start, start + length));
  function dimensions(bytes, mimeType) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (mimeType === "image/png") {
      requireValue(bytes.length >= 45 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte), "PNG signature is invalid.");
      let position = 8, width, height, imageData = false, ended = false;
      while (position + 12 <= bytes.length) {
        const length = view.getUint32(position), type = ascii(bytes, position + 4, 4), end = position + length + 12;
        requireValue(end <= bytes.length && crc32(bytes.subarray(position + 4, end - 4)) === view.getUint32(end - 4), "PNG chunk is invalid.");
        if (position === 8) requireValue(type === "IHDR" && length === 13, "PNG image header is missing.");
        if (type === "IHDR") {
          requireValue(position === 8 && length === 13 && [0, 2, 3, 4, 6].includes(bytes[position + 17]) && bytes[position + 18] === 0 && bytes[position + 19] === 0 && bytes[position + 20] <= 1, "PNG image header is invalid.");
          width = view.getUint32(position + 8); height = view.getUint32(position + 12);
          const depth = bytes[position + 16], color = bytes[position + 17];
          requireValue(({ 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] })[color].includes(depth), "PNG color depth is invalid.");
        }
        if (type === "IDAT") imageData = imageData || length > 0;
        if (type === "IEND") { requireValue(length === 0 && end === bytes.length, "PNG ending is invalid."); ended = true; break; }
        position = end;
      }
      requireValue(imageData && ended, "PNG image data is incomplete.");
      return validateDimensions(width, height);
    }
    if (mimeType === "image/jpeg") {
      requireValue(bytes.length >= 12 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9, "JPEG signature is invalid.");
      let position = 2, width, height, scanned = false;
      while (position + 4 <= bytes.length - 2) {
        requireValue(bytes[position++] === 0xff, "JPEG segment is invalid.");
        while (bytes[position] === 0xff) position++;
        const marker = bytes[position++];
        requireValue(marker !== 0 && marker !== 0xd8 && marker !== 0xd9, "JPEG marker is invalid.");
        if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        const length = view.getUint16(position);
        requireValue(length >= 2 && position + length <= bytes.length - 2, "JPEG segment is truncated.");
        if ([0xc0, 0xc1, 0xc2].includes(marker)) {
          requireValue(length >= 11 && bytes[position + 2] === 8 && length === 8 + 3 * bytes[position + 7], "JPEG frame header is invalid.");
          height = view.getUint16(position + 3); width = view.getUint16(position + 5);
        }
        if (marker === 0xda) { requireValue(width && height && length >= 6 && position + length < bytes.length - 2, "JPEG scan is invalid."); scanned = true; break; }
        position += length;
      }
      requireValue(scanned, "JPEG image data is incomplete.");
      return validateDimensions(width, height);
    }
    requireValue(bytes.length >= 26 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP" && view.getUint32(4, true) + 8 === bytes.length, "WebP signature is invalid.");
    let position = 12, width, height, declared = null;
    while (position + 8 <= bytes.length) {
      const type = ascii(bytes, position, 4), length = view.getUint32(position + 4, true), start = position + 8;
      requireValue(start + length <= bytes.length, "WebP chunk is truncated.");
      if (type === "VP8X") {
        requireValue(length === 10 && !(bytes[start] & 2), "Animated WebP is unsupported.");
        declared = [1 + bytes[start + 4] + (bytes[start + 5] << 8) + (bytes[start + 6] << 16), 1 + bytes[start + 7] + (bytes[start + 8] << 8) + (bytes[start + 9] << 16)];
      } else if (type === "VP8 ") {
        requireValue(length >= 10 && bytes[start + 3] === 0x9d && bytes[start + 4] === 1 && bytes[start + 5] === 0x2a && !(bytes[start] & 1), "WebP frame is invalid.");
        width = view.getUint16(start + 6, true) & 0x3fff; height = view.getUint16(start + 8, true) & 0x3fff;
      } else if (type === "VP8L") {
        requireValue(length >= 5 && bytes[start] === 0x2f && !(bytes[start + 4] & 0xe0), "WebP lossless frame is invalid.");
        const value = view.getUint32(start + 1, true); width = (value & 0x3fff) + 1; height = ((value >>> 14) & 0x3fff) + 1;
      }
      position = start + length + (length & 1);
    }
    requireValue(position === bytes.length && width && height && (!declared || declared[0] === width && declared[1] === height), "WebP image dimensions are invalid.");
    return validateDimensions(width, height);
  }
  async function inspect(blob, options = {}) {
    validateBlob(blob);
    const bytes = await readBlob(blob, options);
    requireValue(bytes.byteLength === blob.size, "Image bytes changed while reading.");
    const result = dimensions(bytes, blob.type);
    const crypto = options.cryptoApi || root.crypto;
    requireValue(typeof crypto?.subtle?.digest === "function", "Image checksum support is unavailable.");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return { mimeType: blob.type, ...result, byteSize: blob.size, sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("") };
  }
  return Object.freeze({ SYMBOLS, LIMITS, MIME_TYPES, inspect, validateRecord, validateCaption, validateDimensions, validateImageAttributes, validateBatch });
});
