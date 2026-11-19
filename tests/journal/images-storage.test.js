"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), Dexie = require("dexie");
const rich = require("../../js/journal/richtext"), Session = require("../../js/journal/services/journal-session.service");
const { fixture, clone, options } = require("./journal-test-helpers"), image = require("./image-test-helpers");
const attrs = (record, caption = "") => ({ mediaId: record.id, caption, intrinsicWidth: record.width, intrinsicHeight: record.height });
function documentWithImages(c, source, records, caption = "") {
  let state = rich.createState(source, { model: c.model });
  rich.elements.insert("image", { images: records.map((record) => attrs(record, caption)) })(state, (tr) => { state = rich.applyTransaction(state, tr).state; });
  return rich.withRichContent(source, state.doc, { model: c.model });
}
async function sessionFixture(t, repository) {
  const c = await fixture(t), value = new Session({ repository: repository ? repository(c.repo) : c.repo, model: c.model, richText: rich, defaultTitle: "Journal", setTimer: () => 1, clearTimer() {} });
  t.after(() => value.destroy()); await value.initialize();
  let doc = value.getDocumentContent(), state = rich.createState(doc, { model: c.model });
  const apply = (tr) => {
    const previous = state, result = rich.applyTransaction(state, tr); state = result.state;
    doc = rich.withRichContent(doc, state.doc, { model: c.model, mapping: result.mapping, previousDoc: previous.doc }); value.queueDocumentContent(doc);
  };
  return { ...c, session: value, get state() { return state; },
    insert: (record) => { value.stageMedia([record], value.getMediaContext()); rich.elements.insert("image", { images: [attrs(record)] })(state, apply); },
    run: (command) => command(state, apply) };
}

test("image and document commit atomically, scoped reads reject another owner, ZIP roundtrip preserves binary and captions", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" }), other = await c.repo.createJournal({ title: "Other" });
  const records = [await image.record(pair.journal.id, "photo-a"), await image.record(pair.journal.id, "photo-b")];
  const document = documentWithImages(c, pair.document, records, "Čuvam uspomenu 😀");
  await c.repo.saveDocument(pair.journal.id, document, { expectedRevision: 0, stagedMedia: records });
  assert.equal(await c.database.table("media").count(), 2);
  assert.equal((await c.repo.loadJournal(pair.journal.id)).document.revision, 1);
  assert.deepEqual(Buffer.from(await (await c.repo.getMedia(pair.journal.id, records[0].id)).blob.arrayBuffer()), image.png);
  await assert.rejects(c.repo.getMedia(other.journal.id, records[0].id), { code: "JOURNAL_MEDIA_NOT_FOUND" });
  const saved = await c.repo.loadJournal(pair.journal.id), archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(validated.stores.media.length, 2);
  const result = await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options);
  assert.equal(result.parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(saved.document.id)), clone(saved.document));
  assert.deepEqual(Buffer.from(await (await c.database.table("media").get("photo-a")).blob.arrayBuffer()), image.png);
});

test("a document write failure rolls new media and snapshot back; retry commits the same immutable records", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" }), record = await image.record(pair.journal.id);
  const document = documentWithImages(c, pair.document, [record]), before = clone(c.repo.getSnapshot());
  const table = c.database.table("journalDocuments"), put = table.put;
  table.put = () => Promise.reject(new Error("quota"));
  await assert.rejects(c.repo.saveDocument(pair.journal.id, document, { expectedRevision: 0, stagedMedia: [record] }), /quota/);
  table.put = put;
  assert.equal(await c.database.table("media").count(), 0); assert.deepEqual(clone(c.repo.getSnapshot()), before);
  await c.repo.saveDocument(pair.journal.id, document, { expectedRevision: 0, stagedMedia: [record] });
  assert.equal(await c.database.table("media").count(), 1);
});

