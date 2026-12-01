"use strict";
// Node DOM integration, not a browser/picker/physical-column acceptance test.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers"), image = require("./image-test-helpers");
const clone = (value) => JSON.parse(JSON.stringify(value));
const decode = async () => ({ width: 1, height: 1, close() {} });
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
function choose(ui, type) { action(ui, "choose").click(); ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${type}"]`).click(); }
function files(ui, values) {
  Object.defineProperty(ui.q("#journalImageFiles"), "files", { configurable: true, value: values });
  ui.q("#journalImageFiles").dispatchEvent(new ui.window.Event("change", { bubbles: true }));
}
async function insertPreview(ui) {
  const button = ui.q('[data-journal-shell-action="photo-insert"]');
  await ui.until(() => !button.disabled); button.click();
}
function nodes(ui, type = "journal_image") { const result = []; ui.editor.state.doc.descendants((node, position) => { if (node.type.name === type) result.push({ node, position }); }); return result; }
function select(ui, type = "journal_image", index = 0) {
  const { node, position } = nodes(ui, type)[index];
  ui.editor.someProp("handleClickOn", (fn) => fn(ui.editor, position, node, position, new ui.window.MouseEvent("click"), true)); return node;
}
const command = (ui, name) => ui.q(`[data-journal-rich-command="${name}"]`).click();

test("image tool opens a frame form; explicit choose and Insert add the photo, while double-click replaces directly", async (t) => {
  const ui = await uiFixture(t, { decodeImage: decode }); await ui.openEditor(); ui.input("Keep text");
  const input = ui.q("#journalImageFiles"); let pickerCalls = 0; input.click = () => { pickerCalls++; };
  choose(ui, "image");
  assert.equal(pickerCalls, 0); assert.equal(input.hidden, true);
  assert.equal(ui.q('[data-panel="journal-image-upload"]'), null);
  assert.equal(ui.q('[data-panel="journal-tool-context"]').hidden, false);
  action(ui, "photo-choose").click(); assert.equal(pickerCalls, 1);
  files(ui, [image.blob()]); await insertPreview(ui); await ui.until(() => nodes(ui).length === 1 && !input.disabled);
  const face = ui.q(".journal-flow-image"); face.click();
  assert.equal(ui.richEditor.getSelectedElement()?.type, "journal_image");
  assert.equal(ui.q('[data-panel="journal-tool-context"]').hidden, true);
  assert.equal(ui.q('[data-panel="journal-photo-tools"]').hidden, false);
  ui.richEditor.updateImageCaption(ui.richEditor.getSelectedElement(), "Keep caption");
  await ui.api.flushSave(); const original = clone(nodes(ui)[0].node.attrs), content = ui.editor.dom;
  face.dispatchEvent(new ui.window.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  assert.equal(pickerCalls, 2); assert.equal(input.multiple, false);
  files(ui, [image.blob()]); await ui.until(() => nodes(ui)[0].node.attrs.mediaId !== original.mediaId && !input.disabled);
  const replaced = clone(nodes(ui)[0].node.attrs);
  assert.equal(replaced.id, original.id); assert.equal(replaced.caption, original.caption);
  assert.deepEqual(replaced.placement, original.placement); assert.equal(ui.editor.dom, content);
  command(ui, "undo"); assert.equal(nodes(ui)[0].node.attrs.mediaId, original.mediaId);
  command(ui, "redo"); assert.equal(nodes(ui)[0].node.attrs.mediaId, replaced.mediaId);
  await ui.api.flushSave(); assert.equal(await ui.database.table("media").count(), 2);
  select(ui); ui.q('[data-journal-photo-action="remove"]').click(); assert.equal(nodes(ui).length, 0);
  command(ui, "undo"); assert.equal(nodes(ui)[0].node.attrs.mediaId, replaced.mediaId);
  assert.equal(ui.editor.state.doc.textContent, "Keep text");
});

for (const cancel of ["close", "done", "picker-cancel"]) test(`cancelled replacement after ${cancel} cannot revive when the same photo is selected again`, async (t) => {
  const gate = image.deferred(); let decodes = 0, started = false;
  const ui = await uiFixture(t, { decodeImage: async () => {
    if (++decodes === 2) { started = true; await gate.promise; } return decode();
  } });
  await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]); await insertPreview(ui);
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 1 && !ui.q("#journalImageFiles").disabled); await ui.api.flushSave();
  select(ui); const original = nodes(ui)[0].node.attrs.mediaId;
  ui.q(".journal-flow-image").dispatchEvent(new ui.window.MouseEvent("dblclick", { bubbles: true, cancelable: true }));
  files(ui, [image.blob()]); await ui.until(() => started);
  if (cancel === "close") { ui.action("toggle"); ui.action("open"); ui.action("edit"); }
  else if (cancel === "done") { ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading"); ui.action("edit"); }
  else ui.q("#journalImageFiles").dispatchEvent(new ui.window.Event("cancel"));
  select(ui); gate.resolve(); await new Promise((resolve) => ui.window.setTimeout(resolve, 40));
  assert.equal(nodes(ui)[0].node.attrs.mediaId, original);
  await ui.api.flushSave(); assert.equal(await ui.database.table("media").count(), 1);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("multiple photos insert at the mapped selection, keep text/order and save actual Blobs without remount", async (t) => {
  const ui = await uiFixture(t, { decodeImage: decode }); await ui.openEditor(); ui.input("abcdef"); ui.select(1, 3);
  const view = ui.editor.dom; choose(ui, "image"); files(ui, [image.blob(), image.blob()]); await insertPreview(ui);
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 2);
  assert.equal(ui.editor.state.doc.textContent, "abcdef"); assert.equal(ui.editor.state.doc.firstChild.textContent, "abc");
  assert.equal(ui.editor.state.doc.lastChild.textContent, "def");
  assert.notEqual(nodes(ui)[0].node.attrs.mediaId, nodes(ui)[1].node.attrs.mediaId);
  await ui.api.flushSave(); assert.equal(await ui.database.table("media").count(), 2);
  assert.equal(ui.editor.dom, view); assert.equal(ui.api.getSnapshot().persistence.status, "saved");
  await ui.until(() => ui.q(".journal-flow-image img").hasAttribute("src"));
  ui.q(".journal-flow-image img").dispatchEvent(new ui.window.Event("load"));
  assert.equal(ui.q(".journal-flow-image").dataset.mediaState, "ready");
});

test("photo selection opens no form and existing captions retain undo and read-only viewing", async (t) => {
  const ui = await uiFixture(t, { decodeImage: decode }); await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]);
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 1); select(ui); const view = ui.editor.dom;
  const caption = "Opis sa <tag> znakovima 😀\nDrugi red";
  assert.equal(ui.q('[data-panel="journal-tool-context"]').hidden, true);
  assert.equal(ui.q('[data-panel="journal-image-caption-editor"]').hidden, true);
  assert.equal(ui.richEditor.updateImageCaption(ui.richEditor.getSelectedElement(), caption), true);
  await ui.api.flushSave(); ui.language("en");
  assert.equal(nodes(ui)[0].node.attrs.caption, caption); assert.equal(ui.api.getSnapshot().mode, "editor");
  command(ui, "undo"); assert.equal(nodes(ui)[0].node.attrs.caption, ""); command(ui, "redo");
  await ui.api.flushSave(); ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  ui.q(".journal-flow-image figcaption button").click();
  const dialog = ui.q('[data-panel="journal-image-caption-dialog"]'); assert.ok(dialog);
  assert.equal(dialog.querySelector("p").textContent, "Opis sa <tag> znakovima 😀\nDrugi red"); assert.equal(dialog.querySelector("tag"), null);
  dialog.querySelector("button").click(); assert.equal(ui.q('[data-panel="journal-image-caption-dialog"]'), null);
  assert.equal(ui.editor.dom, view);
});

