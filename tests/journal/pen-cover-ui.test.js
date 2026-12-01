"use strict";
// DOM/state integration only; the user checks physical artwork and motion.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const controls = (ui) => ({
  addon: ui.q('[data-panel="journal-pen-addon"]'),
  pen: ui.q('[data-journal-action="pen-cover"]'),
  plaque: ui.q('[data-panel="journal-pen-cover"]')
});

test("pen appears only with the open book and toggles its additional cover without changing journal content", async (t) => {
  const ui = await uiFixture(t), { addon, pen, plaque } = controls(ui);
  assert.equal(addon.hidden, true); assert.equal(pen.getAttribute("aria-expanded"), "false");
  assert.equal(ui.window.getComputedStyle(addon).display, "none");
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open");
  assert.equal(addon.hidden, false); assert.equal(pen.disabled, false);
  assert.equal(pen.getAttribute("aria-controls"), plaque.id);
  const editor = ui.editor.dom, before = JSON.stringify(ui.editor.state.doc.toJSON());
  const saved = JSON.stringify((await ui.stored()).document);
  const oldLeft = ui.window.getComputedStyle(pen).left;
  pen.querySelector("svg").dispatchEvent(new ui.window.MouseEvent("click", { bubbles: true }));
  assert.equal(addon.dataset.expanded, "true"); assert.equal(pen.getAttribute("aria-expanded"), "true");
  assert.notEqual(ui.window.getComputedStyle(pen).left, oldLeft);
  assert.equal(ui.window.getComputedStyle(plaque).opacity, "1");
  assert.equal(ui.window.getComputedStyle(plaque).zIndex, "-1", "additional cover must sit behind the book canvas");
  assert.ok(["", "auto"].includes(ui.window.getComputedStyle(addon).zIndex), "parent must not trap the plaque in front of the canvas");
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(ui.api.getSnapshot().state, "open");
  assert.equal(ui.editor.dom, editor); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  assert.equal(JSON.stringify((await ui.stored()).document), saved); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  const escape = new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  pen.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, true); assert.equal(addon.dataset.expanded, "false");
  assert.equal(ui.window.document.activeElement, pen); assert.equal(ui.api.getSnapshot().state, "open");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
});

test("pen cover survives save and language changes, respects text controls and resets on close or module exit", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); const { addon, pen } = controls(ui);
  ui.action("pen-cover"); ui.input("My journal stays intact"); await ui.api.flushSave();
  assert.equal(addon.dataset.expanded, "true");
  ui.language("en"); assert.equal(pen.title, "Hide the additional cover");
  const font = ui.q('[data-journal-rich-value="fontFamily"]'); font.focus();
  font.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(addon.dataset.expanded, "true"); assert.equal(ui.window.document.activeElement, font);
  ui.action("toggle"); assert.equal(addon.hidden, true); assert.equal(addon.dataset.expanded, "false");
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open");
  assert.equal(addon.hidden, false); assert.equal(pen.title, "Open the additional cover with the pen");
  ui.action("pen-cover"); await ui.api.deactivate();
  assert.equal(addon.dataset.expanded, "false"); ui.api.activate(); assert.equal(addon.dataset.expanded, "false");
  assert.equal(ui.editor.state.doc.textContent, "My journal stays intact");
});

test("pen stays hidden through main opening animation and closes its cover on the next main close", async (t) => {
  const ui = await uiFixture(t, { reducedMotion: false }), { addon } = controls(ui);
  ui.action("open"); assert.equal(addon.hidden, true);
  await ui.until(() => ui.api.getSnapshot().state === "open"); assert.equal(addon.hidden, false);
  ui.action("pen-cover"); assert.equal(addon.dataset.expanded, "true");
  ui.action("toggle"); assert.equal(addon.hidden, true); assert.equal(addon.dataset.expanded, "false");
});

