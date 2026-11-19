"use strict";
// Actual PM state/view + Node DOM + isolated fake IndexedDB; no browser execution.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const rich = require("../../js/journal/richtext");
const clone = (value) => JSON.parse(JSON.stringify(value));
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
function choose(ui, type = "separator") {
  action(ui, "choose").click();
  ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${type}"]`).click();
}
function insert(ui) { choose(ui); action(ui, "apply-tool").click(); }
function separators(ui) {
  const nodes = []; ui.editor.state.doc.descendants((node, position) => { if (node.type.name === "separator") nodes.push({ node, position }); }); return nodes;
}
function select(ui, index = 0) {
  const { node, position } = separators(ui)[index];
  let handled;
  ui.editor.someProp("handleClickOn", (fn) => { handled = fn(ui.editor, position, node, position, new ui.window.MouseEvent("click", { bubbles: true }), true); return true; });
  assert.equal(handled, true); return node.attrs.id;
}
const toolbar = (ui, name) => ui.q(`[data-journal-rich-command="${name}"]`).click();

test("+ inserts a real separator after selected text without deleting it or losing marks", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("abcdef"); ui.select(0, 6); toolbar(ui, "bold"); ui.select(1, 3);
  const view = ui.editor.dom; insert(ui);
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()).content.map((n) => n.type), ["paragraph", "separator", "paragraph"]);
  assert.equal(ui.editor.state.doc.textContent, "abcdef"); assert.equal(ui.editor.state.doc.firstChild.textContent, "abc");
  assert.equal(ui.editor.state.doc.lastChild.textContent, "def"); assert.equal(ui.editor.state.doc.lastChild.firstChild.marks[0].type.name, "strong");
  assert.equal(ui.editor.state.selection.$from.parent.type.name, "paragraph"); assert.equal(ui.api.getSnapshot().shell.popover, null);
  await ui.api.flushSave(); const saved = (await ui.stored()).document;
  assert.equal(saved.flow[1].type, "separator"); assert.equal(saved.legacyCapture.leftRaw, "");
  assert.equal(ui.editor.dom, view); assert.equal(ui.api.getSnapshot().persistence.status, "saved");
});

test("insertion bookmark maps through typing and survives autosave/locale without input focus loss", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("abcdef"); ui.select(2); choose(ui);
  const context = ui.q('[data-panel="journal-tool-context"]');
  ui.editor.dispatch(ui.editor.state.tr.insertText("XX", 1));
  const font = ui.q('[data-journal-rich-value="fontFamily"]'); font.focus();
  font.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await ui.api.flushSave(); ui.language("en");
  assert.equal(ui.api.getSnapshot().shell.popover, "separator"); assert.equal(ui.window.document.activeElement, font);
  assert.equal(ui.q('[data-panel="journal-tool-context"]'), context);
  action(ui, "apply-tool").click();
  assert.equal(ui.editor.state.doc.firstChild.textContent, "XXab");
  assert.equal(ui.editor.state.doc.lastChild.textContent, "cdef");
  assert.equal(ui.editor.state.doc.textContent, "XXabcdef");
});

test("separator click selects by current ID; duplicate/delete and undo/redo preserve exact text and identities", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("BeforeAfter"); ui.select(6); insert(ui); await ui.api.flushSave();
  const original = select(ui), before = clone(ui.editor.state.doc.toJSON()), view = ui.editor.dom;
  assert.equal(ui.api.getSnapshot().persistence.dirty, false, "selection does not save a document");
  assert.equal(ui.api.getSnapshot().shell.popover, "element");
  assert.equal(ui.q('[data-panel="journal-element-actions"]').hidden, false);
  action(ui, "duplicate-element").click();
  const duplicate = ui.editor.state.selection.node.attrs.id, duplicated = clone(ui.editor.state.doc.toJSON());
  assert.notEqual(duplicate, original); assert.equal(separators(ui).length, 2);
  toolbar(ui, "undo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  toolbar(ui, "redo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), duplicated);
  action(ui, "delete-element").click(); assert.equal(separators(ui).length, 1);
  assert.equal(ui.editor.state.selection.$from.parent.type.name, "paragraph");
  toolbar(ui, "undo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), duplicated);
  assert.equal(ui.editor.state.doc.textContent, "BeforeAfter"); assert.equal(ui.editor.dom, view);
  await ui.api.flushSave(); assert.equal((await ui.stored()).document.flow.filter((n) => n.type === "separator").length, 2);
});

test("Escape deselects an element without leaving Editor; Reading hides actions and refuses mutations", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); insert(ui); select(ui);
  ui.editor.dom.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(ui.api.getSnapshot().shell.popover, null);
  assert.equal(ui.editor.state.selection.$from.parent.type.name, "paragraph");
  select(ui); ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.q('[data-panel="journal-element-actions"]').hidden, true);
  const before = clone(ui.editor.state.doc.toJSON()); select(ui);
  action(ui, "delete-element").click(); action(ui, "duplicate-element").click();
  action(ui, "choose").click(); action(ui, "apply-tool").click();
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false); assert.equal(ui.api.getSnapshot().shell.popover, null);
});

test("+ can insert after an explicitly selected separator and repeated Apply cannot create an extra element", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); insert(ui); select(ui);
  choose(ui); const apply = action(ui, "apply-tool"); apply.click(); apply.click();
  assert.equal(separators(ui).length, 2);
  assert.equal(ui.editor.state.doc.lastChild.type.name, "paragraph");
  assert.equal(ui.api.getSnapshot().shell.popover, null);
});

