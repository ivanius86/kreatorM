"use strict";
// Real PM/session and jsdom with controlled dimensions, not a browser-layout claim.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
function escape(ui, target) { const event = new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); target.dispatchEvent(event); return event; }
function dimensions(ui, wide) {
  Object.defineProperty(ui.window, "innerWidth", { configurable: true, value: 1920 });
  Object.defineProperty(ui.q('[data-panel="journal-book-workspace"]'), "clientWidth", { configurable: true, value: wide ? 1400 : 900 });
  Object.defineProperty(ui.q(".journal-book-stage"), "clientWidth", { configurable: true, value: 700 });
  ui.window.__journalResizeCallbacks.forEach((callback) => callback());
}
for (const wide of [false, true]) test(`Escape closes ${wide ? "wide" : "compact"} pages in Reading and Editor, returns focus and never closes the book`, async (t) => {
  const ui = await uiFixture(t); dimensions(ui, wide); ui.action("open");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.api.getSnapshot().shell.layout, wide ? "wide" : "compact");
  for (const mode of ["reading", "editor"]) {
    if (mode === "editor") ui.action("edit");
    const toggle = action(ui, "navigation"), panel = ui.q('[data-panel="journal-navigation"]');
    toggle.click(); const row = panel.querySelector('[aria-current="page"]'); row.focus();
    const event = escape(ui, row);
    assert.equal(event.defaultPrevented, true); assert.equal(panel.hidden, true);
    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    assert.equal(ui.window.document.activeElement, ui.q('[data-panel="journal-book-stage"]'));
    assert.equal(ui.api.getSnapshot().mode, mode); assert.equal(ui.api.getSnapshot().state, "open");
  }
});
test("Escape in page-title and font fields remains terminal while the wide navigation is open", async (t) => {
  const ui = await uiFixture(t); dimensions(ui, true); await ui.openEditor(); ui.input("Text");
  Object.defineProperty(ui.q(".journal-rich-viewport"), "clientWidth", { value: 650 });
  Object.defineProperty(ui.q(".journal-rich-viewport"), "clientHeight", { value: 300 });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { value: 650 });
  ui.editor.coordsAtPos = () => ({ left: 0, right: 1, top: 0, bottom: 20 }); ui.richEditor.measure(false);
  action(ui, "navigation").click(); const title = ui.q("#journalSectionTitle"), font = ui.q('[data-journal-rich-value="fontFamily"]');
  assert.equal(title.disabled, false);
  const content = JSON.stringify(ui.editor.state.doc.toJSON());
  for (const field of [title, font]) {
    field.focus(); escape(ui, field);
    assert.equal(ui.q('[data-panel="journal-navigation"]').hidden, false);
    assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(ui.window.document.activeElement, field);
  }
  assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), content);
});
test("visible plus reports its open panel for every content tool and collapses on close or Reading", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); const plus = action(ui, "choose"), panel = ui.q('[data-panel="journal-tool-context"]');
  for (const tool of ["audio", "video", "symbols", "drawing", "attachment"]) {
    plus.click(); assert.equal(plus.getAttribute("aria-expanded"), "true");
    ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${tool}"]`).click();
    assert.equal(panel.hidden, false); assert.equal(plus.getAttribute("aria-expanded"), "true");
    action(ui, "close-context").click(); assert.equal(panel.hidden, true); assert.equal(plus.getAttribute("aria-expanded"), "false");
  }
  plus.click(); ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(panel.hidden, true); assert.equal(plus.getAttribute("aria-expanded"), "false");
});
test("autosave/checkpoint keeps media language DOM quiet and editor focus stable; explicit locale and mode changes still render", async (t) => {
  const ui = await uiFixture(t, { enableRecovery: true }); await ui.openEditor();
  ui.richEditor.captureInsertionContext(); ui.richEditor.insertElement("symbols", { symbolKey: "leaf" });
  await ui.api.flushSave(); const view = [...ui.richEditor.mediaViews][0], face = view.face.dom, content = ui.editor.dom;
  let languageCalls = 0; const renderLanguage = view.renderLanguage.bind(view);
  view.renderLanguage = () => { languageCalls++; renderLanguage(); };
  ui.input("Keep focus"); await ui.api.flushRecovery(); await ui.api.flushSave();
  assert.equal(languageCalls, 0); assert.equal(ui.editor.dom, content); assert.equal(view.face.dom, face);
  assert.equal(ui.window.document.activeElement, content);
  assert.equal(ui.q('[data-panel="journal-recovery"]').hidden, true);
  ui.language("en"); assert.ok(languageCalls > 0); assert.equal(content.getAttribute("aria-label"), "Editing journal");
  const calls = languageCalls; ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.ok(languageCalls > calls); assert.equal(content.getAttribute("aria-readonly"), "true");
});
test("unchanged save and page labels retain their text nodes through repeated metadata save notifications", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Text"); await ui.api.flushSave();
  const selectors = [".journal-book-save-status", ".journal-book-pagination", '[data-journal-action="done-editing"]', '[data-journal-action="toggle"]'];
  const textNodes = selectors.map((selector) => ui.q(selector).firstChild);
  await ui.api.flushReadingAnchor(); await ui.api.flushReadingAnchor();
  selectors.forEach((selector, index) => assert.equal(ui.q(selector).firstChild, textNodes[index]));
  assert.equal(ui.window.document.activeElement, ui.editor.dom);
  ui.language("en"); assert.equal(ui.q(".journal-book-save-status").textContent, "Saved");
});