test("image duplicate shares its Blob, delete/undo preserve stable IDs and no duplicate binary is stored", async (t) => {
  const ui = await uiFixture(t, { decodeImage: decode }); await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]);
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 1); const original = select(ui);
  action(ui, "duplicate-element").click(); const copy = nodes(ui)[1].node;
  assert.notEqual(copy.attrs.id, original.attrs.id); assert.equal(copy.attrs.mediaId, original.attrs.mediaId);
  await ui.api.flushSave(); assert.equal(await ui.database.table("media").count(), 1);
  action(ui, "delete-element").click(); assert.equal(nodes(ui).length, 1);
  command(ui, "undo"); assert.equal(nodes(ui).length, 2); assert.equal(nodes(ui)[1].node.attrs.id, copy.attrs.id);
});

test("symbol picker inserts real shared catalog glyphs; selection CRUD/history and reload retain their keys", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Text"); choose(ui, "symbols");
  ui.q('[data-journal-shell-action="insert-symbol"][data-symbol-key="leaf"]').click();
  assert.equal(nodes(ui, "journal_symbol")[0].node.attrs.symbolKey, "leaf");
  assert.equal(ui.q(".journal-flow-symbol").textContent, "❧");
  select(ui, "journal_symbol"); action(ui, "duplicate-element").click(); assert.equal(nodes(ui, "journal_symbol").length, 2);
  command(ui, "undo"); assert.equal(nodes(ui, "journal_symbol").length, 1); command(ui, "redo");
  await ui.api.flushSave(); const pair = await ui.stored();
  const next = await uiFixture(t, { async seed(c) { await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document)); } });
  next.action("open"); assert.equal(next.q(".journal-flow-symbol").textContent, "❧");
  assert.equal(next.q('[data-panel="journal-element-actions"]').hidden, true); assert.equal(next.api.getSnapshot().persistence.dirty, false);
});

