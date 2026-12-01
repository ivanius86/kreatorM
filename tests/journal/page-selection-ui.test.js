"use strict";
// Real editor/history/storage with explicit column geometry; physical layout is a manual check.
const test = require("node:test"), assert = require("node:assert/strict");
const rich = require("../../js/journal/richtext");
const { uiFixture } = require("./rich-ui-helpers");
const paragraph = (id, text) => rich.schema.nodes.paragraph.create({ id }, text ? rich.schema.text(text) : null).toJSON();
const symbol = (id) => rich.schema.nodes.journal_symbol.create({ id, symbolKey: Object.keys(rich.MediaPolicy.SYMBOLS)[0] }).toJSON();
const seed = (flow) => async (c) => {
  const pair = await c.repo.ensureDefault({ title: "Journal" });
  const document = rich.toRichDocument(pair.document, { model: c.model }); document.flow = flow;
  await c.repo.saveDocument(pair.journal.id, document, { expectedRevision: pair.document.revision });
};
function geometry(ui, { columns = 3, perPage = 4, owners = {}, scale = 1 } = {}) {
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage");
  const width = 650, gap = 70, stride = (width + gap) / 2;
  if (scale !== 1) ui.richEditor.getScale = () => scale;
  Object.defineProperty(viewport, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 300 });
  Object.defineProperty(stage, "clientWidth", { configurable: true, value: 1000 });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { configurable: true, value: columns * stride - gap });
  viewport.getBoundingClientRect = () => ({ left: 100, top: 0, width, height: 300 });
  const left = (column) => 100 + scale * (column * stride - ui.richEditor.page.shift);
  ui.editor.coordsAtPos = (position, side = 1) => {
    const $position = ui.editor.state.doc.resolve(position);
    if ($position.parent.isTextblock) {
      const block = $position.parent, offset = $position.parentOffset;
      const character = side < 0 ? Math.max(0, offset - 1) : Math.min(Math.max(0, block.content.size - 1), offset);
      const column = (owners[block.attrs.id] || 0) + Math.floor(character / perPage);
      return { left: left(column), right: left(column), top: 0, bottom: 20 };
    }
    const node = ui.editor.state.doc.nodeAt(position);
    const column = owners[node?.attrs.id] || 0;
    return { left: left(column), right: left(column), top: 0, bottom: 20 };
  };
  ui.editor.state.doc.descendants((node, position) => {
    if (!node.isBlock || !node.isAtom) return;
    const dom = ui.editor.nodeDOM(position);
    if (dom) dom.getBoundingClientRect = () => ({ left: left(owners[node.attrs.id] || 0), right: left(owners[node.attrs.id] || 0) + 30, top: 0, bottom: 20, width: 30, height: 20 });
  });
  ui.richEditor.measure(false);
}
function selectAll(ui, meta = false, extra = {}) {
  const event = new ui.window.KeyboardEvent("keydown", { key: "a", ctrlKey: !meta, metaKey: meta, bubbles: true, cancelable: true, ...extra });
  ui.editor.dom.dispatchEvent(event); return event;
}
const selectedText = (ui) => ui.editor.state.doc.textBetween(ui.editor.state.selection.from, ui.editor.state.selection.to, "\n");

test("Ctrl+A repeatedly selects only one page of a shared paragraph; replace/undo preserves both neighboring fragments", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AAAABBBBCCCC")]) }); await ui.openEditor(); geometry(ui);
  ui.select(5);
  const before = JSON.stringify(ui.editor.state.doc.toJSON()), editor = ui.editor.dom;
  for (let i = 0; i < 3; i++) {
    assert.equal(selectAll(ui).defaultPrevented, true); assert.equal(selectedText(ui), "BBBB");
    assert.equal(ui.api.getSnapshot().pages.startPage, 1);
  }
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  assert.equal(selectAll(ui, false, { key: "ф", code: "KeyA" }).defaultPrevented, true); assert.equal(selectedText(ui), "BBBB");
  ui.editor.dispatch(ui.editor.state.tr.insertText("new"));
  assert.equal(ui.editor.state.doc.textContent, "AAAAnewCCCC");
  ui.q('[data-journal-rich-command="undo"]').click();
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  assert.equal(ui.editor.dom, editor);
});

test("right page within the same spread becomes the editing target; scoped delete cannot remove left or following text", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AAAABBBBCCCC")]) }); await ui.openEditor(); geometry(ui);
  ui.q('[data-journal-shell-action="page-right"]').click();
  assert.equal(ui.richEditor.activeColumn, 1); assert.equal(ui.editor.state.selection.empty, true);
  assert.equal(ui.richEditor.columnFor(ui.editor.state.selection.head), 1);
  assert.equal(ui.editor.hasFocus(), true);
  selectAll(ui); assert.equal(selectedText(ui), "BBBB");
  ui.editor.dom.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
  assert.equal(ui.editor.state.doc.textContent, "AAAACCCC");
  await ui.api.flushSave(); assert.equal((await ui.stored()).document.flow[0].content[0].text, "AAAACCCC");
});

