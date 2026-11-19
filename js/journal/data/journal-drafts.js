(function (root) {
  "use strict";
  const namespace = root.MentorJournalData = root.MentorJournalData || {};
  const PREFIX = "journal:draft:v1:";
  const ownerPattern = /^[a-z0-9-]{1,80}$/i;
  const idPattern = /^[a-z0-9][a-z0-9._:-]{0,159}$/i;
  const integer = (value) => Number.isSafeInteger(value) && value >= 0;
  const object = (value) => value && typeof value === "object" && !Array.isArray(value);
  function fail(message, code = "JOURNAL_DRAFT_INVALID") { const error = new Error(message); error.code = code; throw error; }
  function requireValue(condition, message) { if (!condition) fail(message); }
  function key(ownerId, journalId) {
    requireValue(typeof ownerId === "string" && ownerPattern.test(ownerId) && typeof journalId === "string" && idPattern.test(journalId), "Invalid draft owner or journal identity.");
    return `${PREFIX}${ownerId}:${journalId}`;
  }
  function parseKey(value, journalId) {
    requireValue(typeof value === "string" && value.startsWith(PREFIX), "Invalid draft namespace.");
    const boundary = value.indexOf(":", PREFIX.length), ownerId = value.slice(PREFIX.length, boundary), id = value.slice(boundary + 1);
    requireValue(boundary >= PREFIX.length && key(ownerId, id) === value && (journalId === undefined || id === journalId), "Draft key belongs to another journal.");
    return { ownerId, journalId: id };
  }
  function onlyKeys(value, keys) { requireValue(object(value) && Object.keys(value).every((name) => keys.includes(name)), "Unsupported draft properties."); }
  function validateRecord(record) {
    onlyKeys(record, ["key", "kind", "version", "ownerId", "journalId", "documentId", "baseEpoch", "baseRevision", "sequence", "document", "stagedMedia", "updatedAt", "quarantined"]);
    requireValue(record.key === key(record.ownerId, record.journalId) && record.kind === "journal-draft" && record.version === 1, "Invalid draft identity or version.");
    requireValue(integer(record.baseEpoch) && integer(record.baseRevision) && integer(record.sequence), "Invalid draft version counters.");
    requireValue(typeof record.updatedAt === "string" && Number.isFinite(Date.parse(record.updatedAt)) && (record.quarantined === undefined || typeof record.quarantined === "boolean"), "Invalid draft timestamp or quarantine flag.");
    const model = namespace.Model;
    model.validateDocument(record.document, record.journalId);
    requireValue(record.document.schemaVersion === 2 && record.documentId === record.document.id, "Recovery requires a rich document with matching identity.");
    requireValue(Array.isArray(record.stagedMedia), "Draft media must be a collection.");
    const references = new Set([...model.mediaReferences(record.document).map((item) => item.mediaId), ...record.document.positionedObjects.map((item) => item.mediaId)]), ids = new Set();
    record.stagedMedia.forEach((media) => {
      model.validateMediaRecord(media);
      requireValue(media.entityType === "journal" && media.entityId === record.journalId && media.journalId === record.journalId && references.has(media.id) && !ids.has(media.id), "Draft media must be uniquely owned and referenced.");
      ids.add(media.id);
    });
    return record;
  }
  function validateAck(ack, journalId) {
    onlyKeys(ack, ["key", "ownerId", "sequence"]);
    const parsed = parseKey(ack.key, journalId);
    requireValue(parsed.ownerId === ack.ownerId && integer(ack.sequence), "Invalid draft acknowledgement.");
    return ack;
  }
  function comparable(record) {
    const document = { ...record.document }; delete document.revision; delete document.updatedAt;
    const sorted = (value) => Array.isArray(value) ? value.map(sorted) : object(value) ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, sorted(value[name])])) : value;
    return JSON.stringify(sorted({ document, stagedMedia: record.stagedMedia.map(({ blob, ...metadata }) => metadata) }));
  }
  const mediaMetadata = ({ blob, ...record }) => JSON.stringify(Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b))));
  async function inspectMedia(records, cache = null) {
    await Promise.all(records.map(async (record) => {
      const fingerprint = JSON.stringify(Object.fromEntries(Object.entries(record).filter(([name]) => name !== "blob").sort(([a], [b]) => a.localeCompare(b))));
      const immutable = root.Blob && record.blob instanceof root.Blob;
      if (immutable && cache?.get(record.blob) === fingerprint) return;
      const inspected = record.kind === "attachment" ? await namespace.AttachmentPolicy.inspect(record.blob, record.filename)
        : record.kind === "image" ? await namespace.MediaPolicy.inspect(record.blob) : await namespace.AVPolicy.inspect(record.blob, record.kind);
      requireValue(Object.keys(inspected).every((name) => inspected[name] === record[name]), "Draft media bytes do not match their metadata.");
      if (immutable) cache?.set(record.blob, fingerprint);
    }));
  }
  function createDraftRepository(database) {
    const verified = new WeakMap();
    const idb = root.MentorIndexedDB, model = namespace.Model, coordination = idb?.CrossTabCoordinationService;
    if (!database?.table || !model || !coordination || !idb.TransactionHelper || !idb.MutationFreezeService) fail("Draft storage infrastructure is unavailable.", "JOURNAL_RUNTIME_UNAVAILABLE");
    async function transaction(mode, operation) {
      return coordination.withShared(`journal:drafts:${mode}`, async () => {
        const lease = mode === "rw" ? await idb.MutationFreezeService.beginMutation() : null;
        try {
          return await idb.TransactionHelper.run(database, mode, ["meta", "journals", "journalDocuments", "media"], async ({ table }) => {
            const epoch = await table("meta").get(coordination.EPOCH_KEY);
            if (mode === "rw") coordination.assertWritableEpoch(epoch);
            return operation(table, integer(epoch?.revision) ? epoch.revision : 0);
          });
        } finally { lease?.release(); }
      });
    }
    async function context(table, journalId) {
      return { journal: await table("journals").get(journalId), document: await table("journalDocuments").where("journalId").equals(journalId).first(), media: await table("media").where("[entityType+entityId]").equals(["journal", journalId]).toArray() };
    }
    function reason(record, current, epoch) {
      try {
        validateRecord(record);
        if (!current.journal || !current.document || current.document.id !== record.documentId || current.document.createdAt !== record.document.createdAt) return "invalid";
        const durable = new Map(current.media.map((item) => [item.id, item]));
        requireValue(record.stagedMedia.every((item) => !durable.has(item.id) || mediaMetadata(item) === mediaMetadata(durable.get(item.id))), "Draft media collides with different durable media.");
        model.validateStores({ journals: [current.journal], journalDocuments: [record.document], media: [...current.media, ...record.stagedMedia.filter((item) => !durable.has(item.id))] });
        if (record.quarantined) return "quarantined";
        if (record.baseEpoch !== epoch) return "stale-epoch";
        if (record.baseRevision !== current.document.revision) return "stale-revision";
        model.assertLegacyCaptureUnchanged(current.document, record.document);
        return null;
      } catch (_) { return "invalid"; }
    }
    async function read(value, journalId) {
      return transaction("r", async (table, epoch) => {
        const record = await table("meta").get(value);
        if (!record) fail("Draft no longer exists.", "JOURNAL_DRAFT_NOT_FOUND");
        const current = await context(table, journalId);
        return { record, reason: reason(record, current, epoch), durableIds: new Set(current.media.map((item) => item.id)) };
      });
    }
    return Object.freeze({
      async checkpoint(input) {
        onlyKeys(input, ["ownerId", "journalId", "documentId", "baseRevision", "sequence", "document", "stagedMedia"]);
        const candidate = { key: key(input.ownerId, input.journalId), kind: "journal-draft", version: 1, ...input,
          document: JSON.parse(JSON.stringify(input.document)), stagedMedia: (input.stagedMedia || []).map((item) => ({ ...item })), baseEpoch: 0, updatedAt: new Date().toISOString() };
        validateRecord(candidate);
        await inspectMedia(candidate.stagedMedia, verified);
        return transaction("rw", async (table, epoch) => {
          candidate.baseEpoch = epoch;
          const current = await context(table, candidate.journalId), status = reason(candidate, current, epoch);
          if ((status && status !== "stale-revision") || candidate.baseRevision > current.document.revision) fail(`Draft cannot checkpoint: ${status || "future-revision"}.`, status === "stale-revision" ? "JOURNAL_REVISION_CONFLICT" : "JOURNAL_DRAFT_INVALID");
          const previous = await table("meta").get(candidate.key);
          if (previous) {
            validateRecord(previous);
            if (previous.quarantined || previous.baseEpoch !== epoch || previous.documentId !== candidate.documentId) fail("A retained draft needs an explicit recovery decision.", "JOURNAL_DRAFT_CONFLICT");
            const upgrade = candidate.sequence === previous.sequence && candidate.baseRevision > previous.baseRevision && comparable(candidate) === comparable(previous);
            if (candidate.sequence <= previous.sequence && !upgrade) fail("A newer checkpoint already exists.", "JOURNAL_DRAFT_SEQUENCE_CONFLICT");
          }
          await table("meta").put(candidate);
          return candidate;
        });
      },
      async list(journalId) {
        key("validate", journalId);
        return transaction("r", async (table, epoch) => {
          const rows = await table("meta").where("key").startsWith(PREFIX).toArray(), current = await context(table, journalId), result = [];
          for (const row of rows) {
            let parsed; try { parsed = parseKey(row.key, journalId); } catch (_) { continue; }
            const status = reason(row, current, epoch);
            result.push({ key: row.key, ownerId: parsed.ownerId, sequence: integer(row.sequence) ? row.sequence : null, updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : null, compatible: status === null, reason: status });
          }
          return result;
        });
      },
      async load(value, journalId) {
        parseKey(value, journalId);
        const before = await read(value, journalId);
        if (before.reason === "invalid") fail("Stored draft failed validation.");
        try { await inspectMedia(before.record.stagedMedia); } catch (_) { fail("Stored draft media failed verification."); }
        // Re-read after asynchronous Blob work; no stale eligibility acknowledgement.
        const after = await read(value, journalId);
        if (after.reason === "invalid") fail("Stored draft failed validation.");
        if (before.record.sequence !== after.record.sequence || before.record.baseRevision !== after.record.baseRevision || before.record.baseEpoch !== after.record.baseEpoch || comparable(before.record) !== comparable(after.record)) fail("Draft changed while verifying media.", "JOURNAL_DRAFT_CONFLICT");
        // Return the verified Blob instances, never replacements read after hashing.
        return { record: { ...after.record, stagedMedia: before.record.stagedMedia.filter((item) => !after.durableIds.has(item.id)) }, compatible: after.reason === null, reason: after.reason };
      },
      async discard(value, journalId, expectedSequence) {
        parseKey(value, journalId);
        requireValue(integer(expectedSequence) || expectedSequence === null, "Discard requires the observed checkpoint sequence.");
        return transaction("rw", async (table) => {
          const record = await table("meta").get(value);
          if (!record) return false;
          if ((integer(record.sequence) ? record.sequence : null) !== expectedSequence) fail("Draft changed before discard.", "JOURNAL_DRAFT_SEQUENCE_CONFLICT");
          await table("meta").delete(value); return true;
        });
      }
    });
  }
  const DraftPolicy = Object.freeze({ PREFIX, key, parseKey, validateRecord, validateAck });
  namespace.DraftPolicy = DraftPolicy;
  namespace.createDraftRepository = createDraftRepository;
  if (typeof module === "object" && module.exports) module.exports = { DraftPolicy, createDraftRepository };
})(typeof window !== "undefined" ? window : globalThis);
