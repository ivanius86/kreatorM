"use strict";
// White-box editor/controller transactions; no browser, DOM or simulated UI clicks.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const rich = require("../../js/journal/richtext"), images = require("./image-test-helpers");
require("../../js/journal/data/journal.model");
const model = globalThis.MentorJournalData.Model;
const clone = (value) => JSON.parse(JSON.stringify(value));
function runtime() {
  const win = { MentorJournalRichText: rich, MentorJournalData: { MediaPolicy: rich.MediaPolicy } };
  for (const name of ["journal-rich-editor.js", "journal-placement-controller.js", "journal-media-views.js"])
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../js/journal/services", name), "utf8"), { window: win });
  return win;
}
async function fixture() {
  const win = runtime(), record = await images.record("photo-owner", "original-media");
  let document = rich.toRichDocument(model.withPrototypeText(model.createDocument("photo-owner"), { leftRaw: "Before", rightRaw: "After" }), { model });
  let state = rich.createState(document, { model });
  rich.elements.insert("image", { images: [{ mediaId: record.id, caption: "Keep caption", intrinsicWidth: record.width, intrinsicHeight: record.height,
    frameKey: "frame-2", placement: { mode: "free", rect: { x: .2, y: .25, width: .4, height: .3 }, aspectRatioLocked: true, locked: true } }] })(state,
    (tr) => { state = rich.applyTransaction(state, tr).state; });
  let position; state.doc.descendants((node, at) => { if (node.type.name === "journal_image") position = at; });
  state = state.apply(state.tr.setSelection(rich.NodeSelection.create(state.doc, position)));
  document = rich.withRichContent(document, state.doc, { model });
  const editor = Object.create(win.MentorJournalRichEditor.prototype);
  let owner = { journalId: document.journalId, documentId: document.id, token: "owner-token" };
  editor.editable = true; editor.document = document; editor.view = { state }; editor.imageReplacementGeneration = 0;
  editor.getMediaContext = () => owner; editor.getMedia = async () => record;
  const staged = []; editor.stageMedia = (records) => staged.push(...records);
  editor.dispatch = (tr) => {
    editor.view.state = rich.applyTransaction(editor.view.state, tr).state;
    editor.document = rich.withRichContent(editor.document, editor.view.state.doc, { model }); return true;
  };
  return { editor, record, staged, reference: editor.getSelectedElement(), changeOwner() { owner = { ...owner, token: "another-owner" }; } };
}

test("a valid direct photo drag prevents native selection before installing its first pointer session", () => {
  const win = runtime(), controller = Object.create(win.MentorJournalPlacementController.prototype), calls = [];
  controller.getContext = () => ({ placement: { rect: { x: .2, y: .2, width: .3, height: .3 } } });
  controller.layer = {}; controller.capture = () => calls.push("capture");
  controller.begin({ button: 0, pointerId: 7, clientX: 100, clientY: 120,
    preventDefault() { calls.push("preventDefault"); }, stopPropagation() { calls.push("stopPropagation"); } }, { focus() { calls.push("focus"); } });
  assert.deepEqual(calls, ["preventDefault", "stopPropagation", "focus"]);
  assert.equal(controller.active.pointerId, 7); assert.equal(controller.active.direct, true);
  assert.equal(controller.active.captureTarget, controller.layer);
});

test("the photo node view owns native pointer/mouse/drag handling while normal click handling remains available", () => {
  const win = runtime(), view = Object.create(win.MentorJournalMediaViews.ImageView.prototype);
  let editable = true; view.options = { isEditable: () => editable };
  const target = { closest: () => null };
  for (const type of ["pointerdown", "mousedown", "dragstart"]) assert.equal(view.stopEvent({ type, target }), true);
  assert.equal(view.stopEvent({ type: "click", target }), false);
  editable = false; assert.equal(view.stopEvent({ type: "mousedown", target }), false);
});

test("Edit captures the existing owned photo and frame without changing the document or staging bytes", async () => {
  const { editor, record, staged, reference } = await fixture(), before = clone(editor.document);
  const context = editor.captureImageEdit(reference);
  assert.ok(context.isCurrent()); assert.equal(context.attributes.frameKey, "frame-2");
  assert.equal(await context.load(), record);
  assert.deepEqual(clone(editor.document), before); assert.equal(staged.length, 0);
});

