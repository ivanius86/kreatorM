"use strict";
// Real editor/history + isolated IndexedDB; physical artwork/motion stay manual.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const trigger = (ui, name) => ui.q(`[data-journal-shell-action="format-${name}"]`);
const popup = (ui, name) => ui.q(`[data-panel="journal-format-${name}-popup"]`);
const command = (ui, name, arg = "") => ui.q(`[data-journal-rich-command="${name}"][data-rich-arg="${arg}"]`);
const key = (ui, target, value) => {
  const event = new ui.window.KeyboardEvent("keydown", { key: value, bubbles: true, cancelable: true });
  target.dispatchEvent(event); return event;
};
const pointer = (ui, target, type, relatedTarget = null) => {
  const event = new ui.window.MouseEvent(type, { bubbles: true, cancelable: true, relatedTarget });
  target.dispatchEvent(event); return event;
};

test("T and More keep the real selection, use existing commands and preserve history", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Selected words"); ui.select(0, 8);
  const dom = ui.editor.dom, selected = ui.editor.state.selection.toJSON();
  assert.equal(pointer(ui, trigger(ui, "style"), "pointerdown").defaultPrevented, true);
  trigger(ui, "style").click();
  assert.equal(popup(ui, "style").hidden, false);
  assert.deepEqual(ui.editor.state.selection.toJSON(), selected);
  command(ui, "heading", "2").click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "heading");
  assert.equal(ui.editor.state.doc.firstChild.attrs.level, 2);
  assert.equal(popup(ui, "style").hidden, true); assert.equal(ui.editor.hasFocus(), true);
  trigger(ui, "more").click(); command(ui, "heading", "5").click();
  assert.equal(ui.editor.state.doc.firstChild.attrs.level, 5);
  trigger(ui, "style").click(); command(ui, "paragraph").click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "paragraph");
  command(ui, "bold").click();
  trigger(ui, "more").click();
  const color = ui.q('[data-journal-rich-value="color"]');
  color.focus(); color.value = "#abcdef"; color.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  assert.equal(popup(ui, "more").hidden, true);
  const marks = ui.editor.state.doc.firstChild.firstChild.marks;
  assert.ok(marks.some((mark) => mark.type.name === "strong"));
  assert.ok(marks.some((mark) => mark.attrs.color === "#abcdef"));
  const formatted = JSON.stringify(ui.editor.state.doc.toJSON());
  command(ui, "undo").click(); assert.notEqual(JSON.stringify(ui.editor.state.doc.toJSON()), formatted);
  command(ui, "redo").click(); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), formatted);
  await ui.api.flushSave();
  assert.equal(ui.editor.dom, dom); assert.equal((await ui.stored()).document.flow[0].type, "paragraph");
});

test("More exposes quote and page break through the existing canonical editor commands", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("A thought");
  trigger(ui, "more").click(); command(ui, "quote").click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "blockquote");
  command(ui, "undo").click();
  trigger(ui, "more").click(); command(ui, "pageBreak").click();
  assert.ok(ui.editor.state.doc.toJSON().content.some((node) => node.type === "page_break"));
});

test("dropdown keyboard navigation and Escape retain focus without closing the pen", async (t) => {
  const ui = await uiFixture(t); ui.action("open"); ui.action("pen-cover"); ui.input("Text");
  trigger(ui, "style").click();
  const first = command(ui, "paragraph"), last = command(ui, "heading", "3");
  assert.equal(ui.window.document.activeElement, first);
  assert.equal(key(ui, first, "End").defaultPrevented, true); assert.equal(ui.window.document.activeElement, last);
  key(ui, last, "ArrowDown"); assert.equal(ui.window.document.activeElement, first);
  key(ui, first, "ArrowUp"); assert.equal(ui.window.document.activeElement, last);
  assert.equal(key(ui, last, "Escape").defaultPrevented, true);
  assert.equal(ui.window.document.activeElement, trigger(ui, "style"));
  assert.equal(popup(ui, "style").hidden, true);
  assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(ui.q('[data-panel="journal-pen-addon"]').dataset.expanded, "true");
  trigger(ui, "more").click();
  assert.equal(key(ui, command(ui, "quote"), "Tab").defaultPrevented, false);
  trigger(ui, "style").click();
  assert.equal(popup(ui, "more").hidden, true); assert.equal(popup(ui, "style").hidden, false);
  key(ui, command(ui, "paragraph"), "Escape");
  trigger(ui, "more").click();
  pointer(ui, ui.window.document.body, "pointerdown");
  assert.equal(popup(ui, "more").hidden, true); assert.equal(ui.api.getSnapshot().mode, "editor");
});

