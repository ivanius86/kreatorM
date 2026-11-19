"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), { JSDOM } = require("jsdom");
const pm = require("../../js/journal/richtext"), policy = pm.AttachmentPolicy;
const { fixture, clone, options } = require("./journal-test-helpers");
const free = (extra = {}) => ({ mode: "free", rect: { x: .1, y: .2, width: .4, height: .3 }, aspectRatioLocked: true, ...extra });
async function setup(t, kind = "symbols") {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Creative" });
  let state = pm.createState(pair.document, { model: c.model });
  const run = (command) => command(state, (tr) => { state = pm.applyTransaction(state, tr).state; });
  if (kind === "symbols") run(pm.elements.insert("symbols", { symbolKey: "star" }));
  const node = (id) => { let at; state.doc.descendants((value, position) => { if (value.attrs.id === id) at = position; }); state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, at))); };
  return { ...c, pair, run, node, get state() { return state; }, saved: () => pm.withRichContent(pair.document, state.doc, { model: c.model }) };
}
test("legacy placement accepts optional layer/lock and six align actions preserve dimensions", () => {
  assert.doesNotThrow(() => pm.Placement.validate(free()));
  assert.doesNotThrow(() => pm.Placement.validate(free({ zIndex: 1000, locked: true })));
  for (const extra of [{ zIndex: -1 }, { zIndex: 1001 }, { zIndex: .5 }, { locked: 1 }]) assert.throws(() => pm.Placement.validate(free(extra)));
  const expected = { left: [0,.2], center: [.3,.2], right: [.6,.2], top: [.1,0], middle: [.1,.35], bottom: [.1,.7] };
  for (const [action, [x, y]] of Object.entries(expected)) {
    const result = pm.Placement.align(free().rect, action);
    assert.ok(Math.abs(result.x - x) < 1e-12); assert.ok(Math.abs(result.y - y) < 1e-12);
    assert.equal(result.width, .4); assert.equal(result.height, .3);
  }
});
test("locked placement rejects movement, ratio, layer and flow bypass; only unchanged unlock is accepted", async (t) => {
  const c = await setup(t), symbol = c.state.doc.toJSON().content.find((node) => node.type === "journal_symbol"); c.node(symbol.attrs.id);
  const base = { journalId: c.pair.journal.id, reference: pm.elements.selectedReference(c.state, c.pair.journal.id) };
  c.run(pm.elements.setPlacement({ ...base, placement: free({ locked: true }) }));
  const locked = c.state.doc.toJSON();
  for (const placement of [null, free({ locked: true }), free({ locked: false, zIndex: 1 }), { ...free({ locked: false }), rect: { ...free().rect, x: .2 } }, free({ locked: false, aspectRatioLocked: false })]) {
    assert.equal(c.run(pm.elements.setPlacement({ ...base, placement })), false);
    assert.deepEqual(c.state.doc.toJSON(), locked);
  }
  assert.equal(c.run(pm.elements.setPlacement({ ...base, placement: free({ locked: false, zIndex: 0 }) })), true);
  c.run(pm.elements.resetPlacement(base)); assert.equal(c.state.selection.node.attrs.placement, null);
  c.run(pm.commands.undo); assert.equal(c.state.selection.node.attrs.placement.locked, false);
  c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), locked);
});
test("attachment policy sanitizes filename, hashes real UTF-8 bytes and supports a minimal PDF ending", async () => {
  const value = await policy.inspect(new Blob(["Čuvaj 😀\nline\tend"], { type: "text/plain" }), "../private\u202efile.txt");
  assert.equal(value.filename.includes("/"), false); assert.equal(value.filename.includes("\u202e"), false); assert.match(value.sha256, /^[a-f0-9]{64}$/);
  assert.ok(policy.sanitizeFilename("a".repeat(200) + ".txt").endsWith(".txt")); assert.equal(policy.sanitizeFilename("a".repeat(200) + ".txt").length, 120);
  const pdf = await policy.inspect(new Blob(["%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"], { type: "application/pdf" }), "memo.pdf");
  assert.equal(pdf.mimeType, "application/pdf");
});
test("attachment policy refuses MIME/extension tricks, invalid UTF8, controls, oversized and truncated PDF bytes", async () => {
  for (const [bytes, mime, filename] of [
    ["text", "text/plain", "text.html"], ["<svg/>", "image/svg+xml", "x.svg"], ["%PDF-1.7\ntruncated", "application/pdf", "x.pdf"],
    ["bad\0text", "text/plain", "x.txt"], [new Uint8Array([0xc3,0x28]), "text/plain", "x.txt"], ["<script>", "application/pdf", "x.pdf"]
  ]) await assert.rejects(policy.inspect(new Blob([bytes], { type: mime }), filename), { code: "JOURNAL_ATTACHMENT_INVALID" });
  await assert.rejects(policy.inspect({ type: "text/plain", size: policy.LIMITS.maxFileBytes + 1, slice() {} }, "large.txt"));
});
test("attachment PM insertion/duplicate/delete uses stable IDs, shared media, history and safe filename DOM", async (t) => {
  const c = await setup(t, "attachment"), blob = new Blob(["private text"], { type: "text/plain" }), inspected = await policy.inspect(blob, "memo.txt");
  const attrs = { mediaId: "attachment-a", ...inspected }; delete attrs.sha256;
  assert.equal(c.run(pm.elements.insert("attachment", { attachment: attrs })), true);
  const inserted = c.state.doc.toJSON(), ref = c.model.mediaReferences(c.saved())[0]; c.node(ref.nodeId);
  const selected = pm.elements.selectedReference(c.state, c.pair.journal.id);
  assert.equal(selected.mediaId, "attachment-a"); assert.equal(c.run(pm.elements.updateCaption({ journalId: c.pair.journal.id, reference: selected, caption: "bad" })), false);
  assert.equal(c.run(pm.elements.setPlacement({ journalId: c.pair.journal.id, reference: selected, placement: free() })), false);
  c.run(pm.elements.duplicate({ journalId: c.pair.journal.id, reference: selected })); assert.notEqual(c.state.selection.node.attrs.id, ref.nodeId); assert.equal(c.state.selection.node.attrs.mediaId, "attachment-a");
  c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), inserted);
  c.run(pm.elements.remove({ journalId: c.pair.journal.id, reference: selected })); c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), inserted);
  const dom = new JSDOM("<div></div>"); t.after(() => dom.window.close());
  const rendered = pm.DOMSerializer.fromSchema(pm.schema).serializeNode(c.state.selection.node, { document: dom.window.document });
  assert.equal(rendered.textContent, "memo.txt"); assert.equal(rendered.querySelector("iframe,a,embed"), null);
  assert.ok(pm.plainText(c.saved(), { model: c.model }).includes("[attachment: memo.txt]"));
});
test("attachment commit and ZIP restore preserve Blob and exact metadata, rejecting another owner or forged bytes", async (t) => {
  const c = await setup(t, "attachment"), blob = new Blob(["durable attachment\nČć"], { type: "text/plain" }), inspected = await policy.inspect(blob, "memo.txt");
  const record = { id: "attachment-a", entityType: "journal", entityId: c.pair.journal.id, journalId: c.pair.journal.id, kind: "attachment", blob, ...inspected };
  c.run(pm.elements.insert("attachment", { attachment: { mediaId: record.id, filename: record.filename, byteSize: record.byteSize, mimeType: record.mimeType } }));
  const doc = c.saved(); c.model.validateDocument(doc);
  await assert.rejects(c.repo.saveDocument(c.pair.journal.id, doc, { expectedRevision: 0, stagedMedia: [{ ...record, journalId: "foreign", entityId: "foreign" }] }));
  await c.repo.saveDocument(c.pair.journal.id, doc, { expectedRevision: 0, stagedMedia: [record] });
  assert.equal(await (await c.repo.getMedia(c.pair.journal.id, record.id)).blob.text(), await blob.text());
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options); assert.equal(validated.stores.media[0].filename, "memo.txt");
  const restored = await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options); assert.equal(restored.parity.valid, true);
  assert.equal(await (await c.database.table("media").get(record.id)).blob.text(), await blob.text());
  const unsafe = clone(doc); unsafe.flow.find((node) => node.type === "journal_attachment").attrs.placement = free(); assert.throws(() => c.model.validateDocument(unsafe));
});
