"use strict";
// White-box data, codec and geometry checks. No browser, UI actions or click simulation.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const frames = require("../../js/journal/data/journal-photo-frames");
const rich = require("../../js/journal/richtext");
require("../../js/journal/data/journal.model");
const model = globalThis.MentorJournalData.Model;
const clone = (value) => JSON.parse(JSON.stringify(value));
const imageAttrs = (frameKey) => ({ mediaId: "photo-media", caption: "Saved photo", intrinsicWidth: 1200, intrinsicHeight: 800, ...(frameKey ? { frameKey } : {}) });
function stateWithPhoto(frameKey) {
  const document = rich.toRichDocument(model.withPrototypeText(model.createDocument("photo-journal"), { leftRaw: "Before", rightRaw: "After" }), { model });
  let state = rich.createState(document, { model });
  rich.elements.insert("image", { images: [imageAttrs(frameKey)] })(state, (tr) => { state = rich.applyTransaction(state, tr).state; });
  return { document, get state() { return state; }, run(command) { command(state, (tr) => { state = rich.applyTransaction(state, tr).state; }); } };
}
test("frame catalog contains ten immutable local options with valid apertures and unchanged legacy geometry", () => {
  assert.equal(frames.entries.length, 10); assert.equal(Object.isFrozen(frames.entries), true);
  assert.equal(frames.get(null), frames.entries[0]); assert.equal(Object.isFrozen(frames.get(null)), true);
  assert.deepEqual(frames.get(null).window, rich.Placement.PHOTO_WINDOW); assert.equal(frames.get(null).aspect, 1.5);
  for (const frame of frames.entries) {
    assert.ok(Object.isFrozen(frame.window)); assert.equal(frames.has(frame.key), true);
    for (const key of ["x", "y", "width", "height"]) assert.ok(frame.window[key] > 0 && frame.window[key] < 1);
    assert.ok(frame.window.x + frame.window.width <= 1); assert.ok(frame.window.y + frame.window.height <= 1);
    const bytes = fs.readFileSync(path.resolve(__dirname, "../..", frame.src));
    assert.deepEqual([...bytes.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
    assert.equal(bytes.readUInt32BE(16) / bytes.readUInt32BE(20), frame.aspect);
  }
});
test("image attributes whitelist frame keys and codec preserves old omission without a schema migration", () => {
  for (const frame of frames.entries) assert.doesNotThrow(() => rich.MediaPolicy.validateImageAttributes({ ...imageAttrs(frame.key), id: "photo-node" }));
  for (const frameKey of ["../frame.png", "https://example.com/image.png", "unknown", {}, 5])
    assert.throws(() => rich.MediaPolicy.validateImageAttributes({ ...imageAttrs(), id: "photo-node", frameKey }), { code: "JOURNAL_MEDIA_INVALID" });
  const old = stateWithPhoto(), saved = rich.withRichContent(old.document, old.state.doc, { model });
  const photo = saved.flow.find((node) => node.type === "journal_image");
  assert.equal(Object.hasOwn(photo.attrs, "frameKey"), false);
  const reloaded = rich.createState(clone(saved), { model });
  assert.deepEqual(rich.withRichContent(saved, reloaded.doc, { model }).flow, saved.flow);
  const invalid = clone(saved); invalid.flow.find((node) => node.type === "journal_image").attrs.frameKey = "remote.png";
  assert.throws(() => model.validateDocument(invalid));
});
test("selected frame survives canonical codec reload and native undo/redo without changing its photo bytes or text", () => {
  const value = stateWithPhoto("frame-6"), content = clone(value.state.doc.toJSON());
  value.run(rich.commands.undo); assert.equal(value.state.doc.toJSON().content.some((node) => node.type === "journal_image"), false);
  value.run(rich.commands.redo); assert.deepEqual(clone(value.state.doc.toJSON()), content);
  const saved = rich.withRichContent(value.document, value.state.doc, { model });
  assert.equal(saved.flow.find((node) => node.type === "journal_image").attrs.frameKey, "frame-6");
  const again = rich.createState(JSON.parse(JSON.stringify(saved)), { model });
  assert.equal(again.doc.toJSON().content.find((node) => node.type === "journal_image").attrs.frameKey, "frame-6");
  assert.deepEqual(saved.legacyCapture, value.document.legacyCapture);
  assert.ok(rich.plainText(saved, { model }).includes("BeforeAfter"));
});
test("new frame rotation and edge fitting keep its full photo inside the owning page and preserve legacy fitting", () => {
  const rect = { x: -.15, y: .8, width: 1.3, height: .9 };
  for (const frame of frames.entries) for (const angle of [-90, -35, 0, 35, 90]) {
    const fit = rich.Placement.fitPhoto(rect, angle, 300, 400, frame);
    const box = rich.Placement.photoEnvelope(fit, angle, 300, 400, frame);
    const x = (fit.x + fit.width / 2) * 300 + box.offsetX, y = (fit.y + fit.height / 2) * 400 + box.offsetY;
    assert.ok(x - box.photoX >= -1e-6 && x + box.photoX <= 300 + 1e-6);
    assert.ok(y - box.photoY >= -1e-6 && y + box.photoY <= 400 + 1e-6);
  }
  assert.deepEqual(rich.Placement.fitPhoto(rect, 35, 300, 400), rich.Placement.fitPhoto(rect, 35, 300, 400, frames.get(null)));
});
test("screen-to-column conversion includes animated stage scale, workspace zoom and direct-page zoom", () => {
  const win = { MentorJournalBookLayout: require("../../js/journal/services/journal-book-layout"), getComputedStyle: () => ({ width: "1000px" }) };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../js/journal/services/journal-rich-editor.js"), "utf8"), { window: win });
  const editor = Object.create(win.MentorJournalRichEditor.prototype);
  let scale = 1, hidden = false;
  editor.viewport = { clientWidth: 1000, clientHeight: 400, getBoundingClientRect: () => ({ left: 100, width: hidden ? 0 : 1000 * scale, height: hidden ? 0 : 400 * scale }) };
  editor.geometry = { width: 1000, stride: 535, gap: 70 }; editor.page = { shift: 0, startPage: 1, visibleColumns: 2 }; editor.getScale = () => 1;
  for (const rendered of [.8, .85, .9, .99, 1, .6 * .8, .6 * .7 * .9]) {
    scale = rendered;
    assert.equal(editor.columnAtScreenX(100 + 535 * scale), 1);
    assert.equal(editor.columnAtScreenX(100 + 100 * scale), 0);
  }
  hidden = true; assert.equal(editor.placementMetrics({ dom: {} }), null);
});

test("prepared image insertion reuses validated bytes only for its original context, owner and immutable Blob list", async () => {
  const win = { MentorJournalRichText: rich, MentorJournalData: { MediaPolicy: rich.MediaPolicy } };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../js/journal/services/journal-rich-editor.js"), "utf8"), { window: win });
  const editor = Object.create(win.MentorJournalRichEditor.prototype);
  const value = stateWithPhoto(), owner = { journalId: "photo-journal", documentId: value.document.id, token: "owner-token" };
  let currentOwner = owner, staged = 0, inserted = null;
  editor.editable = true; editor.document = value.document; editor.view = { state: value.state };
  editor.insertionContext = { journalId: owner.journalId, documentId: owner.documentId, bookmark: value.state.selection.getBookmark() };
  editor.getMediaContext = () => currentOwner;
  editor.stageMedia = () => { staged++; }; editor.insertElement = (_type, options) => { inserted = options; return true; };
  const record = await require("./image-test-helpers").record(owner.journalId);
  const files = Object.freeze([record.blob]);
  const draft = Object.freeze({ records: Object.freeze([record]), mediaContext: {
    context: editor.insertionContext, isCurrent: () => currentOwner === owner
  } });
  assert.equal(await editor.importImages(files, "frame-4", draft), true);
  assert.equal(staged, 1); assert.equal(inserted.images[0].frameKey, "frame-4");
  assert.equal(record.blob, files[0]);
  await assert.rejects(editor.importImages([new Blob(["changed"], { type: "image/png" })], "frame-4", draft), { code: "JOURNAL_MEDIA_INVALID" });
  currentOwner = { ...owner, token: "new-owner-token" };
  await assert.rejects(editor.importImages(files, "frame-4", draft), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
  assert.equal(staged, 1);
});

test("projected photos retain page-relative coordinates while the book changes width and screen position", () => {
  const win = { MentorJournalRichText: rich, MentorJournalData: { Placement: rich.Placement, PhotoFrames: frames },
    MentorJournalBookLayout: require("../../js/journal/services/journal-book-layout"), getComputedStyle: () => ({ width: "1000px" }) };
  for (const name of ["journal-rich-editor.js", "journal-positioned-view.js"])
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../js/journal/services", name), "utf8"), { window: win });
  const editor = Object.create(win.MentorJournalRichEditor.prototype);
  let scale = 1, left = 100;
  editor.viewport = { clientWidth: 1000, clientHeight: 400,
    get offsetLeft() { throw new Error("An animated viewport offset must not be captured in pixels"); },
    get offsetTop() { throw new Error("An animated viewport offset must not be captured in pixels"); },
    getBoundingClientRect: () => ({ left, width: 1000 * scale, height: 400 * scale }) };
  editor.geometry = { width: 1000, stride: 535, gap: 70 };
  editor.page = { shift: 0, startPage: 1, visibleColumns: 2 };
  editor.view = { state: { doc: { descendants() {} } } };
  editor.getSelectedElement = () => null;
  editor.layer = { style: new Proxy({}, { set() { throw new Error("The media layer must share live CSS page geometry"); } }) };
  editor.guides = {}; editor.placementController = { render() {}, frame: { dataset: {} } };
  const photo = Object.create(win.MentorJournalPositionedView.prototype);
  photo.node = { type: { name: "journal_image" }, attrs: { id: "fixed-photo", frameKey: "frame-4",
    placement: { mode: "free", rect: { x: .2, y: .3, width: .3, height: .3 }, aspectRatioLocked: true } } };
  const saved = JSON.stringify(photo.node.attrs);
  photo.free = true; photo.portal = { style: {}, hidden: false };
  photo.dom = { getBoundingClientRect: () => ({ left: left + 535 * scale }) };
  editor.mediaViews = new Set([photo]);
  let first;
  for (const state of [[.8, 50], [.9, 120], [1, 150], [.6, 70], [1, 150]]) {
    [scale, left] = state;
    editor.projectMedia();
    const position = { ...photo.portal.style };
    first ||= position;
    assert.deepEqual(position, first, "opening geometry must not move or resize a saved photo within its page");
    assert.equal(photo.metrics.anchorColumn, 1);
    assert.equal(photo.portal.hidden, false);
    assert.equal(JSON.stringify(photo.node.attrs), saved, "projection must leave saved positioning data intact");
  }
});