test("applying only a frame change keeps photo identity, caption, position and media through undo/redo and codec reload", async () => {
  const { editor, record, staged, reference } = await fixture(), before = clone(editor.view.state.selection.node.attrs);
  const context = editor.captureImageEdit(reference), capture = clone(editor.document.legacyCapture);
  const draft = { records: [await context.load()], mediaContext: context };
  assert.equal(await editor.replaceImage(reference, record.blob, { frameKey: "frame-6", draft }), true);
  const after = clone(editor.view.state.selection.node.attrs);
  assert.deepEqual(after, { ...before, frameKey: "frame-6" }); assert.equal(staged.length, 0);
  rich.commands.undo(editor.view.state, editor.dispatch); assert.deepEqual(clone(editor.view.state.selection.node.attrs), before);
  rich.commands.redo(editor.view.state, editor.dispatch); assert.deepEqual(clone(editor.view.state.selection.node.attrs), after);
  const reloaded = rich.createState(clone(editor.document), { model });
  let saved; reloaded.doc.descendants((node) => { if (node.type.name === "journal_image") saved = node.attrs; });
  assert.deepEqual(clone(saved), after); assert.deepEqual(clone(editor.document.legacyCapture), capture);
  assert.ok(rich.plainText(editor.document, { model }).includes("BeforeAfter"));
});

test("applying a prepared replacement and a frame change uses one transaction and stages only the new photo", async () => {
  const { editor, staged, reference } = await fixture(), before = clone(editor.view.state.selection.node.attrs);
  const context = editor.captureImageEdit(reference), replacement = await images.record("photo-owner", "replacement-media");
  const draft = { records: [replacement], mediaContext: context };
  assert.equal(await editor.replaceImage(reference, replacement.blob, { frameKey: "frame-9", draft }), true);
  assert.equal(staged.length, 1); assert.equal(staged[0], replacement);
  assert.deepEqual(clone(editor.view.state.selection.node.attrs), { ...before, mediaId: replacement.id, frameKey: "frame-9" });
  rich.commands.undo(editor.view.state, editor.dispatch); assert.deepEqual(clone(editor.view.state.selection.node.attrs), before);
});

