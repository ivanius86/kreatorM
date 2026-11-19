"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const pm = require("../../js/journal/richtext"), { fixture, clone, options } = require("./journal-test-helpers");
const image = require("./image-test-helpers"), av = require("./av-test-helpers");
test("all four placements survive atomic document save/reload and ZIP restore with exact legacy capture and unchanged media bytes", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Placement" });
  const legacy = c.model.withPrototypeText(pair.document, { leftRaw: "left\r\n", rightRaw: "right" });
  const olderMedia = await image.record(pair.journal.id, "legacy-media");
  legacy.positionedObjects = [{ id: "legacy-object", journalId: pair.journal.id, type: "image", mediaId: olderMedia.id,
    anchor: { nodeId: legacy.flow[1].id, offset: 2, affinity: "after" }, layoutMode: "free",
    rect: { x: .1, y: .1, width: .3, height: .2 }, zIndex: 2, locked: true, aspectRatioLocked: true }];
  await c.database.table("media").put(olderMedia);
  await c.repo.saveDocument(pair.journal.id, legacy, { expectedRevision: 0 });
  const base = pm.toRichDocument((await c.repo.loadJournal(pair.journal.id)).document, { model: c.model });
  const records = [await image.record(pair.journal.id), await av.record(pair.journal.id), await av.record(pair.journal.id, "video", "video-media")];
  let state = pm.createState(base, { model: c.model });
  const run = (command) => assert.equal(command(state, (tr) => { state = pm.applyTransaction(state, tr).state; }), true);
  for (const record of records) {
    const media = { mediaId: record.id, caption: "Keep caption", ...(record.kind === "image" ? { intrinsicWidth: 1, intrinsicHeight: 1 } : { duration: 1, durationEstimated: false, ...(record.kind === "video" ? { intrinsicWidth: 640, intrinsicHeight: 360 } : {}) }) };
    run(pm.elements.insert(record.kind, record.kind === "image" ? { images: [media] } : { media }));
  }
  run(pm.elements.insert("symbols", { symbolKey: "leaf" }));
  const positions = []; state.doc.descendants((node, at) => { if (node.type.name.startsWith("journal_")) positions.push(at); });
  for (const [index, at] of positions.entries()) {
    state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, at)));
    run(pm.elements.setPlacement({ journalId: pair.journal.id, reference: pm.elements.selectedReference(state, pair.journal.id),
      placement: { mode: "free", rect: { x: index * .1, y: .1, width: .4, height: .3 }, aspectRatioLocked: index % 2 === 0,
        ...(state.selection.node.type.name === "journal_image" ? { rotation: -15, allowOverflow: true, reserveFlow: true, rect: { x: -.075, y: .2, width: 1.15, height: .45 } } : {}) } }));
  }
  const content = pm.withRichContent(base, state.doc, { model: c.model });
  const table = c.database.table("journalDocuments"), put = table.put;
  table.put = () => Promise.reject(new Error("quota"));
  await assert.rejects(c.repo.saveDocument(pair.journal.id, content, { expectedRevision: 1, stagedMedia: records }), /quota/);
  table.put = put; assert.equal(await c.database.table("media").count(), 1);
  assert.equal((await c.repo.loadJournal(pair.journal.id)).document.revision, 1);
  await c.repo.saveDocument(pair.journal.id, content, { expectedRevision: 1, stagedMedia: records });
  const saved = await c.repo.loadJournal(pair.journal.id);
  assert.deepEqual(clone(saved.document.flow), clone(content.flow));
  assert.deepEqual(clone(saved.document.legacyCapture), clone(base.legacyCapture));
  assert.deepEqual(clone(saved.document.positionedObjects), clone(base.positionedObjects));
  const malformed = clone(saved.document);
  const visit = (nodes) => { for (const node of nodes) { if (node.attrs?.placement) { node.attrs.placement.rect.x = 10; return true; } if (node.content && visit(node.content)) return true; } return false; };
  visit(malformed.flow);
  await assert.rejects(c.repo.saveDocument(pair.journal.id, malformed, { expectedRevision: saved.document.revision }));
  assert.deepEqual(clone((await c.repo.loadJournal(pair.journal.id)).document), clone(saved.document));
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(validated.stores.media.length, 4);
  assert.equal((await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options)).parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(saved.document.id)), clone(saved.document));
  await assert.rejects(c.repo.loadJournal(pair.journal.id), { code: "INDEXEDDB_EPOCH_MISMATCH" });
  for (const record of [olderMedia, ...records]) {
    const stored = await c.database.table("media").get(record.id);
    assert.deepEqual(new Uint8Array(await stored.blob.arrayBuffer()), new Uint8Array(await record.blob.arrayBuffer()));
  }
});