test("the shortened cover keeps six main tools and a separator, preserves selection and exposes localized tooltips", async (t) => {
  const ui = await uiFixture(t), { plaque, pen } = controls(ui);
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open");
  const buttons = [...plaque.querySelectorAll('button[data-journal-action="cover-tool"]')];
  assert.deepEqual(buttons.map((button) => button.dataset.journalTool), ["image", "audio", "video", "symbols", "drawing", "attachment", "separator"]);
  assert.equal(plaque.querySelector('[data-journal-tool="heading"]'), null);
  assert.equal(plaque.querySelector('[data-journal-tool="quote"]'), null);
  assert.equal(plaque.querySelector("svg").getAttribute("preserveAspectRatio"), "none");
  assert.equal(ui.window.getComputedStyle(ui.q('[data-panel="journal-cover-content"]')).gridTemplateRows, "repeat(3, minmax(0px, 1fr)) minmax(0px, 0.55fr)");
  assert.equal(plaque.inert, true);
  buttons.forEach((button) => { assert.equal(button.disabled, true); button.click(); });
  assert.equal(ui.api.getSnapshot().mode, "reading");
  ui.action("pen-cover"); assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(plaque.inert, false); assert.equal(plaque.getAttribute("aria-hidden"), "false");
  buttons.forEach((button) => assert.equal(button.disabled, false));
  ui.input("Selected words"); ui.select(0, 8);
  const view = ui.editor.dom, document = JSON.stringify(ui.editor.state.doc.toJSON()), selection = ui.editor.state.selection.toJSON();
  const button = (tool) => buttons.find((entry) => entry.dataset.journalTool === tool);
  for (const tool of ["audio", "video", "symbols", "drawing", "attachment", "separator"]) {
    const control = button(tool), down = new ui.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    control.dispatchEvent(down); assert.equal(down.defaultPrevented, true);
    control.querySelector("svg").dispatchEvent(new ui.window.MouseEvent("click", { bubbles: true }));
    assert.equal(ui.api.getSnapshot().shell.popover, tool, tool);
    assert.deepEqual(ui.editor.state.selection.toJSON(), selection);
    const close = ui.q('[data-journal-shell-action="close-context"]');
    close.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    assert.equal(ui.api.getSnapshot().shell.popover, null);
    assert.equal(ui.window.document.activeElement, control);
    assert.equal(pen.getAttribute("aria-expanded"), "true");
  }
  let picks = 0; ui.q("#journalImageFiles").click = () => { picks++; };
  button("image").click(); assert.equal(picks, 0); assert.equal(ui.api.getSnapshot().shell.popover, "image");
  ui.q('[data-journal-shell-action="photo-choose"]').click(); assert.equal(picks, 1);
  ui.q('[data-journal-shell-action="close-context"]').click();
  assert.equal(ui.editor.dom, view); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), document);
  assert.equal(button("image").getAttribute("aria-label"), "Fotografija");
  assert.equal(ui.q("#journalCoverTip-image").textContent, "Fotografija");
  ui.language("en"); assert.equal(button("image").getAttribute("aria-label"), "Photo");
  assert.equal(ui.q("#journalCoverTip-image").textContent, "Photo");
  assert.equal(button("image").hasAttribute("title"), false, "only the small custom tooltip should show");
  ui.action("pen-cover"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(plaque.inert, true); buttons.forEach((entry) => assert.equal(entry.disabled, true));
});

test("upper-toolbar heading and quote remain available while the cover separator keeps existing Apply and undo", async (t) => {
  const ui = await uiFixture(t);
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open"); ui.action("pen-cover");
  ui.input("A real heading");
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  ui.q('[data-journal-shell-action="format-style"]').click();
  ui.q('[data-journal-rich-command="heading"][data-rich-arg="2"]').click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "heading");
  ui.q('[data-journal-rich-command="undo"]').click(); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  ui.q('[data-journal-shell-action="format-more"]').click();
  ui.q('[data-journal-rich-command="quote"]').click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "blockquote");
  ui.q('[data-journal-rich-command="undo"]').click(); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  ui.q('[data-journal-content="separator"]').click(); ui.q('[data-journal-shell-action="apply-tool"]').click();
  assert.ok(ui.editor.state.doc.toJSON().content.some((node) => node.type === "separator"));
  ui.q('[data-journal-rich-command="undo"]').click(); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
});

