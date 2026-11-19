"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { fixture, clone, options } = require("./journal-test-helpers");
const Session = require("../../js/journal/services/journal-session.service");
const rich = require("../../js/journal/richtext");
const anchor = (nodeId, offset = 0) => ({ nodeId, offset, affinity: "after" });
const gate = () => { let resolve; const promise = new Promise((yes) => { resolve = yes; }); return { promise, resolve }; };
async function until(predicate) { for (let i = 0; i < 200; i++) { if (predicate()) return; await new Promise(setImmediate); } throw new Error("Missing async state"); }
function session(t, c, repository = c.repo) {
  const value = new Session({ repository, model: c.model, richText: rich, defaultTitle: "Journal", setTimer: () => 1, clearTimer() {} });
  t.after(() => value.destroy()); return value;
}

test("reading metadata preserves document revision, content dates and concurrent presentation fields", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" });
  const stale = c.root.MentorJournalData.createRepository(c.database); await stale.initialize();
  await c.database.table("journals").put({ ...pair.journal, presentation: { zoom: 1.2 } });
  const position = anchor("deleted-node", 500);
  await stale.saveReadingAnchor(pair.journal.id, position);
  const marked = await c.repo.loadJournal(pair.journal.id);
  assert.deepEqual(clone(marked.document), clone(pair.document));
  assert.equal(marked.journal.updatedAt, pair.journal.updatedAt);
  assert.deepEqual(clone(marked.journal.presentation), { zoom: 1.2, readingAnchor: position });
  const saved = await c.repo.saveDocument(pair.journal.id, c.model.withPrototypeText(pair.document, { leftRaw: "Text", rightRaw: "" }), { expectedRevision: 0 });
  assert.equal(saved.revision, 1);
  assert.deepEqual(clone((await stale.loadJournal(pair.journal.id)).journal.presentation), { zoom: 1.2, readingAnchor: position });
  for (const bad of [anchor("bad", -1), { ...position, affinity: "left" }, { ...position, extra: true }]) await assert.rejects(stale.saveReadingAnchor(pair.journal.id, bad), { code: "JOURNAL_DATA_INVALID" });
  const unusual = { ...marked.journal, presentation: ["preserve old opaque value"] };
  await c.database.table("journals").put(unusual);
  await assert.rejects(stale.saveReadingAnchor(pair.journal.id, position), { code: "JOURNAL_PRESENTATION_UNSUPPORTED" });
  assert.deepEqual(clone((await c.repo.loadJournal(pair.journal.id)).journal.presentation), unusual.presentation);
});

test("failed bookmark transaction leaves durable data and repository snapshot intact", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" }), before = clone(c.repo.getSnapshot());
  const table = c.database.table("journals"), put = table.put;
  table.put = () => Promise.reject(new Error("quota"));
  await assert.rejects(c.repo.saveReadingAnchor(pair.journal.id, anchor("stale")), /quota/);
  table.put = put;
  assert.deepEqual(clone(c.repo.getSnapshot()), before);
  assert.deepEqual(clone(await c.repo.loadJournal(pair.journal.id)), clone(pair));
  await c.repo.saveReadingAnchor(pair.journal.id, anchor("stale"));
  assert.equal((await c.repo.loadJournal(pair.journal.id)).document.revision, 0);
});

test("reading queue saves a new node only after text and keeps the newest position during slow metadata writes", async (t) => {
  const c = await fixture(t), barrier = gate(), writes = [];
  const value = session(t, c, { ...c.repo, async saveReadingAnchor(id, position) {
    const pair = await c.repo.loadJournal(id);
    assert.equal(pair.document.schemaVersion, 2, "content is durable before its bookmark");
    writes.push(clone(position)); if (writes.length === 1) await barrier.promise;
    return c.repo.saveReadingAnchor(id, position);
  } });
  await value.initialize();
  let state = rich.createState(value.getDocumentContent(), { model: c.model });
  state = rich.applyTransaction(state, state.tr.insertText("abcdef")).state;
  const doc = rich.withRichContent(value.getDocumentContent(), state.doc, { model: c.model });
  value.queueDocumentContent(doc);
  const id = state.doc.firstChild.attrs.id;
  value.queueReadingAnchor(anchor(id, 1)); const saving = value.flushReadingAnchor();
  await until(() => writes.length === 1);
  value.queueReadingAnchor(anchor(id, 3)); value.queueReadingAnchor(anchor(id, 5));
  barrier.resolve(); assert.equal(await saving, true);
  assert.deepEqual(writes, [anchor(id, 1), anchor(id, 5)]);
  const pair = await c.repo.loadJournal(value.journalId);
  assert.deepEqual(clone(pair.journal.presentation.readingAnchor), anchor(id, 5));
  assert.equal(pair.document.revision, 1); assert.equal(value.hasUnsavedChanges(), false);
});

