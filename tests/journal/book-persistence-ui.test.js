"use strict";
// Real ProseMirror + jsdom + isolated fake IndexedDB. No browser/layout claims.
const test = require("node:test");
const assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const rich = require("../../js/journal/richtext");
const clone = (value) => JSON.parse(JSON.stringify(value));
function measuredColumns(ui) {
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage");
  let width = 650;
  Object.defineProperty(viewport, "clientWidth", { get: () => width });
  Object.defineProperty(viewport, "clientHeight", { value: 300 });
  Object.defineProperty(stage, "clientWidth", { value: 1000 });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { get: () => 4 * (width + 70) / 2 - 70 });
  viewport.getBoundingClientRect = () => ({ left: 100, top: 0, width, height: 300, right: 100 + width, bottom: 300 });
  ui.editor.coordsAtPos = (pos) => {
    const shift = -(Number(/translateX\(([-\d.]+)px\)/.exec(ui.editor.dom.style.transform)?.[1]) || 0);
    const x = 100 + Math.floor(Math.max(0, pos - 1) / 2) * (width + 70) / 2 - shift;
    return { left: x, right: x, top: 0, bottom: 20 };
  };
  const resize = () => ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  resize();
  return { resize, width(value) { width = value; resize(); } };
}

test("legacy content opens read-only without a conversion write and uses one stable rich view", async (t) => {
  const ui = await uiFixture(t, { async seed(c) {
    const pair = await c.repo.ensureDefault({ title: "Dnevnik" });
    await c.repo.saveDocument(pair.journal.id, c.model.withPrototypeText(pair.document, { leftRaw: "Hello ", rightRaw: "world\nText " }), { expectedRevision: 0 });
  } });
  assert.equal((await ui.stored()).document.schemaVersion, 1);
  ui.action("open");
  assert.equal(ui.api.getSnapshot().mode, "reading");
  const node = ui.q(".journal-rich-content");
  assert.equal(node.getAttribute("contenteditable"), "false");
  assert.ok(node.textContent.includes("Hello world"));
  ui.action("edit");
  assert.equal(node.getAttribute("contenteditable"), "true");
  ui.action("done-editing");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.q(".journal-rich-content"), node);
  assert.equal(ui.window.document.activeElement, ui.q('[data-journal-action="pen-cover"]'));
  assert.equal((await ui.stored()).document.schemaVersion, 1);
  ui.action("toggle");
  assert.equal(ui.api.getSnapshot().state, "closed");
  assert.equal(ui.api.getSnapshot().animating, false);
});

test("actual editing commits rich text and immutable legacy capture through the production session", async (t) => {
  const ui = await uiFixture(t);
  await ui.openEditor();
  ui.input("Čuvam tekst 😀");
  assert.equal(ui.api.getSnapshot().persistence.dirty, true);
  await ui.api.flushSave();
  const saved = (await ui.stored()).document;
  assert.equal(saved.schemaVersion, 2);
  assert.ok(ui.q(".journal-rich-content").textContent.includes("Čuvam tekst 😀"));
  assert.equal(saved.legacyCapture.leftRaw, "");
  assert.equal(ui.api.getSnapshot().persistence.status, "saved");
});

test("deleting all rich text persists intentionally and unsaved empty content guards reload", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Delete"); await ui.api.flushSave();
  ui.select(0, 6); ui.editor.dispatch(ui.editor.state.tr.deleteSelection());
  assert.equal(ui.api.getSnapshot().hasText, false);
  const event = new ui.window.Event("beforeunload", { cancelable: true }); ui.window.dispatchEvent(event);
  assert.equal(event.defaultPrevented, true);
  await ui.api.flushSave();
  assert.equal(rich.plainText((await ui.stored()).document, { model: ui.model }), "");
});

test("toolbar formatting uses the actual selection and survives save, language and undo/redo", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Hello world"); ui.select(0, 5);
  const field = ui.q(".journal-rich-content");
  ui.q('[data-journal-rich-command="bold"]').click();
  for (const [name, value] of [["fontFamily", "Arial"], ["fontSize", "24"], ["color", "#abcdef"]]) {
    const control = ui.q('[data-journal-rich-value="' + name + '"]');
    control.value = value; control.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  }
  assert.ok(ui.q(".journal-rich-content strong"));
  assert.equal(ui.editor.state.selection.from, 1); assert.equal(ui.editor.state.selection.to, 6);
  const formatted = clone(ui.editor.state.doc.toJSON()), state = ui.editor.state;
  ui.language("en"); await ui.api.flushSave();
  assert.equal(ui.editor.state, state, "save and locale changes do not replace editor state/history");
  assert.equal(ui.q(".journal-rich-content"), field);
  assert.equal(ui.window.document.activeElement, field);
  assert.equal(ui.q('[data-journal-rich-command="bold"]').getAttribute("title"), "Bold");
  ui.q('[data-journal-rich-command="undo"]').click();
  assert.notDeepEqual(clone(ui.editor.state.doc.toJSON()), formatted);
  ui.q('[data-journal-rich-command="redo"]').click();
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), formatted);
});