test("invalid or partially bad image batch is all-or-nothing with no text, Blob or node mutation", async (t) => {
  const ui = await uiFixture(t, { decodeImage: decode }); await ui.openEditor(); ui.input("Keep"); await ui.api.flushSave();
  const before = clone(ui.editor.state.doc.toJSON()); choose(ui, "image");
  files(ui, [image.blob(), new Blob(["<svg/>"], { type: "image/svg+xml" })]);
  await ui.until(() => ui.q('[data-panel="journal-photo-composer-status"]').textContent === ui.window.MentorI18n.t("journalBookPrototype.imageInvalid") && !ui.q("#journalImageFiles").disabled);
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before); assert.equal(await ui.database.table("media").count(), 0);
  assert.equal(nodes(ui).length, 0); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("an undecodable later file cannot partially insert earlier photos", async (t) => {
  let count = 0;
  const ui = await uiFixture(t, { decodeImage: async () => { if (++count === 2) throw new Error("decode failed"); return decode(); } });
  await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob(), image.blob()]);
  await ui.until(() => count === 2 && !ui.q("#journalImageFiles").disabled);
  assert.equal(nodes(ui).length, 0); assert.equal(await ui.database.table("media").count(), 0);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

for (const close of ["close", "done", "module"]) test(`late decode after ${close} cannot insert even if the same journal is reopened`, async (t) => {
  const barrier = image.deferred(); let started = false;
  const ui = await uiFixture(t, { decodeImage: async () => { started = true; await barrier.promise; return decode(); } });
  await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]); await ui.until(() => started);
  if (close === "close") { ui.action("toggle"); ui.action("open"); ui.action("edit"); }
  else if (close === "done") { ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading"); ui.action("edit"); }
  else { await ui.api.deactivate(); ui.api.activate(); }
  barrier.resolve(); await new Promise((resolve) => ui.window.setTimeout(resolve, 35));
  assert.equal(nodes(ui).length, 0); assert.equal(await ui.database.table("media").count(), 0);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("upload position follows text edits made while decode is pending", async (t) => {
  const barrier = image.deferred(); let started = false;
  const ui = await uiFixture(t, { decodeImage: async () => { started = true; await barrier.promise; return decode(); } });
  await ui.openEditor(); ui.input("abcd"); ui.select(2); choose(ui, "image"); files(ui, [image.blob()]); await ui.until(() => started);
  ui.editor.dispatch(ui.editor.state.tr.insertText("XX", 1)); barrier.resolve();
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 1);
  assert.equal(ui.editor.state.doc.firstChild.textContent, "XXab"); assert.equal(ui.editor.state.doc.lastChild.textContent, "cd");
});

test("a failed image commit keeps the visible Blob draft and retry saves it", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { decodeImage: decode, repository(repo) { return { ...repo, saveDocument(...args) { return fail ? Promise.reject(new Error("quota")) : repo.saveDocument(...args); } }; } });
  await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]); await insertPreview(ui); await ui.until(() => nodes(ui).length === 1);
  await assert.rejects(ui.api.flushSave(), /quota/); const id = nodes(ui)[0].node.attrs.mediaId;
  assert.equal(await ui.database.table("media").count(), 0); assert.ok(ui.q(".journal-flow-image"));
  fail = false; ui.action("retry-save"); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.deepEqual(Buffer.from(await (await ui.repo.getMedia(ui.api.getSnapshot().persistence.journalId, id)).blob.arrayBuffer()), image.png);
});

