(function (root) {
  "use strict";
  const namespace = root.MentorJournalData = root.MentorJournalData || {};
  const DEFAULT_ID = "journal-default";
  const clone = (value) => JSON.parse(JSON.stringify(value));
  function error(code, message) {
    const value = new Error(message);
    value.code = code;
    return value;
  }
  function createRepository(database, options = {}) {
    const idb = root.MentorIndexedDB;
    const model = namespace.Model;
    if (!database?.table || !model || !root.MentorRepositoryContract || !idb?.TransactionHelper || !idb.CrossTabCoordinationService || !idb.MutationFreezeService) {
      throw error("JOURNAL_RUNTIME_UNAVAILABLE", "Journal storage infrastructure is unavailable.");
    }
    const coordination = idb.CrossTabCoordinationService;
    const controller = root.MentorRepositoryContract.createController({ journals: [], journalDocuments: [] });
    let hydrated = false;
    const now = options.now || (() => new Date().toISOString());
    const createId = options.createId || (() => `journal-${root.crypto.randomUUID()}`);
    const stores = ["journals", "journalDocuments", "media", "meta"];
    function requireHydrated() {
      if (!hydrated) throw error("REPOSITORY_NOT_READY", "Journal must hydrate successfully before use.");
      controller.requireReady();
    }

    async function transaction(mode, operation, initialize = false) {
      return coordination.withShared(`journal:${mode}`, async () => {
        const lease = mode === "rw" ? await idb.MutationFreezeService.beginMutation() : null;
        try {
          return await idb.TransactionHelper.run(database, mode, stores, async ({ table }) => {
            const epoch = await table("meta").get(coordination.EPOCH_KEY);
            if (initialize && coordination.getState().hydratedEpoch === null) coordination.rememberHydratedEpoch(epoch || 0);
            else coordination.assertWritableEpoch(epoch);
            return operation(table);
          });
        } finally { lease?.release(); }
      });
    }
    async function readPair(table, journalId) {
      const journal = await table("journals").get(journalId);
      if (!journal) throw error("JOURNAL_NOT_FOUND", "Journal was not found.");
      const document = await table("journalDocuments").where("journalId").equals(journalId).first();
      if (!document) throw error("DATA_RECOVERY_REQUIRED", "Journal document is missing.");
      try {
        const media = await table("media").where("[entityType+entityId]").equals(["journal", journalId]).toArray();
        model.validateStores({ journals: [journal], journalDocuments: [document], media });
      } catch (reason) {
        throw error("DATA_RECOVERY_REQUIRED", "Stored Journal data failed validation.");
      }
      return { journal, document };
    }
    function updateSnapshot(snapshot, pair) {
      return {
        journals: [...snapshot.journals.filter((item) => item.id !== pair.journal.id), pair.journal],
        journalDocuments: [...snapshot.journalDocuments.filter((item) => item.journalId !== pair.journal.id), pair.document]
      };
    }
    function createPair(journalId, input) {
      const timestamp = now();
      const journal = {
        id: journalId,
        schemaVersion: 1,
        title: input.title,
        description: input.description ?? "",
        categoryId: input.categoryId ?? null,
        coverConfig: input.coverConfig || { assetSet: "knjigice" },
        createdAt: timestamp,
        updatedAt: timestamp
      };
      model.validateJournal(journal);
      return { journal, document: model.createDocument(journalId, { now: timestamp }) };
    }
    async function create(input, journalId, allowExisting) {
      requireHydrated();
      const candidate = clone(input || {});
      let pair;
      await controller.mutate(async (snapshot) => {
        pair = await transaction("rw", async (table) => {
          const existing = await table("journals").get(journalId);
          if (existing) {
            if (allowExisting) return readPair(table, journalId);
            throw error("JOURNAL_ALREADY_EXISTS", "Journal identity already exists.");
          }
          if (await table("journalDocuments").where("journalId").equals(journalId).count()) {
            throw error("DATA_RECOVERY_REQUIRED", "An orphan Journal document requires recovery.");
          }
          const result = createPair(journalId, candidate);
          await table("journals").add(result.journal);
          await table("journalDocuments").add(result.document);
          return result;
        });
        return updateSnapshot(snapshot, pair);
      });
      return clone(pair);
    }
    return Object.freeze({
      storageKind: "indexeddb",
      initialize() {
        return controller.initialize(async () => transaction("r", async (table) => {
          const snapshot = {
            journals: await table("journals").toArray(),
            journalDocuments: await table("journalDocuments").toArray()
          };
          try { model.validateStores({ ...snapshot, media: await table("media").toArray() }); }
          catch (reason) { throw error("DATA_RECOVERY_REQUIRED", "Stored Journal data failed validation."); }
          return snapshot;
        }, true)).then(() => { hydrated = true; });
      },
      isReady: () => hydrated && controller.isReady(),
      getState: () => controller.getState(),
      getError: () => controller.getError(),
      getSnapshot: () => { requireHydrated(); return controller.getSnapshot(); },
      subscribe: controller.subscribe,
      ensureDefault: (input = {}) => create(input, DEFAULT_ID, true),
      createJournal(input = {}) {
        const journalId = input.id || createId();
        if (journalId === DEFAULT_ID) return Promise.reject(error("JOURNAL_DEFAULT_ID_RESERVED", "Default identity is reserved for initialization."));
        return create(input, journalId, false);
      },
      async loadJournal(journalId) {
        requireHydrated();
        return clone(await transaction("r", (table) => readPair(table, journalId)));
      },
      async getMedia(journalId, mediaId) {
        requireHydrated();
        return transaction("r", async (table) => {
          if (!await table("journals").get(journalId)) throw error("JOURNAL_NOT_FOUND", "Journal was not found.");
          const record = await table("media").get(mediaId);
          if (!record || record.entityType !== "journal" || record.entityId !== journalId || record.journalId !== journalId) throw error("JOURNAL_MEDIA_NOT_FOUND", "Image is unavailable for this journal.");
          model.validateMediaRecord(record);
          return { ...record };
        });
      },
      async saveReadingAnchor(journalId, anchor) {
        requireHydrated();
        model.validateReadingAnchor(anchor);
        const candidate = clone(anchor);
        let pair;
        await controller.mutate(async (snapshot) => {
          pair = await transaction("rw", async (table) => {
            const current = await readPair(table, journalId);
            if (current.journal.presentation != null && (typeof current.journal.presentation !== "object" || Array.isArray(current.journal.presentation))) throw error("JOURNAL_PRESENTATION_UNSUPPORTED", "Existing presentation must be preserved without reinterpretation.");
            const journal = { ...current.journal, presentation: { ...current.journal.presentation, readingAnchor: candidate } };
            model.validateJournal(journal);
            await table("journals").put(journal);
            return { journal, document: current.document };
          });
          return updateSnapshot(snapshot, pair);
        });
        return clone(pair.journal);
      },
      async saveDocument(journalId, document, saveOptions = {}) {
        requireHydrated();
        model.validateDocument(document, journalId);
        const next = clone(document);
        model.validateDocument(next, journalId);
        const expectedRevision = saveOptions.expectedRevision;
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
          throw error("JOURNAL_EXPECTED_REVISION_REQUIRED", "Saving requires the expected durable revision.");
        }
        const draftAcks = saveOptions.draftAcks ?? [];
        if (!Array.isArray(draftAcks) || (draftAcks.length && !namespace.DraftPolicy)) throw error("JOURNAL_DRAFT_INVALID", "Draft acknowledgements require the recovery policy.");
        const acknowledgements = draftAcks.map((ack) => {
          const candidate = { ...ack };
          namespace.DraftPolicy.validateAck(candidate, journalId);
          return candidate;
        });
        const staged = saveOptions.stagedMedia ?? [];
        if (!Array.isArray(staged)) throw error("JOURNAL_MEDIA_INVALID", "Staged media must be a collection.");
        const references = new Set(model.mediaReferences(next).map((item) => item.mediaId));
        const stagedIds = new Set();
        const candidates = staged.map((record) => {
          const value = Object.freeze({ ...record });
          model.validateMediaRecord(value);
          if (value.journalId !== journalId || !references.has(value.id) || stagedIds.has(value.id)) throw error("JOURNAL_MEDIA_INVALID", "Staged media must be uniquely owned and referenced.");
          stagedIds.add(value.id); return value;
        });
        // Blob reads, signatures and checksums must finish before entering IDB.
        await Promise.all(candidates.map(async (record) => {
          const inspected = record.kind === "attachment" ? await namespace.AttachmentPolicy.inspect(record.blob, record.filename)
            : record.kind === "image" ? await namespace.MediaPolicy.inspect(record.blob) : await namespace.AVPolicy.inspect(record.blob, record.kind);
          if (Object.keys(inspected).some((key) => inspected[key] !== record[key])) throw error("JOURNAL_MEDIA_INVALID", "Media bytes do not match their immutable metadata.");
        }));
        let pair;
        await controller.mutate(async (snapshot) => {
          pair = await transaction("rw", async (table) => {
            const current = await readPair(table, journalId);
            if (model.assertLegacyCaptureUnchanged) model.assertLegacyCaptureUnchanged(current.document, next);
            if (next.id !== current.document.id || next.createdAt !== current.document.createdAt) {
              throw error("JOURNAL_OWNERSHIP_MISMATCH", "Document identity cannot be replaced.");
            }
            if (current.document.revision !== expectedRevision) {
              throw error("JOURNAL_REVISION_CONFLICT", "Journal has a newer durable revision.");
            }
            for (const record of candidates) {
              if (await table("media").get(record.id)) throw error("JOURNAL_MEDIA_COLLISION", "Existing media cannot be replaced.");
              await table("media").add(record);
            }
            const timestamp = now();
            const saved = { ...next, revision: current.document.revision + 1, updatedAt: timestamp };
            const journal = { ...current.journal, updatedAt: timestamp };
            const media = await table("media").where("[entityType+entityId]").equals(["journal", journalId]).toArray();
            model.validateStores({ journals: [journal], journalDocuments: [saved], media });
            await table("journalDocuments").put(saved);
            await table("journals").put(journal);
            const epoch = await table("meta").get(coordination.EPOCH_KEY);
            for (const ack of acknowledgements) {
              const draft = await table("meta").get(ack.key);
              if (draft?.key === ack.key && draft.kind === "journal-draft" && draft.version === 1 && draft.ownerId === ack.ownerId && draft.journalId === journalId && draft.documentId === saved.id && draft.sequence === ack.sequence && draft.baseRevision === expectedRevision && draft.baseEpoch === (epoch?.revision ?? 0) && !draft.quarantined) {
                await table("meta").delete(ack.key);
              }
            }
            return { journal, document: saved };
          });
          return updateSnapshot(snapshot, pair);
        });
        return clone(pair.document);
      }
    });
  }
  namespace.DEFAULT_ID = DEFAULT_ID;
  namespace.createRepository = createRepository;
})(typeof window !== "undefined" ? window : globalThis);