test("block controls and functional heading/quote contexts change canonical content", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("A paragraph");
  ui.q('[data-journal-shell-action="choose"]').click();
  ui.q('[data-panel="journal-tool-chooser"] [data-shell-tool="heading"]').click();
  const apply = ui.q('[data-journal-shell-action="apply-tool"]');
  assert.equal(apply.disabled, false); apply.click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "heading");
  assert.equal(ui.api.getSnapshot().shell.popover, null);
  const type = ui.q('[data-journal-rich-value="block"]'); type.value = "paragraph";
  type.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  ui.q('[data-journal-rich-command="bulletList"]').click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "bullet_list");
  ui.q('[data-journal-rich-command="bulletList"]').click();
  ui.q('[data-journal-rich-command="quote"]').click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "blockquote");
});

test("drawing requires its explicit composer Insert; Escape closes only context and restores visible plus", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor();
  const plus = ui.q('[data-journal-shell-action="choose"]'); plus.click();
  ui.q('[data-panel="journal-tool-chooser"] [data-shell-tool="drawing"]').click();
  assert.equal(ui.q('[data-journal-shell-action="apply-tool"]').disabled, true);
  const close = ui.q('[data-journal-shell-action="close-context"]');
  close.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(ui.api.getSnapshot().shell.popover, null);
  assert.equal(ui.window.document.activeElement, plus);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("text/select events remain terminal and open contexts survive save/locale updates", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Editing");
  ui.q('[data-journal-shell-action="choose"]').click();
  ui.editor.focus();
  ui.q(".journal-rich-content").dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const select = ui.q('[data-journal-rich-value="fontFamily"]'); select.focus();
  select.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  ui.language("en"); await ui.api.flushSave();
  assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(ui.api.getSnapshot().shell.popover, "choose");
  assert.equal(ui.window.document.activeElement, select);
});

test("readonly rich view refuses document transactions and keeps its selectable DOM", async (t) => {
  const ui = await uiFixture(t); ui.action("open");
  const state = ui.editor.state;
  ui.editor.dispatch(state.tr.insertText("forged"));
  assert.equal(ui.editor.state, state);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  assert.equal(ui.q(".journal-rich-content").getAttribute("aria-readonly"), "true");
});

test("failed Done keeps draft and Editor; retry saves and subsequent Done returns Reading", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, async saveDocument(...args) { if (fail) throw new Error("quota"); return repo.saveDocument(...args); } }; } });
  await ui.openEditor(); ui.input("Keep my draft"); ui.action("done-editing");
  await ui.until(() => ui.api.getSnapshot().persistence.status === "error" && !ui.api.getSnapshot().pendingExit);
  assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(ui.api.getSnapshot().shell.active, true);
  assert.equal(ui.q(".journal-rich-content").textContent, "Keep my draft");
  assert.equal(await ui.api.deactivate(), false);
  assert.equal(ui.api.getSnapshot().shell.active, true);
  fail = false; ui.action("retry-save"); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.q(".journal-rich-content").textContent, "Keep my draft");
});

test("pending Done and instant close/reopen cannot let a late commit reset newer Editor intent", async (t) => {
  let release, entered = false;
  const gate = new Promise((resolve) => { release = resolve; });
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, async saveDocument(...args) { entered = true; await gate; return repo.saveDocument(...args); } }; } });
  await ui.openEditor(); ui.input("Pending"); ui.action("done-editing"); await ui.until(() => entered);
  assert.equal(ui.api.getSnapshot().pendingExit, true);
  assert.equal(ui.q('[data-journal-action="done-editing"]').disabled, false);
  ui.action("toggle"); assert.equal(ui.api.getSnapshot().state, "closed");
  ui.action("open"); ui.action("edit");
  const node = ui.q(".journal-rich-content"), state = ui.editor.state;
  release(); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(ui.editor.state, state);
  assert.equal(ui.window.document.activeElement, node);
});

