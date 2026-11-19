(function (root, factory) {
  "use strict";
  const Session = factory(root);
  if (typeof module === "object" && module.exports) module.exports = Session;
  else root.MentorJournalSession = Session;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const sameText = (a, b) => a.leftRaw === b.leftRaw && a.rightRaw === b.rightRaw;
  const failure = (code) => Object.assign(new Error(code), { code });
  const conflicts = new Set(["JOURNAL_REVISION_CONFLICT", "INDEXEDDB_EPOCH_MISMATCH"]);

  return class JournalSession {
    constructor(options = {}) {
      if (!options.repository || !options.model?.withPrototypeText || !options.model?.toPrototypeText) {
        throw failure("JOURNAL_SESSION_RUNTIME_UNAVAILABLE");
      }
      this.repository = options.repository;
      this.model = options.model;
      this.title = options.defaultTitle;
      this.onHydrate = options.onHydrate || (() => {});
      this.onHydrateDocument = options.onHydrateDocument || (() => {});
      this.richText = options.richText || null;
      this.richDocument = null;
      this.onChange = options.onChange || (() => {});
      this.setTimer = options.setTimer || root.setTimeout.bind(root);
      this.clearTimer = options.clearTimer || root.clearTimeout.bind(root);
      this.debounceMs = options.debounceMs ?? 300;
      this.status = "loading";
      this.ready = false;
      this.journalId = null;
      this.document = null;
      this.fields = { leftRaw: "", rightRaw: "" };
      this.version = this.savedVersion = 0;
      this.pending = null;
      this.timer = this.writing = this.loading = null;
      this.loadToken = 0;
      this.requestedId = null;
      this.errorCode = null;
      this.destroyed = false;
      this.readingAnchor = null;
      this.readingPending = new Map(); this.readingErrors = new Map();
      this.readingSequence = 0; this.readingTimer = this.readingWriting = null;
      this.mediaDrafts = new Map(); this.knownMediaIds = new Set();
      this.drafts = options.draftRepository || null;
      this.draftOwner = options.draftOwnerId || root.crypto?.randomUUID?.();
      this.draftKey = null; this.draftPending = this.draftWriting = this.commitBarrier = null;
      this.draftSequence = 0; this.draftBaseRevision = null; this.draftState = "idle"; this.draftError = null;
      this.recoveryCandidates = []; this.recoveryError = null; this.recovering = false; this.recoverySource = null;
    }

    getSnapshot() {
      return {
        status: this.status, ready: this.ready, journalId: this.journalId,
        revision: this.document?.revision ?? null,
        dirty: this.hasUnsavedChanges(), version: this.version, savedVersion: this.savedVersion,
        errorCode: this.errorCode, conflict: conflicts.has(this.errorCode),
        readingError: this.readingErrors.get(this.journalId) || null,
        draftState: this.draftState, draftError: this.draftError, recovering: this.recovering,
        recoveryError: this.recoveryError, recoveryCandidates: this.recoveryCandidates.map((item) => ({ ...item }))
      };
    }
    getPrototypeText() { return { ...this.fields }; }
    getDocumentContent() { return clone(this.richDocument || this.document); }
    getReadingAnchor() { return clone(this.readingAnchor); }
    getMediaContext() { return this.ready && !this.destroyed ? { journalId: this.journalId, documentId: this.document.id, token: this.loadToken } : null; }
    stageMedia(records, owner) {
      const current = this.getMediaContext();
      if (!current || !owner || ["journalId", "documentId", "token"].some((key) => current[key] !== owner[key])) throw failure("JOURNAL_MEDIA_CONTEXT_EXPIRED");
      const ids = new Set();
      const entries = records.map((record) => {
        this.model.validateMediaRecord(record);
        if (record.journalId !== current.journalId || this.mediaDrafts.has(record.id) || ids.has(record.id)) throw failure("JOURNAL_MEDIA_INVALID");
        ids.add(record.id);
        return Object.freeze({ ...owner, record: Object.freeze({ ...record }) });
      });
      entries.forEach((entry) => { this.mediaDrafts.set(entry.record.id, entry); this.knownMediaIds.add(entry.record.id); });
    }
    async getMedia(journalId, mediaId) {
      const draft = this.mediaDrafts.get(mediaId);
      if (draft?.journalId === journalId) return { ...draft.record };
      return this.repository.getMedia(journalId, mediaId);
    }
    queueReadingAnchor(anchor) {
      if (this.destroyed || !this.ready) return;
      this.model.validateReadingAnchor(anchor);
      if (JSON.stringify(anchor) === JSON.stringify(this.readingAnchor)) return;
      this.readingAnchor = clone(anchor);
      this.readingPending.set(this.journalId, { journalId: this.journalId, anchor: clone(anchor), sequence: ++this.readingSequence });
      if (this.readingTimer !== null) this.clearTimer(this.readingTimer);
      this.readingTimer = this.setTimer(() => { this.readingTimer = null; this.flushReadingAnchor(); }, 600);
    }
    flushReadingAnchor() {
      if (this.readingTimer !== null) this.clearTimer(this.readingTimer);
      this.readingTimer = null;
      if (this.destroyed) return Promise.resolve(false);
      if (this.readingWriting) return this.readingWriting;
      const operation = Promise.resolve().then(async () => {
        let success = true;
        // Each item retains its owner and sequence across every asynchronous step.
        for (const owner of [...this.readingPending.keys()]) {
          while (this.readingPending.has(owner) && !this.destroyed) {
            const item = this.readingPending.get(owner);
            try {
              if (owner === this.journalId && (this.hasUnsavedChanges() || this.writing)) await this.flush();
              await this.repository.saveReadingAnchor(item.journalId, item.anchor);
              if (this.readingPending.get(owner)?.sequence === item.sequence) this.readingPending.delete(owner);
              this.readingErrors.delete(owner);
            } catch (error) {
              this.readingErrors.set(owner, error?.code || error?.name || "JOURNAL_READING_SAVE_FAILED");
              success = false; break;
            }
          }
        }
        this.emit(); return success;
      });
      this.readingWriting = operation.finally(() => { this.readingWriting = null; });
      return this.readingWriting;
    }
    hasUnsavedChanges() { return this.version !== this.savedVersion || Boolean(this.pending); }
    emit() {
      if (this.destroyed) return;
      try { this.onChange(this.getSnapshot()); }
      catch (_) { root.console?.error?.("Journal save status could not be rendered."); }
    }
    clearPendingTimer() {
      if (this.timer !== null) this.clearTimer(this.timer);
      this.timer = null;
    }
    queueRecovery() {
      if (!this.drafts || !this.richDocument || !this.ready || this.destroyed || !this.hasUnsavedChanges()) return;
      this.draftPending = { journalId: this.journalId, documentId: this.document.id, sequence: this.version, document: clone(this.richDocument) };
      this.writeRecovery();
    }
    writeRecovery() {
      if (this.draftWriting || !this.draftPending || this.destroyed) return;
      const operation = Promise.resolve().then(async () => {
        while (this.draftPending && !this.destroyed) {
          const item = this.draftPending; this.draftPending = null;
          if (this.commitBarrier) await this.commitBarrier;
          if (this.destroyed || item.journalId !== this.journalId || item.documentId !== this.document.id) break;
          if (item.sequence === this.draftSequence && this.draftBaseRevision === this.document.revision) continue;
          const ids = [...new Set(this.model.mediaReferences(item.document).map((entry) => entry.mediaId))];
          const stagedMedia = ids.map((id) => this.mediaDrafts.get(id)?.record).filter(Boolean);
          this.draftState = "saving"; this.emit();
          try {
            const record = await this.drafts.checkpoint({ ownerId: this.draftOwner, journalId: item.journalId, documentId: item.documentId,
              baseRevision: this.document.revision, sequence: item.sequence,
              document: { ...item.document, revision: this.document.revision, updatedAt: this.document.updatedAt }, stagedMedia });
            this.draftKey = record.key; this.draftSequence = record.sequence;
            this.draftBaseRevision = record.baseRevision;
            this.draftState = "saved"; this.draftError = null;
          } catch (error) { this.draftState = "error"; this.draftError = error?.code || error?.name || "JOURNAL_DRAFT_SAVE_FAILED"; }
          this.emit();
        }
      });
      this.draftWriting = operation.finally(() => { this.draftWriting = null; if (this.draftPending && !this.destroyed) this.writeRecovery(); });
    }
    async flushRecovery() {
      this.writeRecovery();
      while (this.draftWriting) await this.draftWriting;
      return this.getSnapshot();
    }
    async checkpointDraft() { this.queueRecovery(); return this.flushRecovery(); }
    hasCurrentCheckpoint() { return Boolean(this.drafts && this.draftKey && this.draftState === "saved" && this.draftSequence === this.version); }
    async verifyCurrentCheckpoint() {
      if (!this.hasCurrentCheckpoint()) return false;
      const owner = this.getMediaContext(), version = this.version;
      const { record } = await this.drafts.load(this.draftKey, owner.journalId);
      return this.sameOwner(owner) && this.version === version && record.ownerId === this.draftOwner && record.sequence === version &&
        JSON.stringify([record.document.flow, record.document.positionedObjects]) === JSON.stringify([this.richDocument.flow, this.richDocument.positionedObjects]);
    }
    async refreshRecovery() {
      if (!this.drafts || !this.ready || this.destroyed) return [];
      const owner = this.getMediaContext();
      try {
        const items = await this.drafts.list(owner.journalId);
        if (!this.sameOwner(owner)) return [];
        this.recoveryCandidates = items.filter((item) => item.ownerId !== this.draftOwner);
        this.recoveryError = null;
      } catch (error) { if (this.sameOwner(owner)) this.recoveryError = error?.code || "JOURNAL_DRAFT_LOAD_FAILED"; }
      this.emit(); return this.recoveryCandidates;
    }
    sameOwner(owner) { const current = this.getMediaContext(); return Boolean(current && owner && ["journalId", "documentId", "token"].every((key) => current[key] === owner[key])); }
    async recoveryText(key, sequence) {
      if (!this.drafts || !this.ready) throw failure("JOURNAL_SESSION_NOT_READY");
      const owner = this.getMediaContext(), result = await this.drafts.load(key, owner.journalId);
      if (!this.sameOwner(owner) || result.record.sequence !== sequence) throw failure("JOURNAL_DRAFT_CONFLICT");
      return this.richText.plainText(result.record.document, { model: this.model });
    }
    async recoverDraft(key, sequence) {
      if (!this.drafts || !this.ready || this.destroyed || this.recovering || this.hasUnsavedChanges() || this.writing) return false;
      const owner = this.getMediaContext(), version = this.version;
      this.recovering = true; this.recoveryError = null; this.emit();
      try {
        const result = await this.drafts.load(key, owner.journalId);
        const current = await this.repository.loadJournal(owner.journalId);
        if (!this.sameOwner(owner) || this.version !== version || this.hasUnsavedChanges() || this.writing) throw failure("JOURNAL_DRAFT_CONFLICT");
        if (!result.compatible || result.record.sequence !== sequence || current.document.revision !== this.document.revision || result.record.baseRevision !== current.document.revision) throw failure("JOURNAL_DRAFT_STALE");
        this.model.assertLegacyCaptureUnchanged(current.document, result.record.document);
        const content = { ...clone(result.record.document), revision: this.document.revision, updatedAt: this.document.updatedAt };
        const previous = { content: this.richDocument, media: new Map(this.mediaDrafts), known: new Set(this.knownMediaIds), source: this.recoverySource };
        this.stageMedia(result.record.stagedMedia, owner);
        this.recoverySource = { key, ownerId: result.record.ownerId, sequence };
        this.richDocument = content;
        try { this.onHydrateDocument(clone(content), this.getSnapshot()); }
        catch (error) {
          this.richDocument = previous.content; this.mediaDrafts = previous.media; this.knownMediaIds = previous.known; this.recoverySource = previous.source;
          try { this.onHydrateDocument(clone(previous.content), this.getSnapshot()); } catch (_) {}
          throw error;
        }
        this.queuePending({ kind: "rich", content: clone(content) });
        this.recoveryCandidates = this.recoveryCandidates.filter((item) => item.key !== key);
        return true;
      } catch (error) { if (this.sameOwner(owner)) this.recoveryError = error?.code || "JOURNAL_DRAFT_LOAD_FAILED"; return false; }
      finally { this.recovering = false; this.emit(); }
    }
    async discardDraft(key, sequence) {
      if (!this.drafts || !this.ready || this.recovering) return false;
      const owner = this.getMediaContext();
      await this.drafts.discard(key, owner.journalId, sequence);
      if (this.sameOwner(owner)) await this.refreshRecovery();
      return true;
    }
    setError(error) {
      this.status = "error";
      this.errorCode = error?.code || error?.name || "JOURNAL_SAVE_FAILED";
      this.emit();
    }
    initialize() {
      if (this.ready) return Promise.resolve(true);
      return this.loading || this.open();
    }
    async open(journalId = null) {
      if (this.destroyed) throw failure("JOURNAL_SESSION_CLOSED");
      const token = ++this.loadToken;
      // A pending save keeps its original journal ID, even during a switch.
      if (this.hasUnsavedChanges() || this.writing) await this.flush();
      await this.flushReadingAnchor();
      if (token !== this.loadToken || this.destroyed) return false;
      this.requestedId = journalId;
      this.ready = false;
      this.status = "loading";
      this.errorCode = null;
      this.emit();
      const operation = Promise.resolve().then(async () => {
        await this.repository.initialize();
        const pair = journalId === null
          ? await this.repository.ensureDefault({ title: typeof this.title === "function" ? this.title() : this.title })
          : await this.repository.loadJournal(journalId);
        const richDocument = this.richText ? this.richText.toRichDocument(pair.document, { model: this.model }) : null;
        const fields = richDocument ? { leftRaw: "", rightRaw: "" } : this.model.toPrototypeText(pair.document);
        if (token !== this.loadToken || this.destroyed) return false;
        this.journalId = pair.journal.id;
        this.document = clone(pair.document);
        this.richDocument = richDocument;
        this.mediaDrafts.clear();
        this.knownMediaIds = new Set(this.model.mediaReferences(pair.document).map((item) => item.mediaId));
        this.readingAnchor = clone(this.readingPending.get(pair.journal.id)?.anchor || pair.journal.presentation?.readingAnchor || null);
        this.fields = { leftRaw: fields.leftRaw, rightRaw: fields.rightRaw };
        this.version = this.savedVersion = 0;
        this.pending = null;
        this.draftPending = null; this.draftKey = null; this.draftSequence = 0; this.draftBaseRevision = null; this.draftState = "idle"; this.draftError = null;
        this.recoveryCandidates = []; this.recoveryError = null; this.recoverySource = null;
        this.ready = true;
        this.status = "saved";
        this.errorCode = null;
        if (richDocument) this.onHydrateDocument(clone(richDocument), this.getSnapshot());
        else this.onHydrate(this.getPrototypeText(), this.getSnapshot());
        await this.refreshRecovery();
        if (token !== this.loadToken || this.destroyed) return false;
        this.emit();
        return true;
      }).catch((error) => {
        if (token !== this.loadToken || this.destroyed) return false;
        this.ready = false;
        this.setError(error);
        throw error;
      });
      this.loading = operation;
      return operation.finally(() => { if (this.loading === operation) this.loading = null; });
    }

    queuePrototypeText(values) {
      if (this.destroyed) throw failure("JOURNAL_SESSION_CLOSED");
      if (!this.ready) throw failure("JOURNAL_SESSION_NOT_READY");
      if (this.richText || this.document?.schemaVersion === 2) throw failure("JOURNAL_PROJECTION_UNAVAILABLE");
      if (typeof values?.leftRaw !== "string" || typeof values?.rightRaw !== "string") {
        throw failure("JOURNAL_TEXT_REQUIRED");
      }
      const fields = { leftRaw: values.leftRaw, rightRaw: values.rightRaw };
      if (sameText(fields, this.fields)) return this.getSnapshot();
      this.fields = fields;
      return this.queuePending({ kind: "prototype", fields: { ...fields } });
    }

    queueDocumentContent(content) {
      if (this.destroyed) throw failure("JOURNAL_SESSION_CLOSED");
      if (!this.ready || !this.richText) throw failure("JOURNAL_SESSION_NOT_READY");
      this.model.validateDocument(content, this.journalId);
      if (content.schemaVersion !== 2 || content.id !== this.document.id || content.createdAt !== this.document.createdAt) throw failure("JOURNAL_OWNERSHIP_MISMATCH");
      this.model.assertLegacyCaptureUnchanged(this.richDocument, content);
      this.model.mediaReferences(content).forEach((item) => {
        if (!this.knownMediaIds.has(item.mediaId)) throw failure("JOURNAL_MEDIA_NOT_STAGED");
      });
      if (JSON.stringify([content.flow, content.positionedObjects]) === JSON.stringify([this.richDocument.flow, this.richDocument.positionedObjects])) return this.getSnapshot();
      this.richDocument = clone(content);
      return this.queuePending({ kind: "rich", content: clone(content) });
    }

    queuePending(item) {
      this.pending = { ...item, version: ++this.version };
      this.queueRecovery();
      this.clearPendingTimer();
      if (!conflicts.has(this.errorCode)) {
        this.errorCode = null;
        this.status = this.writing ? "saving" : "dirty";
        this.timer = this.setTimer(() => {
          this.timer = null;
          this.flush().catch(() => {});
        }, this.debounceMs);
      }
      this.emit();
      return this.getSnapshot();
    }

    flush() {
      this.clearPendingTimer();
      if (this.destroyed) return Promise.reject(failure("JOURNAL_SESSION_CLOSED"));
      if (this.writing) return this.writing;
      if (!this.pending) return Promise.resolve(this.getSnapshot());
      if (!this.ready) return Promise.reject(failure("JOURNAL_SESSION_NOT_READY"));
      const operation = Promise.resolve().then(async () => {
        while (this.pending && !this.destroyed) {
          await this.flushRecovery();
          if (!this.pending || this.destroyed) break;
          const item = this.pending;
          this.pending = null;
          let releaseCommit;
          this.commitBarrier = new Promise((resolve) => { releaseCommit = resolve; });
          this.status = "saving";
          this.errorCode = null;
          this.emit();
          try {
            const next = item.kind === "rich"
              ? { ...clone(item.content), revision: this.document.revision, updatedAt: this.document.updatedAt }
              : this.model.withPrototypeText(this.document, item.fields);
            const owner = this.journalId;
            const entries = [...new Set(this.model.mediaReferences(next).map((item) => item.mediaId))]
              .map((id) => this.mediaDrafts.get(id)).filter(Boolean);
            if (entries.some((entry) => entry.journalId !== owner || entry.documentId !== next.id)) throw failure("JOURNAL_OWNERSHIP_MISMATCH");
            const draftAcks = [];
            if (this.draftKey && this.draftSequence <= item.version) draftAcks.push({ key: this.draftKey, ownerId: this.draftOwner, sequence: this.draftSequence });
            if (this.recoverySource) draftAcks.push(this.recoverySource);
            const saved = await this.repository.saveDocument(owner, next, {
              expectedRevision: this.document.revision, stagedMedia: entries.map((entry) => entry.record), draftAcks
            });
            if (this.destroyed) return this.getSnapshot();
            entries.forEach((entry) => { if (this.mediaDrafts.get(entry.record.id) === entry) this.mediaDrafts.delete(entry.record.id); });
            this.document = clone(saved);
            if (this.richDocument) this.richDocument.revision = saved.revision;
            this.savedVersion = item.version;
            this.recoverySource = null;
            if (this.hasUnsavedChanges()) this.queueRecovery();
            else { this.draftState = "idle"; this.draftSequence = 0; this.draftBaseRevision = null; this.draftKey = null; this.draftError = null; }
            this.status = this.hasUnsavedChanges() ? "saving" : "saved";
            this.emit();
          } catch (error) {
            if (!this.pending || this.pending.version < item.version) this.pending = item;
            this.queueRecovery();
            this.setError(error);
            throw error;
          } finally {
            this.commitBarrier = null; releaseCommit();
          }
        }
        return this.getSnapshot();
      });
      this.writing = operation.finally(() => {
        this.writing = null;
        if (!this.pending) this.clearPendingTimer();
      });
      return this.writing;
    }
    async retry() { if (!this.ready) return this.open(this.requestedId); const result = await this.flush(); await this.refreshRecovery(); return result; }
    destroy() {
      this.clearPendingTimer();
      if (this.readingTimer !== null) this.clearTimer(this.readingTimer);
      this.destroyed = true;
      this.mediaDrafts.clear(); this.knownMediaIds.clear();
      this.loadToken++;
      this.status = "closed";
    }
  };
});
