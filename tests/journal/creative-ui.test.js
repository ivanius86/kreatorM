"use strict";
// Source-based DOM integration only: controlled geometry and fake canvas export.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers"), image = require("./image-test-helpers");
const clone = (value) => JSON.parse(JSON.stringify(value));
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
const tick = (ui) => new Promise((resolve) => ui.window.requestAnimationFrame(resolve));
const nodes = (ui, type) => { const values = []; ui.editor.state.doc.descendants((node, at) => { if (node.type.name === type) values.push({ node, at }); }); return values; };
function pointer(ui, target, type, x = 100, y = 100, id = 1) {
  const event = new ui.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(event, "pointerId", { value: id }); target.dispatchEvent(event);
}
function choose(ui, tool) { action(ui, "choose").click(); ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${tool}"]`).click(); }
function geometry(ui) {
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage");
  for (const [object, key, value] of [[viewport, "clientWidth", 650], [viewport, "clientHeight", 300], [stage, "clientWidth", 1000], [ui.editor.dom, "scrollWidth", 650]]) Object.defineProperty(object, key, { configurable: true, value });
  viewport.getBoundingClientRect = () => ({ left: 100, top: 20, width: 650, height: 300 });
  ui.editor.coordsAtPos = () => ({ left: 100, right: 101, top: 20, bottom: 40 });
  for (const view of ui.richEditor.mediaViews) {
    view.dom.getBoundingClientRect = () => ({ left: 100, top: 20, width: 290, height: 1 });
    view.face.dom.getBoundingClientRect = () => ({ left: 100, top: 50, width: 290, height: 160 });
  }
  ui.richEditor.measure(false);
}
function select(ui, id) { ui.richEditor.selectElement(id); }
async function freeSymbols(t, count = 1) {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Keep");
  for (let index = 0; index < count; index++) { ui.richEditor.captureInsertionContext(); ui.richEditor.insertElement("symbols", { symbolKey: "leaf" }); }
  await tick(ui); geometry(ui);
  for (const { node } of nodes(ui, "journal_symbol")) { select(ui, node.attrs.id); action(ui, "placement-free").click(); }
  await tick(ui); await ui.api.flushSave(); return ui;
}
test("layer ranking follows canonical order across undo, lock rejects UI/controller bypass, picker controls stay terminal", async (t) => {
  const ui = await freeSymbols(t, 2), [first, second] = nodes(ui, "journal_symbol");
  const portals = nodes(ui, "journal_symbol").map(({ node }) => ui.q(`[data-journal-free-node="${node.attrs.id}"]`));
  assert.ok(+portals[0].style.zIndex < +portals[1].style.zIndex);
  select(ui, first.node.attrs.id); action(ui, "placement-layer-up").click();
  assert.ok(+portals[0].style.zIndex > +portals[1].style.zIndex);
  ui.richEditor.execute("undo"); assert.ok(+portals[0].style.zIndex < +portals[1].style.zIndex);
  ui.richEditor.execute("redo"); action(ui, "placement-lock").click();
  const locked = clone(ui.editor.state.selection.node.attrs.placement);
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').hidden, true);
  assert.equal(action(ui, "placement-flow").disabled, true);
  assert.equal(ui.richEditor.placementAction("align-left", ui.richEditor.getSelectedElement()), false);
  assert.equal(ui.richEditor.setPlacement(ui.richEditor.getSelectedElement(), { ...locked, locked: false, rect: { ...locked.rect, x: 0 } }), false);
  select(ui, second.node.attrs.id);
  const picker = ui.q("#journalLayerPick"); picker.value = first.node.attrs.id; picker.focus(); picker.click(); picker.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  assert.equal(ui.editor.state.selection.node.attrs.id, second.node.attrs.id);
  action(ui, "layer-select").click(); assert.equal(ui.editor.state.selection.node.attrs.id, first.node.attrs.id);
  action(ui, "placement-lock").click(); assert.equal(ui.editor.state.selection.node.attrs.placement.locked, false);
  assert.equal(ui.q(`[data-journal-free-node="${first.node.attrs.id}"]`), portals[0]);
  assert.equal(ui.editor.state.doc.textContent, "Keep");
});
test("numeric placement drafts survive autosave/language/focus; invalid input cannot write, valid Apply and alignment share history", async (t) => {
  const ui = await freeSymbols(t), before = clone(ui.editor.state.selection.node.attrs.placement);
  const field = (name) => ui.q(`[data-journal-position="${name}"]`);
  field("x").focus(); field("x").value = "10"; field("x").dispatchEvent(new ui.window.Event("input", { bubbles: true }));
  field("x").dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await ui.api.flushSave(); ui.language("en");
  assert.equal(ui.window.document.activeElement, field("x")); assert.equal(field("x").value, "10"); assert.equal(ui.api.getSnapshot().mode, "editor");
  field("width").value = ""; action(ui, "placement-apply").click();
  assert.deepEqual(clone(ui.editor.state.selection.node.attrs.placement), before); assert.equal(ui.q('[data-panel="journal-position-error"]').hidden, false);
  field("x").value = "10"; field("y").value = "10"; field("width").value = "60"; field("height").value = "40"; field("zIndex").value = "7";
  action(ui, "placement-apply").click();
  const placed = clone(ui.editor.state.selection.node.attrs.placement); assert.equal(placed.rect.x, .1); assert.equal(placed.rect.width, .6); assert.equal(placed.zIndex, 7);
  assert.ok(Math.abs(placed.rect.height / placed.rect.width - before.rect.height / before.rect.width) < 1e-10);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(ui.editor.state.selection.node.attrs.placement), before);
  action(ui, "placement-align-right").click(); assert.equal(ui.editor.state.selection.node.attrs.placement.rect.x, 1 - before.rect.width);
});
test("page edge/center guides exist only during pointer preview and never enter durable JSON", async (t) => {
  const ui = await freeSymbols(t), initial = clone(ui.editor.state.doc.toJSON());
  const handle = ui.q('[data-journal-placement-handle="move"]'), guides = ui.q(".journal-placement-guides");
  pointer(ui, handle, "pointerdown"); pointer(ui, ui.window.document, "pointermove", 120, 110); await tick(ui);
  assert.equal(guides.hidden, false); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), initial);
  pointer(ui, ui.window.document, "pointercancel", 120, 110);
  assert.equal(guides.hidden, true); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});