test("foreign media refs, ID collisions, malformed bytes and forged hashes cannot change durable journals", async (t) => {
  const c = await fixture(t), a = await c.repo.ensureDefault({ title: "A" }), b = await c.repo.createJournal({ title: "B" });
  const record = await image.record(a.journal.id), docA = documentWithImages(c, a.document, [record]);
  await c.repo.saveDocument(a.journal.id, docA, { expectedRevision: 0, stagedMedia: [record] });
  const foreign = documentWithImages(c, b.document, [record]);
  await assert.rejects(c.repo.saveDocument(b.journal.id, foreign, { expectedRevision: 0 }));
  await assert.rejects(c.repo.saveDocument(b.journal.id, foreign, { expectedRevision: 0, stagedMedia: [{ ...record, journalId: b.journal.id, entityId: b.journal.id }] }), { code: "JOURNAL_MEDIA_COLLISION" });
  const own = await image.record(b.journal.id, "new-b"), docB = documentWithImages(c, b.document, [own]);
  await assert.rejects(c.repo.saveDocument(b.journal.id, docB, { expectedRevision: 0, stagedMedia: [{ ...own, sha256: "0".repeat(64) }] }), { code: "JOURNAL_MEDIA_INVALID" });
  await assert.rejects(c.repo.saveDocument(b.journal.id, docB, { expectedRevision: 0, stagedMedia: [{ ...own, blob: new Blob(["<svg>bad</svg>"], { type: "image/png" }), byteSize: 14 }] }), { code: "JOURNAL_MEDIA_INVALID" });
  assert.equal((await c.repo.loadJournal(b.journal.id)).document.revision, 0);
  assert.equal(await c.database.table("media").count(), 1);
});

test("Blob signature/hash reads occur outside IndexedDB transactions", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" }), record = await image.record(pair.journal.id);
  let calls = 0; const original = record.blob.arrayBuffer.bind(record.blob);
  record.blob.arrayBuffer = async () => { calls++; assert.equal(Boolean(Dexie.currentTransaction), false); return original(); };
  await c.repo.saveDocument(pair.journal.id, documentWithImages(c, pair.document, [record]), { expectedRevision: 0, stagedMedia: [record] });
  assert.equal(calls, 1);
});

test("undo before first save retains staged Blob for redo; later delete keeps durable Blob for history", async (t) => {
  const c = await sessionFixture(t), record = await image.record(c.session.journalId); c.insert(record);
  c.run(rich.commands.undo); await c.session.flush();
  assert.equal(await c.database.table("media").count(), 0);
  assert.equal((await c.session.getMedia(c.session.journalId, record.id)).blob, record.blob);
  c.run(rich.commands.redo); await c.session.flush();
  assert.equal(await c.database.table("media").count(), 1);
  c.run(rich.commands.undo); await c.session.flush();
  assert.equal(await c.database.table("media").count(), 1, "undo must not erase redo's binary");
  c.run(rich.commands.redo); await c.session.flush(); assert.equal(await c.database.table("media").count(), 1);
});

test("undo during a slow image commit saves the newer document and redo reuses the committed Blob", async (t) => {
  const barrier = image.deferred(); let entered = false;
  const c = await sessionFixture(t, (repo) => ({ ...repo, async saveDocument(...args) { if (!entered) { entered = true; await barrier.promise; } return repo.saveDocument(...args); } }));
  const record = await image.record(c.session.journalId); c.insert(record);
  const saving = c.session.flush(); await image.until(() => entered); c.run(rich.commands.undo);
  barrier.resolve(); await saving;
  assert.equal(c.model.imageReferences((await c.repo.loadJournal(c.session.journalId)).document).length, 0);
  assert.equal(await c.database.table("media").count(), 1);
  c.run(rich.commands.redo); await c.session.flush();
  assert.equal(c.model.imageReferences((await c.repo.loadJournal(c.session.journalId)).document).length, 1);
  assert.equal(await c.database.table("media").count(), 1);
});

test("failed session commit retains Blob draft for retry and switching journals invalidates stage ownership", async (t) => {
  let fail = true;
  const c = await sessionFixture(t, (repo) => ({ ...repo, saveDocument(...args) { return fail ? Promise.reject(new Error("quota")) : repo.saveDocument(...args); } }));
  const original = c.session.getMediaContext(), record = await image.record(c.session.journalId); c.insert(record);
  await assert.rejects(c.session.flush(), /quota/);
  assert.equal((await c.session.getMedia(original.journalId, record.id)).blob, record.blob);
  assert.equal(c.session.hasUnsavedChanges(), true); fail = false; await c.session.retry();
  assert.deepEqual(Buffer.from(await (await c.session.getMedia(original.journalId, record.id)).blob.arrayBuffer()), image.png);
  const other = await c.repo.createJournal({ title: "Other" }); await c.session.open(other.journal.id);
  assert.throws(() => c.session.stageMedia([record], original), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
  await assert.rejects(c.session.getMedia(other.journal.id, record.id), { code: "JOURNAL_MEDIA_NOT_FOUND" });
});

test("a new image reference cannot enter the session without an owned staged Blob", async (t) => {
  const c = await sessionFixture(t), record = await image.record("foreign");
  const document = documentWithImages(c, c.session.getDocumentContent(), [record]);
  assert.throws(() => c.session.queueDocumentContent(document), { code: "JOURNAL_MEDIA_NOT_STAGED" });
  assert.equal(c.session.hasUnsavedChanges(), false);
});