test("separate paragraphs on adjacent pages keep their identities and text when current page is selected and deleted", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("left", "LEFT"), paragraph("middle", "MIDDLE"), paragraph("right", "RIGHT")]) }); await ui.openEditor();
  geometry(ui, { perPage: 100, owners: { left: 0, middle: 1, right: 2 } });
  ui.q('[data-journal-shell-action="page-right"]').click(); selectAll(ui);
  assert.equal(selectedText(ui), "MIDDLE");
  ui.editor.dispatch(ui.editor.state.tr.deleteSelection());
  assert.equal(ui.editor.state.doc.firstChild.attrs.id, "left"); assert.equal(ui.editor.state.doc.firstChild.textContent, "LEFT");
  assert.equal(ui.editor.state.doc.lastChild.attrs.id, "right"); assert.equal(ui.editor.state.doc.lastChild.textContent, "RIGHT");
});

test("page-range selection includes its own leading media and leaves adjacent-page media untouched, including undo", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("left", "LEFT"), symbol("local"), paragraph("middle", "MIDDLE"), symbol("other"), paragraph("right", "RIGHT")]) }); await ui.openEditor();
  geometry(ui, { perPage: 100, owners: { left: 0, local: 1, middle: 1, other: 2, right: 2 } });
  ui.q('[data-journal-shell-action="page-right"]').click();
  const before = JSON.stringify(ui.editor.state.doc.toJSON()); selectAll(ui);
  assert.ok(ui.editor.state.selection instanceof ui.window.MentorJournalRichText.PageSelection);
  ui.editor.dispatch(ui.editor.state.tr.deleteSelection());
  const ids = []; ui.editor.state.doc.descendants((node) => { if (node.attrs.id) ids.push(node.attrs.id); });
  assert.equal(ids.includes("local"), false); assert.equal(ids.includes("other"), true);
  assert.equal(ui.editor.state.doc.firstChild.textContent, "LEFT"); assert.equal(ui.editor.state.doc.lastChild.textContent, "RIGHT");
  ui.q('[data-journal-rich-command="undo"]').click(); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
});

test("formatting a page selection stays on that page and subsequent Ctrl+A cannot expand to another page", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AAAABBBBCCCC")]) }); await ui.openEditor(); geometry(ui);
  ui.select(0); selectAll(ui); assert.equal(selectedText(ui), "AAAA");
  ui.q('[data-journal-rich-command="bold"]').click();
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(ui.richEditor.activeColumn, 0); assert.equal(ui.api.getSnapshot().pages.startPage, 1);
  selectAll(ui); assert.equal(selectedText(ui), "AAAA");
  assert.equal(ui.editor.state.doc.rangeHasMark(1, 5, ui.window.MentorJournalRichText.schema.marks.strong), true);
  assert.equal(ui.editor.state.doc.rangeHasMark(5, 13, ui.window.MentorJournalRichText.schema.marks.strong), false);
});

test("Cmd+A stays on the active page of a scaled spread", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AAAABBBBCCCC")]) }); await ui.openEditor(); geometry(ui, { scale: .4 });
  ui.q('[data-journal-shell-action="page-right"]').click(); assert.equal(ui.richEditor.activeColumn, 1); assert.equal(ui.editor.hasFocus(), true);
  assert.equal(selectAll(ui, true).defaultPrevented, true); assert.equal(selectedText(ui), "BBBB");
  ui.action("next"); selectAll(ui, true); assert.equal(selectedText(ui), "CCCC");
});