function canvasSetup(w) {
  w.HTMLCanvasElement.prototype.getContext = () => Object.fromEntries(["clearRect", "drawImage", "beginPath", "moveTo", "arc", "fill", "lineTo", "stroke"].map((name) => [name, () => {}]));
  w.HTMLCanvasElement.prototype.toBlob = function (callback) { callback(image.blob()); };
}
async function drawing(t, setup = canvasSetup) {
  const ui = await uiFixture(t, { setupMedia: setup, decodeImage: async () => ({ width: 1, height: 1, close() {} }) });
  await ui.openEditor(); ui.input("Keep"); choose(ui, "drawing");
  const canvas = ui.q('[data-panel="journal-drawing-canvas"]'); canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 700 });
  return { ...ui, canvas, stroke() { pointer(ui, canvas, "pointerdown"); pointer(ui, ui.window.document, "pointermove", 200, 200); pointer(ui, ui.window.document, "pointerup", 250, 200); } };
}
test("drawing local undo/clear/cancel do not alter PM; explicit PNG insert uses existing media save and undo", async (t) => {
  const ui = await drawing(t), before = clone(ui.editor.state.doc.toJSON());
  ui.stroke(); assert.equal(action(ui, "drawing-insert").disabled, false); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  action(ui, "drawing-undo").click(); assert.equal(action(ui, "drawing-insert").disabled, true);
  ui.stroke(); action(ui, "drawing-clear").click(); assert.equal(action(ui, "drawing-insert").disabled, true);
  ui.stroke(); action(ui, "drawing-cancel").click(); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before); assert.equal(await ui.database.table("media").count(), 0);
  choose(ui, "drawing"); ui.stroke(); action(ui, "drawing-insert").click(); await ui.until(() => nodes(ui, "journal_image").length === 1);
  await ui.api.flushSave(); const records = await ui.database.table("media").toArray();
  assert.equal(records.length, 1); assert.equal(records[0].kind, "image"); assert.equal(records[0].mimeType, "image/png");
  ui.richEditor.execute("undo"); assert.equal(nodes(ui, "journal_image").length, 0); assert.equal(ui.editor.state.doc.textContent, "Keep");
  ui.richEditor.execute("redo"); assert.equal(nodes(ui, "journal_image").length, 1);
});
for (const exit of ["close", "done", "module"]) test(`late drawing PNG callback after ${exit} cannot insert into a new context`, async (t) => {
  let complete; const ui = await drawing(t, (w) => { canvasSetup(w); w.HTMLCanvasElement.prototype.toBlob = (callback) => { complete = callback; }; });
  ui.stroke(); action(ui, "drawing-insert").click(); await ui.until(() => complete);
  if (exit === "close") action(ui, "close-context").click();
  if (exit === "done") ui.action("done-editing");
  if (exit === "module") await ui.api.deactivate();
  complete(image.blob()); await tick(ui); await tick(ui);
  assert.equal(nodes(ui, "journal_image").length, 0); assert.equal(await ui.database.table("media").count(), 0);
});
async function attachment(t, options = {}) {
  const downloads = [], urls = { created: [], revoked: [] };
  const ui = await uiFixture(t, { ...options, urls, setupMedia(w) { w.HTMLAnchorElement.prototype.click = function () { downloads.push({ href: this.href, name: this.download }); }; } });
  await ui.openEditor(); ui.input("Keep"); choose(ui, "attachment");
  return { ...ui, downloads, urls, file(blob, name) {
    Object.defineProperty(blob, "name", { value: name }); const input = ui.q("#journalAttachmentFile");
    Object.defineProperty(input, "files", { configurable: true, value: [blob] }); input.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  } };
}
test("attachment import is download-only, survives reload, shares Blob on duplicate and keeps Reading controls terminal", async (t) => {
  const ui = await attachment(t); ui.file(new Blob(["Private UTF-8 Čć"], { type: "text/plain" }), "../notes.txt");
  await ui.until(() => nodes(ui, "journal_attachment").length === 1); await ui.api.flushSave();
  const card = ui.q(".journal-flow-attachment"); assert.equal(card.querySelector("iframe,embed,object,a"), null); assert.equal(ui.downloads.length, 0);
  card.querySelector("button").click(); await ui.until(() => ui.downloads.length === 1);
  assert.match(ui.downloads[0].href, /^blob:/); assert.equal(ui.downloads[0].name.includes("/"), false);
  ui.richEditor.selectElement(nodes(ui, "journal_attachment")[0].node.attrs.id); action(ui, "duplicate-element").click();
  assert.equal(nodes(ui, "journal_attachment").length, 2); await ui.api.flushSave(); assert.equal(await ui.database.table("media").count(), 1);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  const buttons = card.querySelectorAll("button"); assert.equal(buttons[1].hidden, true);
  buttons[0].dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true })); assert.equal(nodes(ui, "journal_attachment").length, 2);
  const pair = await ui.stored(), records = await ui.database.table("media").toArray();
  const next = await uiFixture(t, { async seed(c) { await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document)); } });
  next.action("open"); assert.equal(nodes(next, "journal_attachment").length, 2); assert.equal(next.q(".journal-flow-attachment strong").textContent, ui.downloads[0].name);
  assert.equal(next.api.getSnapshot().persistence.dirty, false);
});
test("invalid attachment leaves document and Blob store intact; failed save retains draft for retry", async (t) => {
  let fail = true;
  const ui = await attachment(t, { repository(repo) { return { ...repo, saveDocument(...args) { if (fail) { fail = false; return Promise.reject(new Error("quota")); } return repo.saveDocument(...args); } }; } });
  const before = clone(ui.editor.state.doc.toJSON()); ui.file(new Blob(["bad\0text"], { type: "text/plain" }), "bad.txt");
  await ui.until(() => ui.q('[data-panel="journal-attachment-status"]').textContent.includes("nije umetnut"));
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before); assert.equal(await ui.database.table("media").count(), 0);
  ui.file(new Blob(["valid"], { type: "text/plain" }), "valid.txt"); await ui.until(() => nodes(ui, "journal_attachment").length === 1);
  await assert.rejects(ui.api.flushSave()); assert.equal(await ui.database.table("media").count(), 0);
  ui.action("retry-save"); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.equal(await ui.database.table("media").count(), 1);
});
