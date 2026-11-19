"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), { JSDOM } = require("jsdom");
const pm = require("../../js/journal/richtext/index.js"), policy = pm.AVPolicy;
const { fixture, clone } = require("./journal-test-helpers.js");
function wav() {
  const bytes = Buffer.alloc(44 + 16000);
  bytes.write("RIFF"); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write("WAVEfmt ", 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(16000, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36); bytes.writeUInt32LE(16000, 40);
  return new Blob([bytes], { type: "audio/wav" });
}
const attrs = (kind, overrides = {}) => ({ mediaId: `${kind}-media`, caption: `${kind} caption`, duration: 1, durationEstimated: false, ...(kind === "video" ? { intrinsicWidth: 640, intrinsicHeight: 360 } : {}), ...overrides });
async function setup(t) {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "AV" });
  const document = pm.toRichDocument(c.model.withPrototypeText(pair.document, { leftRaw: "abc", rightRaw: "def" }), { model: c.model });
  let state = pm.createState(document, { model: c.model });
  return { ...c, document, journal: pair.journal, get state() { return state; },
    run(command) { return command(state, (tr) => { state = pm.applyTransaction(state, tr).state; }); },
    select(from, to = from) { state = state.apply(state.tr.setSelection(pm.TextSelection.create(state.doc, from, to))); },
    node(id) { let position; state.doc.descendants((node, at) => { if (node.attrs.id === id) position = at; }); state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, position))); },
    saved() { return pm.withRichContent(document, state.doc, { model: c.model }); }
  };
}
test("AV policy reads real PCM WAV and rejects mismatched signatures, durations, sizes and missing payloads", async () => {
  const blob = wav(), inspected = await policy.inspect(blob, "audio");
  assert.equal(inspected.mimeType, "audio/wav"); assert.equal(inspected.byteSize, 16044); assert.match(inspected.sha256, /^[a-f0-9]{64}$/);
  const bytes = new Uint8Array(await blob.arrayBuffer()); bytes[40] = 0xff;
  await assert.rejects(policy.inspect(new Blob([bytes], { type: "audio/wav" }), "audio"), { code: "JOURNAL_MEDIA_INVALID" });
  for (const candidate of [new Blob(["<script>"], { type: "audio/mpeg" }), new Blob(["ID3"], { type: "audio/mpeg" }), new Blob(["bad"], { type: "video/mp4" }), new Blob(["bad"], { type: "audio/webm" }), new Blob(["bad"], { type: "audio/ogg" })]) await assert.rejects(policy.inspect(candidate, candidate.type.startsWith("video") ? "video" : "audio"));
  await assert.rejects(policy.inspect(blob, "video"));
  assert.throws(() => policy.validateBlob({ size: policy.LIMITS.maxAudioBytes + 1, type: "audio/wav", slice() {} }, "audio"));
  for (const duration of [0, Infinity, NaN, 601]) assert.throws(() => policy.validateDuration("audio", duration));
  assert.throws(() => policy.validateDuration("video", 301));
  assert.equal(policy.LIMITS.maxRecordingDuration, 300); assert.equal(Object.isFrozen(policy.MIME_TYPES.audio), true);
});
test("practical MP4/WebM container signatures accept bounded boxes and recorder codec MIME parameters", async () => {
  const box = (name, data) => { const b = Buffer.alloc(data.length + 8); b.writeUInt32BE(b.length); b.write(name, 4); data.copy(b, 8); return b; };
  const mp4 = Buffer.concat([box("ftyp", Buffer.from("isom\0\0\0\0")), box("moov", Buffer.from([0])), box("mdat", Buffer.from([1]))]);
  assert.equal((await policy.inspect(new Blob([mp4], { type: "video/mp4" }), "video")).byteSize, mp4.length);
  const damaged = Buffer.from(mp4); damaged.writeUInt32BE(999999, 0);
  await assert.rejects(policy.inspect(new Blob([damaged], { type: "video/mp4" }), "video"));
  const webm = Buffer.from([0x1a,0x45,0xdf,0xa3,0x87,0x42,0x82,0x84,0x77,0x65,0x62,0x6d,0x18,0x53,0x80,0x67,0xff,0x00]);
  const value = await policy.inspect(new Blob([webm], { type: "audio/webm;codecs=opus" }), "audio");
  assert.equal(value.mimeType, "audio/webm;codecs=opus");
});
for (const kind of ["audio", "video"]) {
  test(`${kind} insertion preserves selected text, supports guarded caption/duplicate/delete and one PM history`, async (t) => {
    const c = await setup(t); c.select(2, 4); const before = c.state.doc.toJSON();
    assert.equal(c.run(pm.elements.insert(kind, { media: attrs(kind) })), true);
    const inserted = c.state.doc.toJSON(); assert.equal(c.state.doc.textContent, "abcdef");
    const refs = c.model.mediaReferences(c.saved()); assert.equal(refs.length, 1); assert.equal(refs[0].kind, kind);
    assert.equal(c.model.imageReferences(c.saved()).length, 0);
    c.node(refs[0].nodeId); const ref = pm.elements.selectedReference(c.state, c.document.journalId);
    assert.equal(ref.mediaId, `${kind}-media`);
    assert.equal(c.run(pm.elements.updateCaption({ journalId: "foreign", reference: ref, caption: "bad" })), false);
    assert.equal(c.run(pm.elements.updateCaption({ journalId: c.document.journalId, reference: ref, caption: "new caption" })), true);
    const captioned = c.state.doc.toJSON();
    c.run(pm.elements.duplicate({ journalId: c.document.journalId, reference: ref }));
    assert.equal(c.state.selection.node.attrs.mediaId, ref.mediaId); assert.notEqual(c.state.selection.node.attrs.id, ref.nodeId);
    assert.equal(c.run(pm.elements.remove({ journalId: c.document.journalId, reference: ref })), false);
    c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), captioned);
    c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), inserted);
    c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
    c.run(pm.commands.redo); assert.deepEqual(c.state.doc.toJSON(), inserted);
    assert.ok(pm.plainText(c.saved(), { model: c.model }).includes(`[${kind}: ${kind} caption]`));
  });
}
test("strict AV record/store checks match owner, kind, duration, estimated flag and dimensions", async (t) => {
  const c = await setup(t); c.run(pm.elements.insert("audio", { media: attrs("audio", { durationEstimated: true }) }));
  const document = c.saved(), blob = wav(), inspected = await policy.inspect(blob, "audio");
  const record = { id: "audio-media", journalId: document.journalId, entityId: document.journalId, entityType: "journal", kind: "audio", blob, ...inspected, duration: 1, durationEstimated: true };
  const stores = { journals: [c.journal], journalDocuments: [document], media: [record] };
  assert.doesNotThrow(() => c.model.validateStores(stores)); assert.equal(c.model.validateMediaRecord(record), record);
  for (const change of [
    { journalId: "foreign", entityId: "foreign" }, { duration: 2 }, { durationEstimated: false }, { sha256: "bad" }, { kind: "video" }, { byteSize: 1 }
  ]) assert.throws(() => c.model.validateStores({ ...stores, media: [{ ...record, ...change }] }));
  const unsafe = clone(document); unsafe.flow.find((node) => node.type === "journal_audio").attrs.src = "javascript:bad()";
  assert.throws(() => c.model.validateDocument(unsafe));
  assert.equal(c.run(pm.elements.insert("video", { media: attrs("video", { intrinsicWidth: 99999 }) })), false);
  assert.equal(c.run(pm.elements.insert("audio", { media: attrs("audio", { duration: Infinity }) })), false);
});
test("AV atoms serialize without remote sources or external import rules and retain distinct reading anchors", async (t) => {
  const c = await setup(t); c.run(pm.elements.insert("audio", { media: attrs("audio") })); c.run(pm.elements.insert("video", { media: attrs("video") }));
  const dom = new JSDOM('<div><audio src="https://example.invalid/a"></audio><video src="javascript:x"></video><figure data-journal-element="audio" data-media-id="forged"></figure></div>'); t.after(() => dom.window.close());
  const parsed = pm.DOMParser.fromSchema(pm.schema).parseSlice(dom.window.document.body.firstChild);
  assert.equal(JSON.stringify(parsed.toJSON()).includes("journal_audio"), false); assert.equal(JSON.stringify(parsed.toJSON()).includes("journal_video"), false);
  for (const ref of c.model.mediaReferences(c.saved())) {
    c.node(ref.nodeId); const element = pm.DOMSerializer.fromSchema(pm.schema).serializeNode(c.state.selection.node, { document: dom.window.document });
    assert.equal(element.tagName, "FIGURE"); assert.equal(element.querySelector("audio,video,source"), null); assert.equal(element.outerHTML.includes("src="), false);
    const anchor = pm.captureContentAnchor(c.state.doc, c.state.selection.from, "before"); assert.equal(anchor.nodeId, ref.nodeId);
    assert.equal(pm.resolveContentAnchor(c.state.doc, anchor), c.state.selection.from);
  }
});