test("native font/color controls remain terminal and stable across saves, locale and resize", async (t) => {
  const ui = await uiFixture(t); ui.action("open"); ui.action("pen-cover"); ui.input("Selected words"); ui.select(0, 8);
  trigger(ui, "more").click();
  const color = ui.q('[data-journal-rich-value="color"]'), font = ui.q('[data-journal-rich-value="fontFamily"]');
  const editor = ui.editor.dom, state = ui.editor.state;
  for (const control of [color, font]) {
    control.focus();
    assert.equal(pointer(ui, control, "pointerdown").defaultPrevented, false);
    control.click();
    assert.equal(key(ui, control, "Escape").defaultPrevented, false);
    assert.equal(key(ui, control, "ArrowDown").defaultPrevented, false);
    assert.equal(ui.window.document.activeElement, control);
    assert.equal(popup(ui, "more").hidden, false);
  }
  await ui.api.flushSave(); ui.language("en"); ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  assert.equal(ui.q('[data-journal-rich-value="color"]'), color); assert.equal(ui.q('[data-journal-rich-value="fontFamily"]'), font);
  assert.equal(ui.editor.dom, editor); assert.equal(ui.editor.state, state);
  assert.equal(trigger(ui, "more").getAttribute("aria-label"), "More formatting");
  assert.equal(command(ui, "heading", "3").textContent, "Heading 3");
  font.value = "Arial"; font.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  assert.ok(ui.editor.state.doc.firstChild.firstChild.marks.some((mark) => mark.attrs.fontFamily === "Arial"));
});

test("tooltips are localized, hover-only and do not stay pinned after Escape", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor();
  const more = trigger(ui, "more"), hint = ui.q('[data-panel="journal-format-tooltip"]');
  assert.equal(more.hasAttribute("title"), false);
  pointer(ui, more, "pointerover"); assert.equal(hint.hidden, false); assert.equal(hint.textContent, "Dodatno formatiranje");
  assert.equal(more.getAttribute("aria-describedby"), hint.id);
  ui.language("en"); assert.equal(hint.textContent, "More formatting");
  pointer(ui, more, "pointerout", ui.window.document.body); assert.equal(hint.hidden, true);
  assert.equal(more.hasAttribute("aria-describedby"), false);
  more.click(); key(ui, command(ui, "quote"), "Escape");
  assert.equal(ui.window.document.activeElement, more); assert.equal(hint.hidden, true);
  ui.language("sr"); assert.equal(hint.hidden, true);
  pointer(ui, more, "pointerover"); assert.equal(hint.hidden, false);
});

test("alignment tooltip paints outside the toolbar stack above the ornament and anchors to its control", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor();
  const hint = ui.q('[data-panel="journal-format-tooltip"]'), tools = ui.q('[data-panel="journal-top-tools"]');
  const quill = ui.q('[data-panel="journal-toolbar-pen"]'), workspace = ui.q('[data-panel="journal-book-workspace"]');
  const left = command(ui, "alignment", "left");
  workspace.getBoundingClientRect = () => ({ left: 100, top: 80 });
  tools.getBoundingClientRect = () => ({ left: 200, top: 116, width: 600, height: 40 });
  left.getBoundingClientRect = () => ({ left: 450, top: 120, width: 26, height: 30 });
  hint.getBoundingClientRect = () => ({ width: 120, height: 25 });
  pointer(ui, left, "pointerover");
  assert.equal(hint.hidden, false); assert.equal(hint.textContent, left.getAttribute("aria-label"));
  assert.equal(tools.contains(hint), false); assert.equal(hint.parentElement, quill.parentElement);
  assert.ok(Number(ui.window.getComputedStyle(hint).zIndex) > Number(ui.window.getComputedStyle(quill).zIndex));
  assert.equal(hint.style.left, "363px"); assert.equal(hint.style.top, "30px");
  pointer(ui, left, "pointerout", quill); assert.equal(hint.hidden, true);
  assert.equal(ui.api.getSnapshot().mode, "editor");
});

