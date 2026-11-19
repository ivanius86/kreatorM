(function (root) {
  "use strict";
  const failure = (code) => Object.assign(new Error(code), { code });
  async function decode(blob) {
    if (typeof root.createImageBitmap === "function") {
      let bitmap;
      try { bitmap = await root.createImageBitmap(blob); return { width: bitmap.width, height: bitmap.height }; }
      finally { bitmap?.close?.(); }
    }
    const url = root.URL.createObjectURL(blob), image = new root.Image();
    try {
      return await new Promise((resolve, reject) => {
        const timer = root.setTimeout(() => reject(failure("JOURNAL_IMAGE_DECODE_FAILED")), 15000);
        image.onload = () => { root.clearTimeout(timer); resolve({ width: image.naturalWidth, height: image.naturalHeight }); };
        image.onerror = () => { root.clearTimeout(timer); reject(failure("JOURNAL_IMAGE_DECODE_FAILED")); };
        image.src = url;
      });
    } finally { image.onload = image.onerror = null; root.URL.revokeObjectURL(url); }
  }
  async function prepare(files, options) {
    const policy = root.MentorJournalData.MediaPolicy, blobs = Array.from(files);
    policy.validateBatch(blobs);
    const assertCurrent = () => { if (!options.isCurrent()) throw failure("JOURNAL_MEDIA_CONTEXT_EXPIRED"); };
    const records = [];
    // Whole batch is prepared before the caller stages anything or changes PM.
    for (const blob of blobs) {
      assertCurrent();
      const info = await policy.inspect(blob); assertCurrent();
      let decoded;
      try { decoded = await (options.decode || decode)(blob); }
      catch (_) { assertCurrent(); throw failure("JOURNAL_IMAGE_DECODE_FAILED"); }
      assertCurrent(); policy.validateDimensions(decoded.width, decoded.height);
      const matching = decoded.width === info.width && decoded.height === info.height;
      const rotated = decoded.width === info.height && decoded.height === info.width;
      if (!matching && !rotated) throw failure("JOURNAL_IMAGE_DECODE_FAILED");
      const record = Object.freeze({ id: `journal-media-${root.crypto.randomUUID()}`, entityType: "journal",
        entityId: options.journalId, journalId: options.journalId, kind: "image", ...info, blob, createdAt: new Date().toISOString() });
      policy.validateRecord(record); records.push(record);
    }
    assertCurrent(); return records;
  }
  root.MentorJournalImagePreparer = Object.freeze({ prepare });
})(window);
