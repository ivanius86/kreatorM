"use strict";
// Real mode/editor/session integration. Artwork placement and motion stay manual.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const controls = (ui) => ({
  quill: ui.q('[data-journal-action="toolbar-pen"]'),
  left: ui.q('[data-journal-action="pen-cover"]'),
  addon: ui.q('[data-panel="journal-pen-addon"]'),
  tools: ui.q('[data-panel="journal-top-tools"]')
});
const escape = (ui, target) => {
  const event = new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  target.dispatchEvent(event); return event;
};
async function reading(ui) { ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open"); }

test("quill appears only with the open book, outside the inert toolbar, and enables the existing Editor", async (t) => {
  const ui = await uiFixture(t, { reducedMotion: false }), { quill, addon, tools } = controls(ui);
  assert.equal(quill.hidden, true);
  ui.action("open"); assert.equal(quill.hidden, true);
  await ui.until(() => ui.api.getSnapshot().state === "open");
  assert.equal(quill.hidden, false); assert.equal(quill.disabled, false);
  assert.equal(quill.getAttribute("aria-expanded"), "false");
  assert.equal(tools.inert, true); assert.equal(tools.contains(quill), false);
  assert.equal(quill.getAttribute("aria-controls"), tools.id);
  assert.equal(quill.querySelector("image").getAttribute("href").split("?")[0], "assets/journal/accessories/golden-quill-edit.png");
  const doc = ui.editor.state.doc, dom = ui.editor.dom;
  quill.querySelector("svg").dispatchEvent(new ui.window.MouseEvent("click", { bubbles: true }));
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(ui.editor.dom.getAttribute("contenteditable"), "true");
  assert.equal(quill.dataset.expanded, "true"); assert.equal(addon.dataset.expanded, "true"); assert.equal(tools.inert, false);
  assert.equal(ui.editor.state.doc, doc); assert.equal(ui.editor.dom, dom);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("top and left controls stay synchronized; closing from the quill saves and returns its own focus", async (t) => {
  const ui = await uiFixture(t), { quill, left, tools } = controls(ui); await reading(ui);
  ui.action("toolbar-pen"); ui.input("My real journal"); ui.select(0, 7);
  const selection = ui.editor.state.selection.toJSON(), doc = ui.editor.state.doc, dom = ui.editor.dom;
  const down = new ui.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  quill.querySelector("svg").dispatchEvent(down); assert.equal(down.defaultPrevented, true);
  assert.deepEqual(ui.editor.state.selection.toJSON(), selection);
  ui.action("toolbar-pen");
  assert.equal(ui.api.getSnapshot().pendingExit, true); assert.equal(tools.inert, true);
  assert.equal(quill.dataset.expanded, "false"); assert.equal(left.getAttribute("aria-expanded"), "false");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.window.document.activeElement, quill);
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "My real journal");
  assert.equal(ui.editor.state.doc, doc); assert.equal(ui.editor.dom, dom);
  ui.action("pen-cover"); assert.equal(quill.getAttribute("aria-expanded"), "true");
  ui.action("toolbar-pen"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(left.getAttribute("aria-expanded"), "false");
});

test("quill honors dropdown/native Escape priority, localized labels and its own keyboard focus", async (t) => {
  const ui = await uiFixture(t), { quill, addon } = controls(ui); await reading(ui); ui.action("toolbar-pen");
  ui.q('[data-journal-shell-action="format-more"]').click();
  escape(ui, ui.q('[data-journal-rich-command="quote"]'));
  assert.equal(ui.api.getSnapshot().shell.formatPopover, null); assert.equal(addon.dataset.expanded, "true");
  const font = ui.q('[data-journal-rich-value="fontFamily"]'); font.focus();
  assert.equal(escape(ui, font).defaultPrevented, false); assert.equal(ui.window.document.activeElement, font);
  ui.language("en"); assert.equal(quill.getAttribute("aria-label"), "Hide tools and finish editing");
  quill.focus(); assert.equal(escape(ui, quill).defaultPrevented, true);
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.window.document.activeElement, quill); assert.equal(addon.dataset.expanded, "false");
  assert.equal(quill.getAttribute("aria-label"), "Show tools and edit journal");
});

test("failed save reopens the quill and toolbar without losing text, then its retry closes normally", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { repository(repo) {
    return { ...repo, async saveDocument(...args) { if (fail) throw new Error("quota"); return repo.saveDocument(...args); } };
  } });
  const { quill, tools } = controls(ui); await reading(ui); ui.action("toolbar-pen"); ui.input("Keep my draft");
  ui.action("toolbar-pen"); await ui.until(() => !ui.api.getSnapshot().pendingExit && quill.dataset.expanded === "true");
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(tools.inert, false);
  assert.equal(ui.editor.state.doc.textContent, "Keep my draft");
  fail = false; ui.action("toolbar-pen"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(quill.dataset.expanded, "false"); assert.equal((await ui.stored()).document.flow[0].content[0].text, "Keep my draft");
});

