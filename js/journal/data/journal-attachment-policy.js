(function (root, factory) {
  "use strict";
  const policy = factory(root);
  if (typeof module === "object" && module.exports) module.exports = policy;
  (root.MentorJournalData = root.MentorJournalData || {}).AttachmentPolicy = policy;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";
  const LIMITS = Object.freeze({ maxFileBytes: 10 * 1024 * 1024, maxFilenameLength: 120 });
  const MIME_TYPES = Object.freeze(["application/pdf", "text/plain"]);
  const isId = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9._:-]{0,159}$/i.test(value);
  const requireValue = (condition, message) => { if (!condition) throw Object.assign(new Error(message), { code: "JOURNAL_ATTACHMENT_INVALID" }); };
  function sanitizeFilename(filename) {
    requireValue(typeof filename === "string", "Attachment filename is required.");
    let value = filename.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/[\\/:*?"<>|]/g, "-").trim().replace(/^[. ]+|[. ]+$/g, "");
    const extension = /\.[^.]+$/.exec(value)?.[0] || "";
    if (value.length > LIMITS.maxFilenameLength) value = value.slice(0, LIMITS.maxFilenameLength - Math.min(extension.length, 12)) + extension.slice(-12);
    requireValue(Boolean(value) && value.length <= LIMITS.maxFilenameLength, "Attachment filename is invalid.");
    return value;
  }
  function metadata(value) {
    requireValue(value && MIME_TYPES.includes(value.mimeType) && Number.isSafeInteger(value.byteSize) && value.byteSize > 0 && value.byteSize <= LIMITS.maxFileBytes, "Attachment MIME or size is invalid.");
    requireValue(value.filename === sanitizeFilename(value.filename) && (value.mimeType === "application/pdf" ? /\.pdf$/i : /\.txt$/i).test(value.filename), "Attachment filename extension does not match its MIME.");
  }
  function validateAttributes(attrs, options = {}) {
    requireValue(attrs && typeof attrs === "object" && !Array.isArray(attrs) && Object.keys(attrs).every((key) => ["id", "mediaId", "filename", "byteSize", "mimeType"].includes(key)), "Attachment attributes are invalid.");
    requireValue(((options.requireId === false && attrs.id == null) || isId(attrs.id)) && isId(attrs.mediaId), "Attachment identity is invalid.");
    metadata(attrs); return attrs;
  }
  function validateRecord(record) {
    requireValue(record && isId(record.id) && isId(record.journalId) && record.entityType === "journal" && record.entityId === record.journalId && record.kind === "attachment", "Attachment ownership is invalid.");
    metadata(record);
    requireValue(record.blob && typeof record.blob.slice === "function" && record.blob.type === record.mimeType && record.blob.size === record.byteSize && /^[a-f0-9]{64}$/i.test(record.sha256), "Attachment Blob metadata is invalid.");
    return record;
  }
  async function inspect(blob, filename, options = {}) {
    const result = { mimeType: blob?.type, byteSize: blob?.size, filename: sanitizeFilename(filename) };
    metadata(result);
    requireValue(blob && typeof blob.slice === "function", "A local attachment Blob is required.");
    let bytes;
    if (typeof blob.arrayBuffer === "function") bytes = new Uint8Array(await blob.arrayBuffer());
    else {
      const Constructor = options.FileReaderCtor || root.FileReader;
      requireValue(typeof Constructor === "function", "Attachment reading is unavailable.");
      bytes = await new Promise((resolve, reject) => {
        const reader = new Constructor(); reader.onload = () => resolve(new Uint8Array(reader.result));
        reader.onerror = reader.onabort = () => reject(Object.assign(new Error("Attachment read failed."), { code: "JOURNAL_ATTACHMENT_INVALID" }));
        reader.readAsArrayBuffer(blob);
      });
    }
    requireValue(bytes.byteLength === result.byteSize, "Attachment bytes changed during reading.");
    if (result.mimeType === "application/pdf") {
      const header = String.fromCharCode(...bytes.subarray(0, 16)), tail = String.fromCharCode(...bytes.subarray(Math.max(0, bytes.length - 1024)));
      requireValue(/^%PDF-[12]\.\d(?:\r|\n|\s)/.test(header) && /%%EOF\s*$/.test(tail), "PDF header or ending is invalid.");
    } else {
      let text;
      try { text = new (options.TextDecoderCtor || root.TextDecoder)("utf-8", { fatal: true }).decode(bytes); }
      catch (_) { requireValue(false, "Text attachment must use valid UTF-8."); }
      requireValue(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(text), "Text attachment contains unsupported control characters.");
    }
    const crypto = options.cryptoApi || root.crypto;
    requireValue(typeof crypto?.subtle?.digest === "function", "Attachment checksum is unavailable.");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return { ...result, sha256: Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("") };
  }
  return Object.freeze({ LIMITS, MIME_TYPES, sanitizeFilename, validateAttributes, validateRecord, inspect });
});
