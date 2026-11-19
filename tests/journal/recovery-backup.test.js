"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { fixture, options } = require("./journal-test-helpers"), Session = require("../../js/journal/services/journal-session.service"), pm = require("../../js/journal/richtext");
function session(t, c, repo = c.repo) {
  const value = new Session({ repository: repo, model: c.model, richText: pm, draftRepository: c.root.MentorJournalData.createDraftRepository(c.database), draftOwnerId: "backup-tab", defaultTitle: "Backup", setTimer: () => 1, clearTimer() {} });
  t.after(() => value.destroy()); return value;
}
function text(value, content) { const document = value.getDocumentContent(); document.flow[0].content = [{ type: "text", text: content }]; value.queueDocumentContent(document); }
test("global export awaits the mounted Journal before freeze, so its ZIP contains the latest canonical document", async (t) => {
  const c = await fixture(t), value = session(t, c); await value.initialize(); text(value, "latest before backup");
  c.root.MentorData = { database: c.database }; let calls = 0;
  c.root.MentorJournalBookPrototype = { async prepareBackup() { calls++; assert.equal(c.idb.MutationFreezeService.getState().frozen, false); await value.flush(); return { canonicalSaved: true, recoveryIncluded: false }; } };
  const artifact = await c.root.MentorIndexedDbAdmin.exportBackup({ ...options, download: false });
  assert.equal(calls, 1); assert.equal(artifact.journal.canonicalSaved, true);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(artifact.bytes, options);
  assert.match(pm.plainText(validated.stores.journalDocuments[0], { model: c.model }), /latest before backup/);
  assert.equal(validated.stores.meta.some((row) => row.kind === "journal-draft"), false);
});
test("backup failure cannot claim a canonical save, but explicit recovery ZIP preserves the confirmed draft", async (t) => {
  const c = await fixture(t), value = session(t, c, { ...c.repo, saveDocument() { return Promise.reject(new Error("quota")); } });
  await value.initialize(); text(value, "draft only"); c.root.MentorData = { database: c.database };
  c.root.MentorJournalBookPrototype = { async prepareBackup({ allowDrafts }) {
    try { await value.flush(); return { canonicalSaved: true, recoveryIncluded: false }; }
    catch (error) { await value.checkpointDraft(); if (!allowDrafts || !await value.verifyCurrentCheckpoint()) throw error; return { canonicalSaved: false, recoveryIncluded: true }; }
  } };
  await assert.rejects(c.root.MentorIndexedDbAdmin.exportBackup({ ...options, download: false }), /quota/);
  const artifact = await c.root.MentorIndexedDbAdmin.exportBackup({ ...options, download: false, allowJournalDrafts: true });
  assert.equal(artifact.journal.canonicalSaved, false); assert.equal(artifact.journal.recoveryIncluded, true);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(artifact.bytes, options), row = validated.stores.meta.find((item) => item.kind === "journal-draft");
  assert.match(pm.plainText(row.document, { model: c.model }), /draft only/);
  assert.equal(validated.stores.journalDocuments[0].schemaVersion, 1);
});
test("import preserves the old database in pre-action ZIP and quarantines incoming drafts even when numeric epochs collide", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Restore" }), drafts = c.root.MentorJournalData.createDraftRepository(c.database);
  const document = pm.toRichDocument(pair.document, { model: c.model }), key = c.idb.CrossTabCoordinationService.EPOCH_KEY;
  document.flow[0].content = [{ type: "text", text: "source draft" }];
  await c.database.table("meta").put({ key, revision: 1 }); c.idb.CrossTabCoordinationService.rememberHydratedEpoch(1);
  const input = { ownerId: "source-tab", journalId: pair.journal.id, documentId: document.id, baseRevision: 0, sequence: 1, document, stagedMedia: [] };
  const source = await drafts.checkpoint(input), incoming = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  await c.database.table("meta").delete(source.key);
  await c.database.table("meta").put({ key, revision: 0 }); c.idb.CrossTabCoordinationService.rememberHydratedEpoch(0);
  const local = await drafts.checkpoint({ ...input, ownerId: "local-tab" });
  c.root.MentorData = { database: c.database }; let calls = 0;
  c.root.MentorJournalBookPrototype = { async prepareBackup() { calls++; assert.equal(c.idb.MutationFreezeService.getState().frozen, false); } };
  const result = await c.root.MentorIndexedDbAdmin.importBackup(incoming.bytes, { ...options, confirmationToken: "IMPORT_INDEXEDDB_BACKUP", downloadPreActionBackup: false, reloadAfterSuccess: false });
  assert.equal(calls, 1); assert.equal(result.dataEpoch, 1); assert.equal(result.parity.valid, true);
  const row = await c.database.table("meta").get(source.key); assert.equal(row.baseEpoch, result.dataEpoch); assert.equal(row.quarantined, true);
  assert.equal((await drafts.load(source.key, pair.journal.id)).reason, "quarantined");
  const preAction = await c.idb.IndexedDbBackupService.validateArchive(result.preActionBackup.bytes, options);
  assert.ok(preAction.stores.meta.find((item) => item.key === local.key));
});