test("quill can reopen during a slow save and a late acknowledgement cannot close newer editing", async (t) => {
  let release, entered = false;
  const gate = new Promise((resolve) => { release = resolve; }); t.after(() => release());
  const ui = await uiFixture(t, { repository(repo) {
    return { ...repo, async saveDocument(...args) { entered = true; await gate; return repo.saveDocument(...args); } };
  } });
  const { quill, addon, tools } = controls(ui); await reading(ui); ui.action("toolbar-pen"); ui.input("Continue");
  ui.action("toolbar-pen"); await ui.until(() => entered);
  assert.equal(quill.disabled, false); assert.equal(quill.dataset.expanded, "false");
  ui.action("toolbar-pen"); assert.equal(ui.api.getSnapshot().pendingExit, false);
  release(); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.equal(ui.api.getSnapshot().mode, "editor"); assert.equal(tools.inert, false);
  assert.equal(quill.dataset.expanded, "true"); assert.equal(addon.dataset.expanded, "true");
});

test("book/module close hides the quill; reopening starts in Reading without stale tools", async (t) => {
  const ui = await uiFixture(t), { quill, tools } = controls(ui); await reading(ui); ui.action("toolbar-pen");
  ui.action("toggle"); assert.equal(quill.hidden, true); assert.equal(quill.dataset.expanded, "false");
  await reading(ui); assert.equal(quill.hidden, false); assert.equal(quill.dataset.expanded, "false"); assert.equal(tools.inert, true);
  await ui.api.deactivate(); assert.equal(ui.q('[data-panel="journal-editor-shell"]').hidden, true);
  ui.api.activate(); assert.equal(ui.api.getSnapshot().mode, "reading"); assert.equal(quill.dataset.expanded, "false");
});

for (const mobile of [false, true]) test(`leaving ${mobile ? "mobile" : "desktop"} editing returns to Reading with both toolbars closed and text saved`, async (t) => {
  const ui = await uiFixture(t, { mobile }), { quill, tools, addon } = controls(ui);
  await reading(ui);
  const editor = ui.editor.dom;
  for (let cycle = 0; cycle < 3; cycle++) {
    ui.action(mobile ? "compact-edit" : "toolbar-pen");
    ui.input(`Entry ${cycle}. `);
    const text = ui.editor.state.doc.textContent;
    assert.equal(await ui.api.deactivate(), true);
    ui.api.activate();
    assert.equal(ui.api.getSnapshot().mode, "reading");
    assert.equal(ui.api.getSnapshot().state, "open");
    assert.equal(editor.getAttribute("contenteditable"), "false");
    assert.equal(quill.dataset.expanded, "false");
    assert.equal(tools.dataset.expanded, "false");
    assert.equal(tools.inert, true);
    assert.equal(addon.dataset.expanded, "false");
    assert.equal(ui.editor.dom, editor);
    assert.equal(ui.editor.state.doc.textContent, text);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
    assert.equal((await ui.stored()).document.flow.filter((node) => node.type === "paragraph").flatMap((node) => node.content || []).map((node) => node.text || "").join(""), text);
  }
});