test("block-format controls cannot change neighboring portions of a paragraph through a page selection", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AAAABBBBCCCC")]) }); await ui.openEditor(); geometry(ui);
  ui.q('[data-journal-shell-action="page-right"]').click(); selectAll(ui);
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  assert.equal(ui.q('[data-journal-shell-action="format-style"]').disabled, true);
  assert.equal(ui.q('[data-journal-rich-command="heading"]').disabled, true);
  assert.equal(ui.q('[data-journal-rich-command="alignment"]').disabled, true);
  assert.equal(ui.q('[data-journal-rich-command="quote"]').disabled, true);
  assert.equal(ui.q('[data-journal-rich-command="bold"]').disabled, false);
  for (const [name, value] of [["paragraph"], ["heading", 1], ["alignment", "center"], ["quote"], ["bulletList"], ["orderedList"], ["navigationTitle", "Only this page"]]) {
    assert.equal(ui.richEditor.execute(name, value), false, name);
    assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before, name);
  }
  assert.equal(ui.richEditor.setNavigationTitle("Only this page"), false);
  assert.equal(ui.richEditor.captureInsertionContext(), true);
  assert.equal(ui.richEditor.insertElement("heading"), false);
  assert.equal(ui.richEditor.insertElement("quote"), false);
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("blank page and unknown geometry consume select-all safely; native form fields and IME keep their own behavior", async (t) => {
  const flow = [paragraph("left", "LEFT"), rich.schema.nodes.page_break.create({ id: "blank" }).toJSON(), paragraph("right", "RIGHT")];
  const ui = await uiFixture(t, { seed: seed(flow) }); await ui.openEditor();
  assert.equal(selectAll(ui).defaultPrevented, true); assert.equal(ui.editor.state.selection.empty, true);
  geometry(ui, { perPage: 100, owners: { left: 0, blank: 1, right: 2 } });
  ui.q('[data-journal-shell-action="navigation"]').click();
  const page = ui.q('[data-journal-shell-action="page-right"]'); page.focus(); page.click();
  assert.equal(ui.richEditor.activeColumn, 1); assert.equal(ui.editor.hasFocus(), false);
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  assert.equal(selectAll(ui).defaultPrevented, true); assert.equal(ui.editor.state.selection.empty, true);
  assert.equal(ui.richEditor.captureInsertionContext(), false);
  assert.equal(ui.richEditor.execute("heading", 1), false);
  for (const field of [ui.q("#journalSectionTitle"), ui.q('[data-journal-rich-value="fontFamily"]'), ui.q("#journalImageCaption")]) {
    const event = new ui.window.KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
    field.dispatchEvent(event); assert.equal(event.defaultPrevented, false);
  }
  ui.richEditor.composing = true; assert.equal(selectAll(ui, false, { isComposing: true }).defaultPrevented, true); ui.richEditor.composing = false;
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("media-only page selects all of its atoms without extending to neighboring text", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("left", "LEFT"), symbol("one"), symbol("two"), paragraph("right", "RIGHT")]) }); await ui.openEditor();
  geometry(ui, { perPage: 100, owners: { left: 0, one: 1, two: 1, right: 2 } });
  let position; ui.editor.state.doc.descendants((node, at) => { if (node.attrs.id === "one") position = at; });
  ui.editor.dispatch(ui.editor.state.tr.setSelection(ui.window.MentorJournalRichText.NodeSelection.create(ui.editor.state.doc, position))); ui.editor.focus();
  selectAll(ui); const selection = ui.editor.state.selection;
  assert.equal(selection.to - selection.from, 2);
  assert.equal(selectedText(ui), "");
  ui.editor.dispatch(ui.editor.state.tr.deleteSelection());
  assert.equal(ui.editor.state.doc.textContent, "LEFTRIGHT");
  assert.equal(ui.editor.state.doc.childCount, 2);
});

test("UTF-16 characters stay whole and Reading select-all also remains local without a save or history change", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AA😀BBBBCCCC")]) }); ui.action("open"); geometry(ui);
  const before = JSON.stringify(ui.editor.state.doc.toJSON()), revision = (await ui.stored()).document.revision;
  ui.editor.focus(); selectAll(ui);
  assert.equal(selectedText(ui), "AA😀"); assert.equal(ui.api.getSnapshot().mode, "reading");
  await ui.api.flushSave(); assert.equal((await ui.stored()).document.revision, revision);
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  assert.equal(ui.richEditor.getToolbarState().canUndo, false);
});

test("unknown geometry in an atom-only document clears the selection instead of selecting a neighboring node", async (t) => {
  const ui = await uiFixture(t, { seed: seed([symbol("one"), symbol("two")]) }); await ui.openEditor();
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  assert.equal(selectAll(ui).defaultPrevented, true); assert.equal(ui.editor.state.selection.empty, true);
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("changing editing page cancels an old tool insertion context instead of applying it to the previous page", async (t) => {
  const ui = await uiFixture(t, { seed: seed([paragraph("flow", "AAAABBBBCCCC")]) }); await ui.openEditor(); geometry(ui);
  ui.select(0); ui.q('[data-journal-shell-action="choose"]').click();
  assert.equal(ui.api.getSnapshot().shell.popover, "choose"); assert.ok(ui.richEditor.insertionContext);
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  ui.select(5);
  assert.equal(ui.richEditor.activeColumn, 1); assert.equal(ui.richEditor.insertionContext, null);
  assert.equal(ui.api.getSnapshot().shell.popover, null);
  assert.equal(ui.richEditor.insertElement("heading"), false);
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});
