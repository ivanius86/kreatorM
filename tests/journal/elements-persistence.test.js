"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const rich = require("../../js/journal/richtext");
const Session = require("../../js/journal/services/journal-session.service");
const { fixture, clone, options } = require("./journal-test-helpers");

test("element transactions preserve existing media references, owner isolation, immutable capture and ZIP restore", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" });
  const other = await c.repo.createJournal({ title: "Other" });
  const raw = { leftRaw: "  First\r\n😀", rightRaw: "Right  " };
  const legacy = c.model.withPrototypeText(pair.document, raw);
  const object = { id: "existing-image", journalId: pair.journal.id, type: "image", mediaId: "existing-media",
    anchor: { nodeId: legacy.flow[1].id, offset: 2, affinity: "after" }, layoutMode: "free",
    rect: { x: .1, y: .1, width: .3, height: .2 }, zIndex: 2, locked: true, aspectRatioLocked: true };
  legacy.positionedObjects = [object];
  await c.database.table("media").put({ id: object.mediaId, entityType: "journal", entityId: pair.journal.id, blob: new Blob(["existing bytes"], { type: "image/png" }) });
  await c.repo.saveDocument(pair.journal.id, legacy, { expectedRevision: 0 });
  const session = new Session({ repository: c.repo, model: c.model, richText: rich, defaultTitle: "Journal", setTimer: () => 1, clearTimer() {} });
  t.after(() => session.destroy()); await session.initialize();
  let document = session.getDocumentContent(), state = rich.createState(document, { model: c.model });
  const capture = clone(document.legacyCapture), mediaRef = rich.elements.reference(document, object.id);
  function apply(tr) {
    const previous = state, result = rich.applyTransaction(state, tr); state = result.state;
    document = rich.withRichContent(document, state.doc, { model: c.model, mapping: result.mapping, previousDoc: previous.doc });
    session.queueDocumentContent(document);
  }
  state = state.apply(state.tr.setSelection(rich.TextSelection.create(state.doc, 4)));
  rich.elements.insert("separator")(state, apply);
  let position; state.doc.descendants((node, at) => { if (node.type.name === "separator") position = at; });
  state = state.apply(state.tr.setSelection(rich.NodeSelection.create(state.doc, position)));
  rich.elements.duplicate({ journalId: pair.journal.id })(state, apply);
  rich.elements.remove({ journalId: pair.journal.id })(state, apply);
  rich.commands.undo(state, apply);
  rich.commands.redo(state, apply);
  assert.equal(document.flow.map(c.model.richInlineText).join(""), raw.leftRaw + raw.rightRaw);
  assert.deepEqual(document.legacyCapture, capture);
  const referenced = rich.elements.resolve(document, mediaRef);
  assert.equal(referenced.mediaId, object.mediaId); assert.equal(referenced.journalId, pair.journal.id);
  assert.deepEqual({ ...referenced, anchor: object.anchor }, object, "only the documented text anchor may move");
  await session.flush();
  const saved = await c.repo.loadJournal(pair.journal.id);
  assert.deepEqual(clone(saved.document.legacyCapture), capture);
  assert.equal(saved.document.positionedObjects.length, 1);
  assert.equal(await (await c.database.table("media").get(object.mediaId)).blob.text(), "existing bytes");
  await session.open(other.journal.id);
  assert.equal(session.getDocumentContent().positionedObjects.length, 0);
  assert.throws(() => rich.elements.resolve(session.getDocumentContent(), mediaRef), { code: "JOURNAL_ELEMENT_REFERENCE_INVALID" });
  assert.equal((await c.repo.loadJournal(other.journal.id)).document.schemaVersion, 1);
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(validated.stores.journalDocuments.length, 2);
  assert.equal(await validated.stores.media[0].blob.text(), "existing bytes");
  const restored = await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options);
  assert.equal(restored.parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(saved.document.id)), clone(saved.document));
});

test("separator insert after a selected atom preserves the atom and produces legal editable continuation", async (t) => {
  const c = await fixture(t), source = rich.toRichDocument(c.model.createDocument("owner"), { model: c.model });
  source.flow = [{ type: "separator", attrs: { id: "original" } }];
  let state = rich.createState(source, { model: c.model });
  state = state.apply(state.tr.setSelection(rich.NodeSelection.create(state.doc, 0)));
  rich.elements.insert("separator")(state, (tr) => { state = rich.applyTransaction(state, tr).state; });
  assert.equal(state.doc.child(0).attrs.id, "original"); assert.equal(state.doc.child(1).type.name, "separator");
  assert.equal(state.doc.lastChild.type.name, "paragraph"); assert.equal(state.selection.$from.parent.type.name, "paragraph");
  assert.notEqual(state.doc.child(1).attrs.id, "original");
  c.model.validateDocument(rich.withRichContent(source, state.doc, { model: c.model }));
});