test("Escape clears returned cover icon feedback until a fresh hover without losing keyboard focus", async (t) => {
  const ui = await uiFixture(t);
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open"); ui.action("pen-cover");
  const button = ui.q('[data-journal-content="symbols"]'), tooltip = ui.q("#journalCoverTip-symbols");
  const document = ui.editor.state.doc, editor = ui.editor.dom;
  button.click();
  ui.q('[data-journal-shell-action="close-context"]').dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(ui.api.getSnapshot().shell.popover, null); assert.equal(ui.window.document.activeElement, button);
  assert.equal(button.dataset.feedbackDismissed, "true");
  assert.equal(ui.window.getComputedStyle(button).outlineStyle, "none", "Escape must also clear the returned icon's focus box");
  assert.equal(ui.window.getComputedStyle(button).boxShadow, "none");
  assert.equal(ui.window.getComputedStyle(tooltip).visibility, "hidden");
  assert.equal(ui.window.getComputedStyle(tooltip).opacity, "0");
  assert.ok(["", "none"].includes(ui.window.getComputedStyle(button.querySelector("svg")).filter));
  ui.language("en");
  assert.equal(ui.window.getComputedStyle(tooltip).visibility, "hidden", "locale rendering must not revive dismissed feedback");
  button.dispatchEvent(new ui.window.Event("pointerenter"));
  assert.equal(button.hasAttribute("data-feedback-dismissed"), false);
  button.dispatchEvent(new ui.window.Event("pointerleave"));
  assert.equal(ui.window.getComputedStyle(tooltip).visibility, "hidden", "keyboard focus alone must not pin the hover label");
  button.click(); assert.equal(ui.api.getSnapshot().shell.popover, "symbols");
  assert.equal(ui.editor.state.doc, document); assert.equal(ui.editor.dom, editor);
  assert.equal(ui.api.getSnapshot().mode, "editor");
});

test("closing the pen saves before Reading; save failure reopens controls without losing the draft", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, async saveDocument(...args) { if (fail) throw new Error("quota"); return repo.saveDocument(...args); } }; } });
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open"); ui.action("pen-cover");
  ui.input("Keep this draft"); ui.action("pen-cover");
  assert.equal(ui.api.getSnapshot().pendingExit, true); assert.equal(controls(ui).addon.dataset.expanded, "false");
  await ui.until(() => controls(ui).addon.dataset.expanded === "true" && !ui.api.getSnapshot().pendingExit);
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(ui.editor.state.doc.textContent, "Keep this draft");
  assert.equal(ui.q('[data-journal-content="image"]').disabled, false);
  fail = false; ui.action("pen-cover"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(controls(ui).addon.dataset.expanded, "false");
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "Keep this draft");
});

test("reopening pen during a pending save keeps the newer editing intent and manual Done closes its cover", async (t) => {
  let release, entered = false;
  const gate = new Promise((resolve) => { release = resolve; }); t.after(() => release());
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, async saveDocument(...args) { entered = true; await gate; return repo.saveDocument(...args); } }; } });
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open"); ui.action("pen-cover");
  ui.input("Continue editing"); ui.action("pen-cover"); await ui.until(() => entered);
  assert.equal(ui.api.getSnapshot().pendingExit, true);
  ui.action("pen-cover"); assert.equal(ui.api.getSnapshot().mode, "editor");
  assert.equal(controls(ui).addon.dataset.expanded, "true"); assert.equal(ui.api.getSnapshot().pendingExit, false);
  const view = ui.editor.dom; release(); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.equal(controls(ui).addon.dataset.expanded, "true"); assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(ui.editor.dom, view);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(controls(ui).addon.dataset.expanded, "false");
});

test("a late failed pen exit cannot reopen its cover after closing and reopening the main book", async (t) => {
  let release, entered = false;
  const gate = new Promise((resolve) => { release = resolve; }); t.after(() => release());
  const ui = await uiFixture(t, { repository(repo) { return { ...repo, async saveDocument() { entered = true; await gate; throw new Error("quota"); } }; } });
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open"); ui.action("pen-cover");
  ui.input("A retained draft"); ui.action("pen-cover"); await ui.until(() => entered);
  ui.action("toggle"); ui.action("open"); await ui.until(() => ui.api.getSnapshot().mode === "reading"); ui.action("edit");
  release(); await ui.until(() => ui.api.getSnapshot().persistence.status === "error");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(controls(ui).addon.dataset.expanded, "false");
  assert.equal(ui.editor.state.doc.textContent, "A retained draft");
});