test("metadata failure cannot block text saves or leak a pending position into another journal", async (t) => {
  const c = await fixture(t); let failedOwner = null;
  const value = session(t, c, { ...c.repo, saveReadingAnchor(id, position) {
    if (id === failedOwner) return Promise.reject(new Error("metadata failed"));
    return c.repo.saveReadingAnchor(id, position);
  } });
  await value.initialize(); const first = value.journalId; failedOwner = first;
  value.queueReadingAnchor(anchor("old-section", 3));
  assert.equal(await value.flushReadingAnchor(), false);
  assert.equal(value.getSnapshot().status, "saved"); assert.ok(value.getSnapshot().readingError);
  const second = await c.repo.createJournal({ title: "Other" });
  assert.equal(await value.open(second.journal.id), true);
  assert.equal(value.getReadingAnchor(), null); assert.equal(value.getSnapshot().readingError, null);
  let state = rich.createState(value.getDocumentContent(), { model: c.model });
  state = rich.applyTransaction(state, state.tr.insertText("New journal text")).state;
  value.queueDocumentContent(rich.withRichContent(value.getDocumentContent(), state.doc, { model: c.model }));
  const secondAnchor = anchor(state.doc.firstChild.attrs.id, 2); value.queueReadingAnchor(secondAnchor);
  assert.equal(await value.flushReadingAnchor(), false, "the old owner still reports failure");
  assert.equal(value.getSnapshot().status, "saved");
  assert.deepEqual(clone((await c.repo.loadJournal(second.journal.id)).journal.presentation.readingAnchor), secondAnchor);
  assert.equal((await c.repo.loadJournal(first)).journal.presentation, undefined);
  failedOwner = null; assert.equal(await value.flushReadingAnchor(), true);
  assert.deepEqual(clone((await c.repo.loadJournal(first)).journal.presentation.readingAnchor), anchor("old-section", 3));
  assert.equal(value.getSnapshot().journalId, second.journal.id);
});

test("a switch waits for an in-flight bookmark and reopens the correct saved owner without a content revision", async (t) => {
  const c = await fixture(t), barrier = gate(); let called = false;
  const value = session(t, c, { ...c.repo, async saveReadingAnchor(id, position) { called = true; await barrier.promise; return c.repo.saveReadingAnchor(id, position); } });
  await value.initialize(); const first = value.journalId;
  const second = await c.repo.createJournal({ title: "Other" });
  value.queueReadingAnchor(anchor("old-node", 4)); const saving = value.flushReadingAnchor();
  await until(() => called); const switching = value.open(second.journal.id);
  assert.equal(value.journalId, first); barrier.resolve(); await saving; await switching;
  assert.equal(value.journalId, second.journal.id); assert.equal(value.getReadingAnchor(), null);
  await value.open(first); assert.deepEqual(value.getReadingAnchor(), anchor("old-node", 4));
  assert.equal((await c.repo.loadJournal(first)).document.revision, 0);
});

test("content bookmarks roundtrip CRLF/emoji and map edits, deletion and explicit empty-page anchors", async (t) => {
  const c = await fixture(t);
  const legacy = c.model.withPrototypeText(c.model.createDocument("anchor-test"), { leftRaw: "A\r\n😀BC", rightRaw: "" });
  let state = rich.createState(legacy, { model: c.model });
  const position = anchor(state.doc.firstChild.attrs.id, 5);
  const resolved = rich.resolveContentAnchor(state.doc, position);
  assert.equal(resolved, 5); assert.deepEqual(rich.captureContentAnchor(state.doc, resolved), position);
  let result = rich.applyTransaction(state, state.tr.insertText("xx", 1));
  const moved = rich.mapContentAnchor(position, state.doc, result.state.doc, result.mapping);
  assert.equal(moved.offset, 7); state = result.state;
  assert.equal(rich.resolveContentAnchor(state.doc, anchor("deleted")), null);
  result = rich.applyTransaction(state, state.tr.insert(0, rich.schema.nodes.page_break.create()));
  const breakAnchor = { nodeId: result.state.doc.firstChild.attrs.id, offset: 0, affinity: "before" };
  assert.equal(rich.resolveContentAnchor(result.state.doc, breakAnchor), 0);
  assert.deepEqual(rich.captureContentAnchor(result.state.doc, 0, "before"), breakAnchor);
  const deleted = rich.applyTransaction(result.state, result.state.tr.delete(0, 1));
  assert.notEqual(rich.mapContentAnchor(breakAnchor, result.state.doc, deleted.state.doc, deleted.mapping).nodeId, breakAnchor.nodeId);
});

test("ZIP backup and restore retain page breaks, section titles, bookmarks and immutable legacy capture", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" });
  let state = rich.createState(pair.document, { model: c.model });
  state = rich.applyTransaction(state, state.tr.insertText("BeforeAfter")).state;
  rich.commands.navigationTitle("Section")(state, (tr) => { state = rich.applyTransaction(state, tr).state; });
  state = state.apply(state.tr.setSelection(rich.TextSelection.create(state.doc, 7)));
  rich.commands.pageBreak(state, (tr) => { state = rich.applyTransaction(state, tr).state; });
  await c.repo.saveDocument(pair.journal.id, rich.withRichContent(pair.document, state.doc, { model: c.model }), { expectedRevision: 0 });
  await c.repo.saveReadingAnchor(pair.journal.id, anchor(state.doc.lastChild.attrs.id, 1));
  const before = await c.repo.loadJournal(pair.journal.id);
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(validated.stores.journalDocuments.length, 1);
  const restored = await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options);
  assert.equal(restored.parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journals").get(before.journal.id)), clone(before.journal));
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(before.document.id)), clone(before.document));
});
