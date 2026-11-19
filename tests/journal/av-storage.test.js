"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const pm = require("../../js/journal/richtext"), Session = require("../../js/journal/services/journal-session.service");
const { fixture, clone, options } = require("./journal-test-helpers"), av = require("./av-test-helpers"), { deferred, until } = require("./image-test-helpers");
function changed(c, source, record) {
  let state = pm.createState(source, { model: c.model });
  pm.elements.insert(record.kind, { media: { mediaId: record.id, caption: "Memory", duration: 1, durationEstimated: false, ...(record.kind === "video" ? { intrinsicWidth: 640, intrinsicHeight: 360 } : {}) } })(state, (tr) => { state = pm.applyTransaction(state, tr).state; });
  return pm.withRichContent(source, state.doc, { model: c.model });
}
test("AV media saves atomically with its document, owner checks and ZIP binary restore", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "AV" }), other = await c.repo.createJournal({ title: "Other" });
  const audio = await av.record(pair.journal.id), video = await av.record(pair.journal.id, "video", "video-file");
  const next = changed(c, changed(c, pair.document, audio), video), table = c.database.table("journalDocuments"), put = table.put;
  table.put = () => Promise.reject(new Error("quota"));
  await assert.rejects(c.repo.saveDocument(pair.journal.id, next, { expectedRevision: 0, stagedMedia: [audio, video] }), /quota/);
  table.put = put; assert.equal(await c.database.table("media").count(), 0);
  await c.repo.saveDocument(pair.journal.id, next, { expectedRevision: 0, stagedMedia: [audio, video] });
  await assert.rejects(c.repo.getMedia(other.journal.id, audio.id), { code: "JOURNAL_MEDIA_NOT_FOUND" });
  const saved = await c.repo.loadJournal(pair.journal.id), archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options); assert.equal(validated.stores.media.length, 2);
  assert.equal((await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options)).parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(saved.document.id)), clone(saved.document));
  assert.equal((await c.database.table("media").get(audio.id)).blob.size, audio.blob.size);
});
test("AV staging survives undo during save and redo without duplicate binaries", async (t) => {
  const c = await fixture(t), gate = deferred(); let entered = false;
  const repo = { ...c.repo, async saveDocument(...args) { if (!entered) { entered = true; await gate.promise; } return c.repo.saveDocument(...args); } };
  const session = new Session({ repository: repo, model: c.model, richText: pm, defaultTitle: "AV", setTimer: () => 1, clearTimer() {} }); t.after(() => session.destroy()); await session.initialize();
  let doc = session.getDocumentContent(), state = pm.createState(doc, { model: c.model });
  const apply = (tr) => { const previous = state, result = pm.applyTransaction(state, tr); state = result.state; doc = pm.withRichContent(doc, state.doc, { model: c.model, mapping: result.mapping, previousDoc: previous.doc }); session.queueDocumentContent(doc); };
  const record = await av.record(session.journalId); session.stageMedia([record], session.getMediaContext());
  pm.elements.insert("audio", { media: { mediaId: record.id, duration: 1 } })(state, apply);
  const saving = session.flush(); await until(() => entered); pm.commands.undo(state, apply); gate.resolve(); await saving;
  assert.equal(c.model.mediaReferences((await c.repo.loadJournal(session.journalId)).document).length, 0);
  pm.commands.redo(state, apply); await session.flush(); assert.equal(await c.database.table("media").count(), 1);
  assert.equal((await session.getMedia(session.journalId, record.id)).kind, "audio");
});
