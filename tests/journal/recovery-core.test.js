"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const pm = require("../../js/journal/richtext");
const { fixture, clone, options } = require("./journal-test-helpers");
async function setup(t) {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Recovery" });
  const document = pm.withRichContent(pair.document, pm.createState(pair.document, { model: c.model }).doc, { model: c.model });
  const drafts = c.root.MentorJournalData.createDraftRepository(c.database), policy = c.root.MentorJournalData.DraftPolicy;
  const input = { ownerId: "tab-a", journalId: pair.journal.id, documentId: document.id, baseRevision: 0, sequence: 1, document, stagedMedia: [] };
  return { ...c, pair, document, drafts, policy, input, key: policy.key(input.ownerId, input.journalId) };
}
test("checkpoint persists recovery without canonical mutation; owner keys isolate and load verifies", async (t) => {
  const c = await setup(t), before = await c.repo.loadJournal(c.input.journalId);
  const record = await c.drafts.checkpoint(c.input);
  assert.equal(record.baseEpoch, 0); assert.equal((await c.drafts.load(c.key, c.input.journalId)).compatible, true);
  assert.deepEqual(await c.repo.loadJournal(c.input.journalId), before);
  await c.drafts.checkpoint({ ...c.input, ownerId: "tab-b" });
  assert.equal((await c.drafts.list(c.input.journalId)).length, 2);
  await assert.rejects(c.drafts.load(c.key, "other-journal"), { code: "JOURNAL_DRAFT_INVALID" });
  await assert.rejects(c.drafts.checkpoint({ ...c.input, ownerId: "invalid:owner" }));
});
test("sequences, same-content base upgrade, stale checkpoint and discard use exact CAS", async (t) => {
  const c = await setup(t); await c.drafts.checkpoint(c.input);
  await assert.rejects(c.drafts.checkpoint(c.input), { code: "JOURNAL_DRAFT_SEQUENCE_CONFLICT" });
  const saved = await c.repo.saveDocument(c.input.journalId, c.document, { expectedRevision: 0 });
  assert.equal((await c.drafts.load(c.key, c.input.journalId)).reason, "stale-revision");
  await c.drafts.checkpoint({ ...c.input, sequence: 2 }); // stale drafts remain recoverable/exportable
  await c.drafts.checkpoint({ ...c.input, sequence: 2, baseRevision: 1, document: saved });
  assert.equal((await c.drafts.load(c.key, c.input.journalId)).compatible, true);
  await assert.rejects(c.drafts.discard(c.key, c.input.journalId, 1), { code: "JOURNAL_DRAFT_SEQUENCE_CONFLICT" });
  assert.equal(await c.drafts.discard(c.key, c.input.journalId, 2), true);
});
test("canonical ACK is atomic and never removes another owner or newer checkpoint", async (t) => {
  const c = await setup(t); await c.drafts.checkpoint(c.input); await c.drafts.checkpoint({ ...c.input, sequence: 2 });
  const other = await c.drafts.checkpoint({ ...c.input, ownerId: "tab-b" });
  const saved = await c.repo.saveDocument(c.input.journalId, c.document, { expectedRevision: 0, draftAcks: [{ key: c.key, ownerId: "tab-a", sequence: 1 }] });
  assert.equal((await c.database.table("meta").get(c.key)).sequence, 2); assert.ok(await c.database.table("meta").get(other.key));
  await c.drafts.checkpoint({ ...c.input, sequence: 2, baseRevision: 1, document: saved });
  await c.repo.saveDocument(c.input.journalId, saved, { expectedRevision: 1, draftAcks: [{ key: c.key, ownerId: "tab-a", sequence: 2 }] });
  assert.equal(await c.database.table("meta").get(c.key), undefined); assert.ok(await c.database.table("meta").get(other.key));
});
test("invalid rows remain listed and explicitly removable; epoch/quarantine prevents recovery", async (t) => {
  const c = await setup(t), row = await c.drafts.checkpoint(c.input);
  await c.database.table("meta").put({ ...row, unknown: true });
  assert.equal((await c.drafts.list(c.input.journalId))[0].reason, "invalid");
  await assert.rejects(c.drafts.load(c.key, c.input.journalId), { code: "JOURNAL_DRAFT_INVALID" });
  assert.equal(await c.drafts.discard(c.key, c.input.journalId, 1), true);
  await c.database.table("meta").put({ ...row, quarantined: true });
  assert.equal((await c.drafts.load(c.key, c.input.journalId)).reason, "quarantined");
  await c.database.table("meta").put(row);
  await c.database.table("meta").put({ key: c.idb.CrossTabCoordinationService.EPOCH_KEY, revision: 1 });
  assert.equal((await c.drafts.load(c.key, c.input.journalId)).reason, "stale-epoch");
  await assert.rejects(c.drafts.checkpoint({ ...c.input, sequence: 2 }), { code: "INDEXEDDB_EPOCH_MISMATCH" });
});
test("staged Blob signatures, reference completeness and full ZIP nested Blob roundtrip", async (t) => {
  const c = await setup(t), blob = new Blob(["saved recovery text"], { type: "text/plain" });
  const metadata = await c.root.MentorJournalData.AttachmentPolicy.inspect(blob, "draft.txt");
  const media = { id: "draft-attachment", entityType: "journal", entityId: c.input.journalId, journalId: c.input.journalId, kind: "attachment", blob, ...metadata };
  let state = pm.createState(c.document, { model: c.model });
  pm.elements.insert("attachment", { attachment: { mediaId: media.id, filename: media.filename, mimeType: media.mimeType, byteSize: media.byteSize } })(state, (tr) => { state = pm.applyTransaction(state, tr).state; });
  const document = pm.withRichContent(c.document, state.doc, { model: c.model });
  await assert.rejects(c.drafts.checkpoint({ ...c.input, document }));
  const record = await c.drafts.checkpoint({ ...c.input, document, stagedMedia: [media] });
  assert.equal((await c.drafts.load(c.key, c.input.journalId)).compatible, true);
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(await validated.stores.meta.find((row) => row.key === c.key).stagedMedia[0].blob.text(), await blob.text());
  await c.database.table("meta").put({ ...record, stagedMedia: [{ ...media, blob: new Blob(["forged byte payload"], { type: "text/plain" }) }] });
  await assert.rejects(c.drafts.load(c.key, c.input.journalId), { code: "JOURNAL_DRAFT_INVALID" });
  assert.equal((await c.repo.loadJournal(c.input.journalId)).document.revision, 0);
});