test("toolbar follows pen intent immediately, stays inert during close and hides on module exit", async (t) => {
  const ui = await uiFixture(t, { reducedMotion: false });
  const tools = ui.q('[data-panel="journal-top-tools"]'), surface = ui.q('[data-panel="journal-toolbar-surface"]');
  const addon = ui.q('[data-panel="journal-pen-addon"]');
  const support = ui.q('[data-panel="journal-toolbar-support"]');
  const backplate = ui.q('[data-panel="journal-toolbar-backplate"]');
  assert.equal(support.getAttribute("aria-hidden"), "true");
  assert.equal(support.matches("button, [tabindex], [data-journal-action], [data-journal-shell-action]"), false);
  assert.equal(ui.window.getComputedStyle(support).pointerEvents, "none");
  assert.equal(ui.window.getComputedStyle(support).zIndex, "-2");
  assert.equal(ui.window.getComputedStyle(backplate).zIndex, "-3");
  assert.equal(backplate.parentElement, support.parentElement);
  assert.equal(backplate.getAttribute("aria-hidden"), "true");
  assert.equal(ui.window.getComputedStyle(backplate).pointerEvents, "none");
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open");
  assert.equal(tools.hidden, false); assert.equal(tools.inert, true);
  assert.equal(ui.window.getComputedStyle(surface).visibility, "hidden");
  assert.equal(ui.window.getComputedStyle(support).visibility, "hidden");
  assert.equal(ui.window.getComputedStyle(backplate).visibility, "visible");
  const readingBackplateTransform = ui.window.getComputedStyle(backplate).transform;
  assert.equal(readingBackplateTransform, ui.window.getComputedStyle(support).transform);
  ui.action("pen-cover");
  assert.equal(ui.window.getComputedStyle(support).visibility, "visible");
  assert.equal(ui.window.getComputedStyle(backplate).visibility, "visible");
  assert.notEqual(ui.window.getComputedStyle(backplate).transform, readingBackplateTransform);
  assert.equal(tools.dataset.expanded, addon.dataset.expanded); assert.equal(tools.dataset.expanded, "true"); assert.equal(tools.inert, false);
  trigger(ui, "more").click(); ui.action("pen-cover");
  assert.equal(tools.dataset.expanded, addon.dataset.expanded); assert.equal(tools.dataset.expanded, "false");
  assert.equal(tools.hidden, false); assert.equal(tools.inert, true); assert.equal(popup(ui, "more").hidden, true);
  assert.equal(command(ui, "bold").disabled, true);
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.window.getComputedStyle(backplate).visibility, "visible");
  assert.equal(ui.window.getComputedStyle(backplate).transform, readingBackplateTransform);
  ui.action("pen-cover"); assert.equal(tools.dataset.expanded, "true");
  assert.equal(tools.dataset.expanded, addon.dataset.expanded);
  await ui.api.deactivate(); assert.equal(tools.hidden, true); assert.equal(tools.inert, true);
});

test("opening a content tool or leaving Editor dismisses formatting menus without remounting", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Thought");
  const editor = ui.editor.dom;
  trigger(ui, "more").click(); ui.q('[data-journal-shell-action="choose"]').click();
  assert.equal(popup(ui, "more").hidden, true); assert.equal(ui.api.getSnapshot().shell.popover, "choose");
  trigger(ui, "style").click(); assert.equal(ui.api.getSnapshot().shell.popover, null);
  assert.equal(popup(ui, "style").hidden, false);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(popup(ui, "style").hidden, true); assert.equal(trigger(ui, "style").getAttribute("aria-expanded"), "false");
  assert.equal(ui.editor.dom, editor);
});

test("a slow manual exit keeps the inert surface with its open cover until saving completes", async (t) => {
  let release, entered = false;
  const gate = new Promise((resolve) => { release = resolve; }); t.after(() => release());
  const ui = await uiFixture(t, { repository(repo) {
    return { ...repo, async saveDocument(...args) { entered = true; await gate; return repo.saveDocument(...args); } };
  } });
  ui.action("open"); ui.action("pen-cover"); ui.input("Wait for this save");
  const tools = ui.q('[data-panel="journal-top-tools"]'), surface = ui.q('[data-panel="journal-toolbar-surface"]');
  const addon = ui.q('[data-panel="journal-pen-addon"]');
  ui.action("done-editing"); await ui.until(() => entered);
  assert.equal(ui.api.getSnapshot().pendingExit, true);
  assert.equal(tools.inert, true); assert.equal(command(ui, "bold").disabled, true);
  assert.equal(addon.dataset.expanded, "true"); assert.equal(ui.window.getComputedStyle(surface).opacity, "1");
  release(); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(addon.dataset.expanded, "false");
  assert.equal(ui.window.getComputedStyle(surface).opacity, "1", "return slides behind the cover without fading");
  assert.equal(ui.window.getComputedStyle(surface).visibility, "hidden");
  assert.equal(ui.editor.state.doc.textContent, "Wait for this save");
});