test("object URLs are scoped to node views and revoked after deletion", async (t) => {
  const urls = { created: [], revoked: [] };
  const ui = await uiFixture(t, { decodeImage: decode, urls }); await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]);
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 1 && urls.created.length === 2);
  const url = urls.created[1].url; select(ui); action(ui, "delete-element").click();
  assert.ok(urls.revoked.includes(url));
  command(ui, "undo"); await ui.until(() => urls.created.length === 3);
  assert.notEqual(urls.created[2].url, url);
});

test("reload restores photos and captions from owned media; Reading cannot mutate them", async (t) => {
  const first = await uiFixture(t, { decodeImage: decode }); await first.openEditor(); choose(first, "image"); files(first, [image.blob()]);
  await insertPreview(first); await first.until(() => nodes(first).length === 1); select(first);
  first.richEditor.updateImageCaption(first.richEditor.getSelectedElement(), "Saved caption");
  await first.api.flushSave(); const pair = await first.stored();
  const record = await first.repo.getMedia(pair.journal.id, nodes(first)[0].node.attrs.mediaId);
  const second = await uiFixture(t, { async seed(c) {
    await c.database.table("media").put(record); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document));
  } });
  second.action("open"); await second.until(() => second.q(".journal-flow-image img").hasAttribute("src"));
  assert.match(second.q(".journal-flow-image img").src, /^blob:/);
  assert.equal(nodes(second)[0].node.attrs.caption, "Saved caption");
  const before = clone(second.editor.state.doc.toJSON()); select(second);
  action(second, "delete-element").click(); files(second, [image.blob()]);
  assert.deepEqual(clone(second.editor.state.doc.toJSON()), before);
  assert.equal(second.q('[data-panel="journal-image-caption-editor"]').hidden, true);
  assert.equal((await second.stored()).document.revision, pair.document.revision);
});

test("NodeView drops destroyed/stale reads and revokes the replaced image URL", async (t) => {
  const urls = { created: [], revoked: [] }, ui = await uiFixture(t, { urls });
  const owner = ui.api.getSnapshot().persistence.journalId;
  const a = await image.record(owner, "old-media"), b = await image.record(owner, "new-media");
  const pm = ui.window.MentorJournalRichText, first = pm.schema.nodes.journal_image.create({ id: "image-a", mediaId: a.id, caption: "", intrinsicWidth: 1, intrinsicHeight: 1 });
  const gone = image.deferred();
  const destroyed = new ui.window.MentorJournalMediaViews.ImageView(first, { getOwner: () => owner, getMedia: () => gone.promise, translate: (key) => key, onLayout() {} });
  destroyed.destroy(); gone.resolve(a); await new Promise((resolve) => setImmediate(resolve));
  assert.equal(urls.created.length, 0);
  const old = image.deferred(), latest = image.deferred();
  const view = new ui.window.MentorJournalMediaViews.ImageView(first, { getOwner: () => owner, getMedia: (_owner, id) => id === a.id ? old.promise : latest.promise, translate: (key) => key, onLayout() {} });
  view.update(pm.schema.nodes.journal_image.create({ ...first.attrs, mediaId: b.id }));
  latest.resolve(b); await image.until(() => urls.created.length === 1);
  old.resolve(a); await new Promise((resolve) => setImmediate(resolve)); assert.equal(urls.created.length, 1);
  const url = urls.created[0].url; view.destroy(); assert.ok(urls.revoked.includes(url));
});

test("image error/loading states keep the same frame and retry remains local", async (t) => {
  const ui = await uiFixture(t, { decodeImage: decode }); await ui.openEditor(); choose(ui, "image"); files(ui, [image.blob()]);
  await insertPreview(ui); await ui.until(() => nodes(ui).length === 1 && ui.q(".journal-flow-image img").hasAttribute("src"));
  const frame = ui.q(".journal-flow-image"), img = frame.querySelector("img");
  img.dispatchEvent(new ui.window.Event("error")); assert.equal(frame.dataset.mediaState, "error");
  assert.equal(frame.querySelector("span").hidden, false);
  [...frame.children].find((node) => node.tagName === "BUTTON").click();
  await ui.until(() => img.hasAttribute("src")); img.dispatchEvent(new ui.window.Event("load"));
  assert.equal(frame.dataset.mediaState, "ready"); assert.equal(ui.q(".journal-flow-image"), frame);
});