test("closed or stale photo editing cannot load, stage or apply the old draft", async () => {
  const { editor, record, staged, reference, changeOwner } = await fixture(), before = clone(editor.document);
  const context = editor.captureImageEdit(reference), draft = { records: [record], mediaContext: context };
  context.invalidate();
  await assert.rejects(context.load(), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
  await assert.rejects(editor.replaceImage(reference, record.blob, { frameKey: "frame-5", draft }), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
  const newer = editor.captureImageEdit(reference); changeOwner();
  await assert.rejects(newer.load(), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
  assert.equal(staged.length, 0); assert.deepEqual(clone(editor.document), before);
});

test("an unchanged Apply creates neither a history transaction nor a duplicate media record", async () => {
  const { editor, record, staged, reference } = await fixture(), state = editor.view.state;
  const context = editor.captureImageEdit(reference);
  assert.equal(await editor.replaceImage(reference, record.blob, { frameKey: "frame-2", draft: { records: [record], mediaContext: context } }), true);
  assert.equal(editor.view.state, state); assert.equal(staged.length, 0);
});

test("the pinned photo editor survives caret, text and placement changes and Apply preserves the text selection", async () => {
  const { editor, record, reference } = await fixture(), context = editor.captureImageEdit(reference);
  editor.dispatch(editor.view.state.tr.insert(0, rich.schema.nodes.paragraph.create({ id: "text-before-photo", align: "left" }, rich.schema.text("Before image"))));
  editor.dispatch(editor.view.state.tr.setSelection(rich.TextSelection.create(editor.view.state.doc, 1)));
  editor.dispatch(editor.view.state.tr.insertText("New text ", 1));
  const target = editor.imageTarget(reference);
  const placement = { ...clone(target.node.attrs.placement), locked: false, rect: { ...clone(target.node.attrs.placement.rect), x: .3 } };
  editor.dispatch(editor.view.state.tr.setNodeMarkup(target.position, undefined, { ...target.node.attrs, placement }));
  editor.imageReplacementGeneration++; // Page/caret insertion contexts have a separate lifetime.
  assert.equal(context.isCurrent(), true); assert.equal(await context.load(), record);
  const selection = editor.view.state.selection.toJSON();
  assert.equal(await editor.replaceImage(reference, record.blob, { frameKey: "frame-8", draft: { records: [record], mediaContext: context } }), true);
  assert.deepEqual(editor.view.state.selection.toJSON(), selection);
  assert.equal(editor.imageTarget(reference).node.attrs.frameKey, "frame-8");
  assert.deepEqual(clone(editor.imageTarget(reference).node.attrs.placement), placement);
  assert.equal(context.isCurrent(), true);
});

test("selecting another photo does not retarget the pinned editor or apply changes to that other photo", async () => {
  const { editor, record, reference } = await fixture(), context = editor.captureImageEdit(reference);
  rich.elements.duplicate({ journalId: reference.journalId })(editor.view.state, editor.dispatch);
  let other;
  editor.view.state.doc.descendants((node, position) => {
    if (node.type.name === "journal_image" && node.attrs.id !== reference.nodeId) other = { node, position };
  });
  editor.dispatch(editor.view.state.tr.setSelection(rich.NodeSelection.create(editor.view.state.doc, other.position)));
  assert.equal(context.isCurrent(), true);
  assert.equal(await editor.replaceImage(reference, record.blob, { frameKey: "frame-5", draft: { records: [record], mediaContext: context } }), true);
  assert.equal(editor.imageTarget(reference).node.attrs.frameKey, "frame-5");
  assert.equal(editor.view.state.selection.node.attrs.id, other.node.attrs.id);
  assert.equal(editor.view.state.selection.node.attrs.frameKey, "frame-2");
});

test("deleting the pinned photo invalidates its editor without applying to a new caret target", async () => {
  const { editor, record, reference, staged } = await fixture(), context = editor.captureImageEdit(reference);
  rich.elements.remove({ journalId: reference.journalId })(editor.view.state, editor.dispatch);
  assert.equal(context.isCurrent(), false);
  await assert.rejects(editor.replaceImage(reference, record.blob, { frameKey: "frame-5", draft: { records: [record], mediaContext: context } }), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
  assert.equal(staged.length, 0);
});

function shellPrototype() {
  const win = { MentorJournalData: { PhotoFrames: require("../../js/journal/data/journal-photo-frames") } };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../js/journal/services/journal-editor-shell.js"), "utf8"), { window: win });
  return Object.create(win.MentorJournalEditorShell.prototype);
}

test("an open photo form survives selection notifications and outside interaction without cancelling its draft", () => {
  const shell = shellPrototype(); shell.active = true; shell.popover = "image";
  shell.captionDrafts = new Map(); shell.positionDrafts = new Map();
  shell.editorState = { selectedElement: { journalId: "owner", nodeId: "first-photo" } };
  shell.cancelUpload = shell.clearInsertionContext = () => { throw new Error("An ordinary selection must not cancel the photo form"); };
  shell.render = () => {}; shell.closeContext = () => { throw new Error("Outside interactions must not dismiss the photo form"); };
  shell.setEditorState({ selectedElement: { journalId: "owner", nodeId: "another-photo" } });
  shell.setEditorState({ selectedElement: null });
  shell.handleOutside({}); assert.equal(shell.popover, "image");
});

test("opening a text formatting menu leaves the photo form open", () => {
  const shell = shellPrototype(); shell.active = true; shell.popover = "image";
  shell.closeContext = () => { throw new Error("Formatting text must not dismiss the photo form"); };
  shell.render = () => {}; shell.stylePopup = { querySelector: () => null };
  shell.toggleFormatMenu("style");
  assert.equal(shell.popover, "image"); assert.equal(shell.formatPopover, "style");
});

test("Apply keeps the photo form open and pinned to the original node even when another node uses the same media", async () => {
  const shell = shellPrototype(), record = await images.record("photo-owner"), reference = { journalId: "photo-owner", nodeId: "original-photo", mediaId: record.id };
  let invalidated = 0, captured;
  const oldContext = { invalidate() { invalidated++; } };
  Object.assign(shell, { active: true, popover: "image", uploadIntent: 0, photoFrameIndex: 2, uploadBusy: false,
    imageReplacement: reference, photoFiles: [record.blob], photoDraft: { records: [record], mediaContext: oldContext }, photoEditContext: oldContext,
    imageInput: {}, render() {}, replaceImage: async () => true,
    getImageReference() { throw new Error("Editing must retain the node ID, not choose a different copy by media ID"); },
    captureImageEdit(ref) { captured = ref; return { isCurrent: () => true }; },
    closeContext() { throw new Error("Apply must not close the floating window"); } });
  await shell.insertPhotoDraft();
  assert.equal(captured.nodeId, reference.nodeId); assert.equal(shell.imageReplacement.nodeId, reference.nodeId);
  assert.equal(shell.popover, "image"); assert.equal(shell.uploadBusy, false); assert.equal(invalidated, 1);
});

test("adding a photo keeps its window open and changes it into editing that inserted photo", async () => {
  const shell = shellPrototype(), record = await images.record("photo-owner", "new-media"), reference = { journalId: "photo-owner", nodeId: "inserted-photo", mediaId: record.id };
  let imports = 0;
  Object.assign(shell, { active: true, popover: "image", uploadIntent: 0, photoFrameIndex: 0, uploadBusy: false,
    imageReplacement: null, photoFiles: [record.blob], photoDraft: { records: [record] }, imageInput: {}, render() {},
    importImages: async () => { imports++; return true; }, getImageReference: () => reference,
    captureImageEdit: () => ({ isCurrent: () => true }), closeContext() { throw new Error("Insert must not close the floating window"); } });
  await shell.insertPhotoDraft();
  assert.equal(imports, 1); assert.equal(shell.imageReplacement, reference); assert.equal(shell.popover, "image");
  assert.equal(shell.imageInput.multiple, false); assert.equal(shell.uploadBusy, false);
});