test("keyboard Delete uses the selected element and native undo restores its stable ID", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Keep text"); insert(ui);
  const original = select(ui), before = clone(ui.editor.state.doc.toJSON());
  ui.editor.focus(); ui.editor.dom.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
  assert.equal(separators(ui).length, 0); assert.equal(ui.editor.state.doc.textContent, "Keep text");
  toolbar(ui, "undo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  assert.equal(separators(ui)[0].node.attrs.id, original);
});

test("failed element save retains newest IDs/draft and retry commits without remounting", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, saveDocument(...args) { return fail ? Promise.reject(new Error("quota")) : repo.saveDocument(...args); } }; } });
  await ui.openEditor(); ui.input("Keep"); insert(ui); const view = ui.editor.dom;
  await assert.rejects(ui.api.flushSave(), /quota/);
  select(ui); action(ui, "duplicate-element").click();
  const latest = clone(ui.editor.state.doc.toJSON()); fail = false; ui.action("retry-save");
  await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.deepEqual(clone((await ui.stored()).document.flow), latest.content);
  assert.equal(ui.editor.dom, view); assert.equal(ui.editor.state.doc.textContent, "Keep");
});

test("element revision conflict retains the draft and cannot overwrite a newer durable document", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Draft"); await ui.api.flushSave(); insert(ui);
  const pair = await ui.stored();
  const external = clone(pair.document); external.flow[0].content = [{ type: "text", text: "Other tab" }];
  await ui.repo.saveDocument(pair.journal.id, external, { expectedRevision: pair.document.revision });
  await assert.rejects(ui.api.flushSave(), { code: "JOURNAL_REVISION_CONFLICT" });
  assert.equal(separators(ui).length, 1); assert.equal(ui.editor.state.doc.textContent, "Draft");
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "Other tab");
});

test("saved separator reloads in Reading with original ID and no automatic content write", async (t) => {
  const first = await uiFixture(t); await first.openEditor(); first.input("Saved"); insert(first); await first.api.flushSave();
  const pair = await first.stored(), id = separators(first)[0].node.attrs.id;
  const second = await uiFixture(t, { async seed(c) { await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document)); } });
  second.action("open"); assert.equal(second.api.getSnapshot().mode, "reading");
  assert.equal(separators(second)[0].node.attrs.id, id);
  assert.equal(second.q('[data-journal-element="separator"]').getAttribute("contenteditable"), "false");
  assert.equal(second.q('[data-panel="journal-element-actions"]').hidden, true);
  assert.equal((await second.stored()).document.revision, pair.document.revision);
  assert.equal(second.api.getSnapshot().persistence.dirty, false);
});

test("reading restore/reflow follows a separator anchor instead of a later legal text cursor", async (t) => {
  const ui = await uiFixture(t, { mobile: true, async seed(c) {
    const pair = await c.repo.ensureDefault({ title: "Journal" });
    const document = rich.toRichDocument(pair.document, { model: c.model });
    document.flow = [{ type: "page_break", attrs: { id: "before-rule" } }, { type: "separator", attrs: { id: "saved-rule" } },
      { type: "page_break", attrs: { id: "after-rule" } }, document.flow[0]];
    await c.repo.saveDocument(pair.journal.id, document, { expectedRevision: 0 });
    await c.repo.saveReadingAnchor(pair.journal.id, { nodeId: "saved-rule", offset: 0, affinity: "before" });
  } });
  ui.action("open");
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage"); let width = 300;
  const stride = () => width + 16;
  const shift = () => -(Number(/translateX\(([-\d.]+)px\)/.exec(ui.editor.dom.style.transform)?.[1]) || 0);
  Object.defineProperty(viewport, "clientWidth", { get: () => width });
  Object.defineProperty(viewport, "clientHeight", { value: 300 });
  Object.defineProperty(stage, "clientWidth", { value: 1000 });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { get: () => 3 * stride() - 16 });
  viewport.getBoundingClientRect = () => ({ left: 100 });
  ui.editor.coordsAtPos = () => ({ left: 100 + 2 * stride() - shift(), right: 100 + 2 * stride() - shift(), top: 0, bottom: 20 });
  ui.q('[data-journal-element="separator"]').getBoundingClientRect = () => ({ left: 100 + stride() - shift(), top: 0 });
  const resize = () => ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  resize(); await ui.until(() => ui.api.getSnapshot().pages.startPage === 2);
  width = 340; resize(); await new Promise((resolve) => ui.window.setTimeout(resolve, 30));
  assert.equal(ui.api.getSnapshot().pages.startPage, 2);
  await ui.api.flushReadingAnchor();
  assert.deepEqual(clone((await ui.stored()).journal.presentation.readingAnchor), { nodeId: "saved-rule", offset: 0, affinity: "before" });
  assert.equal((await ui.stored()).document.revision, 1);
});

test("closing or exiting the module invalidates insertion context, and composition blocks opening a new one", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Text"); choose(ui);
  ui.action("toggle"); ui.action("open"); ui.action("edit"); action(ui, "apply-tool").click();
  assert.equal(separators(ui).length, 0);
  ui.editor.dom.dispatchEvent(new ui.window.CompositionEvent("compositionstart", { bubbles: true }));
  action(ui, "choose").click(); assert.equal(ui.api.getSnapshot().shell.popover, null);
  ui.editor.dom.dispatchEvent(new ui.window.CompositionEvent("compositionend", { bubbles: true }));
  await ui.until(() => !ui.editor.composing);
  choose(ui); await ui.api.deactivate(); ui.api.activate(); action(ui, "apply-tool").click();
  assert.equal(separators(ui).length, 0);
});
