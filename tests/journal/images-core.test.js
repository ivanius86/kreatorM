"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { JSDOM } = require("jsdom");
const pm = require("../../js/journal/richtext/index.js"), policy = pm.MediaPolicy;
const { fixture, clone } = require("./journal-test-helpers.js");
const { png, jpeg } = require("./image-test-helpers");
const inputImage = (mediaId = "media-one", caption = "Photo") => ({ mediaId, caption, intrinsicWidth: 1, intrinsicHeight: 1 });
async function setup(t) {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Images" });
  const document = pm.toRichDocument(c.model.withPrototypeText(pair.document, { leftRaw: "abc", rightRaw: "def" }), { model: c.model });
  let state = pm.createState(document, { model: c.model });
  return { ...c, document, journal: pair.journal, get state() { return state; },
    apply(tr) { const next = pm.applyTransaction(state, tr); state = next.state; return next; },
    run(command) { return command(state, (tr) => { state = pm.applyTransaction(state, tr).state; }); },
    select(from, to = from) { state = state.apply(state.tr.setSelection(pm.TextSelection.create(state.doc, from, to))); },
    node(id) { let position; state.doc.descendants((node, at) => { if (node.attrs.id === id) position = at; }); state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, position))); },
    saved() { return pm.withRichContent(document, state.doc, { model: c.model }); }
  };
}
test("policy inspects real PNG bytes, checks signatures and caps without trusting filename or MIME", async () => {
  const blob = new Blob([png], { type: "image/png" });
  const inspected = await policy.inspect(blob);
  assert.equal(inspected.width, 1); assert.equal(inspected.height, 1);
  assert.match(inspected.sha256, /^[a-f0-9]{64}$/);
  assert.equal(inspected.byteSize, png.length);
  for (const invalid of [new Blob([png], { type: "image/jpeg" }), new Blob(["<svg/>"], { type: "image/svg+xml" }), new Blob([png.subarray(0, 30)], { type: "image/png" }), new Blob(["remote https://example.invalid/x"], { type: "image/png" })]) await assert.rejects(policy.inspect(invalid), { code: "JOURNAL_MEDIA_INVALID" });
  const damaged = Buffer.from(png); damaged[damaged.length - 5] ^= 1;
  await assert.rejects(policy.inspect(new Blob([damaged], { type: "image/png" })), { code: "JOURNAL_MEDIA_INVALID" });
  assert.throws(() => policy.validateDimensions(12001, 1)); assert.throws(() => policy.validateDimensions(6000, 5000));
  assert.throws(() => policy.validateBatch(Array(9).fill(blob))); assert.throws(() => policy.validateCaption("x".repeat(201)));
  assert.equal(Object.isFrozen(policy.SYMBOLS), true);
});
test("policy inspects existing real WebP fixture and supports FileReader fallback", async () => {
  const file = fs.readFileSync(path.resolve(__dirname, "../../assets/journal/book-prototype/frames/frame_000.webp"));
  const value = await policy.inspect(new Blob([file], { type: "image/webp" }));
  assert.equal(value.width, 1280); assert.equal(value.height, 850);
  class Reader { readAsArrayBuffer() { this.result = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength); this.onload(); } }
  const fake = { type: "image/png", size: png.length, slice() {} };
  const result = await policy.inspect(fake, { FileReaderCtor: Reader });
  assert.equal(result.width, 1);
});
test("policy accepts a real JPEG and rejects its truncated or forged scan", async () => {
  const value = await policy.inspect(new Blob([jpeg], { type: "image/jpeg" }));
  assert.equal(value.width, 1); assert.equal(value.height, 1);
  await assert.rejects(policy.inspect(new Blob([jpeg.subarray(0, jpeg.length - 4)], { type: "image/jpeg" })), { code: "JOURNAL_MEDIA_INVALID" });
});
test("batch image insertion preserves selection text, order, IDs and one native history", async (t) => {
  const c = await setup(t); c.select(2, 4);
  const before = c.state.doc.toJSON();
  assert.equal(c.run(pm.elements.insert("image", { images: [inputImage("one", "First"), inputImage("two", "Second")] })), true);
  assert.equal(c.state.doc.textContent, "abcdef");
  const after = c.state.doc.toJSON();
  assert.deepEqual(after.content.filter((node) => node.type === "journal_image").map((node) => node.attrs.mediaId), ["one", "two"]);
  const refs = c.model.imageReferences(c.saved()); assert.equal(refs.length, 2); assert.notEqual(refs[0].nodeId, refs[1].nodeId);
  assert.equal(c.state.selection instanceof pm.TextSelection, true);
  c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
  c.run(pm.commands.redo); assert.deepEqual(c.state.doc.toJSON(), after);
});
test("image caption, duplicate/shared media, stale refs and undo use the current stable node", async (t) => {
  const c = await setup(t); c.run(pm.elements.insert("image", { images: [inputImage()] }));
  const original = c.model.imageReferences(c.saved())[0]; c.node(original.nodeId);
  const ref = pm.elements.selectedReference(c.state, c.document.journalId);
  assert.equal(ref.mediaId, "media-one");
  assert.equal(c.run(pm.elements.updateCaption({ journalId: "foreign", reference: ref, caption: "bad" })), false);
  assert.equal(c.run(pm.elements.updateCaption({ journalId: c.document.journalId, reference: ref, caption: "<script>plain caption</script>" })), true);
  assert.equal(c.state.selection.node.attrs.caption, "<script>plain caption</script>");
  const captioned = c.state.doc.toJSON();
  c.run(pm.elements.duplicate({ journalId: c.document.journalId, reference: ref }));
  assert.equal(c.state.selection.node.attrs.mediaId, ref.mediaId);
  assert.notEqual(c.state.selection.node.attrs.id, ref.nodeId);
  assert.equal(c.run(pm.elements.remove({ journalId: c.document.journalId, reference: ref })), false);
  c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), captioned);
  c.run(pm.commands.undo); assert.equal(c.state.selection.node.attrs.caption, "Photo");
});
test("strict model validates recursive flow image media ownership and dimensions while preserving legacy positioned rules", async (t) => {
  const c = await setup(t); c.run(pm.elements.insert("image", { images: [inputImage()] }));
  const document = c.saved(), blob = new Blob([png], { type: "image/png" }), inspected = await policy.inspect(blob);
  const media = { id: "media-one", entityType: "journal", entityId: document.journalId, journalId: document.journalId, kind: "image", blob, ...inspected };
  const stores = { journals: [c.journal], journalDocuments: [document], media: [media] };
  assert.doesNotThrow(() => c.model.validateStores(stores));
  for (const mutation of [
    (m) => { m.journalId = "foreign"; m.entityId = "foreign"; }, (m) => { m.width = 2; }, (m) => { m.sha256 = "bad"; }, (m) => { m.kind = "audio"; }, (m) => { m.byteSize++; }
  ]) { const changed = { ...media }; mutation(changed); assert.throws(() => c.model.validateStores({ ...stores, media: [changed] })); }
  assert.throws(() => c.model.validateStores({ ...stores, media: [] }));
  const nested = clone(document); nested.flow = [{ type: "blockquote", attrs: { id: "wrapper" }, content: nested.flow }];
  assert.equal(c.model.imageReferences(nested).length, 1);
  assert.doesNotThrow(() => c.model.validateStores({ ...stores, journalDocuments: [nested] }));
  const unsafe = clone(document); unsafe.flow.find((node) => node.type === "journal_image").attrs.src = "javascript:bad()";
  assert.throws(() => c.model.validateDocument(unsafe));
});
test("symbols use only the shared catalog; image DOM cannot import arbitrary media or URLs", async (t) => {
  const c = await setup(t); c.run(pm.elements.insert("symbols", { symbolKey: "heart" }));
  assert.ok(pm.plainText(c.saved(), { model: c.model }).includes("♡"));
  assert.equal(c.run(pm.elements.insert("symbols", { symbolKey: "<svg>" })), false);
  c.run(pm.elements.insert("image", { images: [inputImage()] }));
  const image = c.state.doc.toJSON().content.find((node) => node.type === "journal_image");
  const dom = new JSDOM('<div><img src="https://example.invalid/x"><figure data-journal-element="image" data-media-id="forged"><figcaption>Caption</figcaption></figure><div data-journal-symbol="star">✦</div></div>');
  t.after(() => dom.window.close());
  const parsed = pm.DOMParser.fromSchema(pm.schema).parseSlice(dom.window.document.body.firstChild);
  const clean = pm.freshPastedSlice(parsed);
  assert.equal(JSON.stringify(clean.toJSON()).includes("journal_image"), false);
  const rendered = pm.DOMSerializer.fromSchema(pm.schema).serializeNode(pm.schema.nodeFromJSON(image), { document: dom.window.document });
  assert.equal(rendered.tagName, "FIGURE"); assert.equal(rendered.querySelector("img"), null); assert.equal(rendered.outerHTML.includes("src="), false);
  c.node(image.attrs.id);
  const anchor = pm.captureContentAnchor(c.state.doc, c.state.selection.from, "before");
  assert.equal(anchor.nodeId, image.attrs.id); assert.equal(pm.resolveContentAnchor(c.state.doc, anchor), c.state.selection.from);
});