test("stale tab conflict keeps the rich draft without overwriting the newer durable document", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor();
  const pair = await ui.stored(), external = rich.toRichDocument(pair.document, { model: ui.model });
  external.flow[0].content = [{ type: "text", text: "Other tab" }];
  await ui.repo.saveDocument(pair.journal.id, external, { expectedRevision: 0 });
  ui.input("My draft"); await assert.rejects(ui.api.flushSave(), { code: "JOURNAL_REVISION_CONFLICT" });
  assert.equal(ui.api.getSnapshot().persistence.conflict, true);
  assert.equal(ui.q(".journal-rich-content").textContent, "My draft");
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "Other tab");
});

test("fresh page load restores saved rich formatting rather than projecting it back to raw fields", async (t) => {
  const first = await uiFixture(t); await first.openEditor(); first.input("Saved format"); first.select(0, 5);
  first.q('[data-journal-rich-command="bold"]').click(); await first.api.flushSave();
  const pair = await first.stored();
  const second = await uiFixture(t, { async seed(c) {
    await c.database.table("journals").put(clone(pair.journal));
    await c.database.table("journalDocuments").put(clone(pair.document));
  } });
  second.action("open");
  assert.ok(second.q(".journal-rich-content strong"));
  assert.equal(second.api.getSnapshot().mode, "reading");
  assert.equal(second.api.getSnapshot().persistence.dirty, false);
});

test("load failure leaves existing durable data intact and retry hydrates without empty fallback", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, async initialize() { if (fail) throw new Error("load failed"); return repo.initialize(); } }; } });
  assert.equal(ui.api.getSnapshot().persistence.status, "error");
  assert.equal(ui.q('[data-journal-action="open"]').disabled, true);
  assert.equal(ui.q(".journal-rich-content"), null);
  fail = false; ui.action("retry-save"); await ui.until(() => ui.api.getSnapshot().persistence.ready);
  assert.ok(ui.q(".journal-rich-content"));
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("derived book projection follows the cursor and manual navigation never changes document/history", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("abcdef");
  const dimensions = measuredColumns(ui);
  await ui.until(() => ui.api.getSnapshot().pages.index === 1);
  assert.equal(ui.api.getSnapshot().pages.startPage, 3);
  assert.equal(ui.q(".journal-rich-content").style.transform, "translateX(-720px)");
  const document = clone(ui.editor.state.doc.toJSON());
  ui.action("previous");
  assert.equal(ui.api.getSnapshot().pages.index, 0);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  ui.action("next");
  const state = ui.editor.state;
  dimensions.width(720);
  await ui.until(() => ui.q(".journal-rich-content").style.transform === "translateX(-790px)");
  assert.equal(ui.api.getSnapshot().pages.index, 1);
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), document);
  assert.equal(ui.editor.state, state, "presentation reflow does not make a transaction");
});

test("a queued caret follow cannot undo a later Done and manual Reading navigation", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("abcdef"); measuredColumns(ui);
  await ui.until(() => ui.api.getSnapshot().pages.index === 1);
  ui.action("previous");
  ui.editor.someProp("handleScrollToSelection", (callback) => callback(ui.editor));
  ui.action("done-editing"); ui.action("next");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  await new Promise((resolve) => ui.window.setTimeout(resolve, 40));
  assert.equal(ui.api.getSnapshot().pages.index, 1);
});

test("IME pending projection is consumed after compositionend without a save-driven remount", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("abcdef"); measuredColumns(ui);
  await ui.until(() => ui.api.getSnapshot().pages.index === 1);
  ui.action("previous"); ui.editor.focus();
  const node = ui.editor.dom, document = clone(ui.editor.state.doc.toJSON());
  node.dispatchEvent(new ui.window.CompositionEvent("compositionstart", { bubbles: true }));
  ui.editor.dispatch(ui.editor.state.tr.setSelection(ui.window.MentorJournalRichText.TextSelection.create(ui.editor.state.doc, 7)));
  await new Promise((resolve) => ui.window.setTimeout(resolve, 30));
  assert.equal(ui.api.getSnapshot().pages.index, 0);
  node.dispatchEvent(new ui.window.CompositionEvent("compositionend", { bubbles: true }));
  await ui.until(() => ui.api.getSnapshot().pages.index === 1);
  assert.equal(ui.editor.dom, node);
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), document);
});
