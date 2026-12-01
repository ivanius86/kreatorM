"use strict";
// Node DOM integration with explicit geometry fixtures, never a browser/layout claim.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");
const rich = require("../../js/journal/richtext");
const clone = (value) => JSON.parse(JSON.stringify(value));
function geometry(ui, { columns = 4, legalOnly = false, charsPerColumn = () => 2 } = {}) {
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage");
  let width = 650;
  const gap = 70, visible = 2;
  const stride = () => (width + gap) / visible;
  Object.defineProperty(viewport, "clientWidth", { get: () => width });
  Object.defineProperty(viewport, "clientHeight", { value: 300 });
  Object.defineProperty(stage, "clientWidth", { value: 1000 });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { get: () => columns * stride() - gap });
  viewport.getBoundingClientRect = () => ({ left: 100, top: 0, width, height: 300 });
  ui.editor.coordsAtPos = (pos) => {
    if (legalOnly) assert.equal(ui.editor.state.doc.resolve(pos).parent.isTextblock, true, "coordinates must use legal text positions");
    const shift = -(Number(/translateX\(([-\d.]+)px\)/.exec(ui.editor.dom.style.transform)?.[1]) || 0);
    const left = 100 + Math.floor(Math.max(0, pos - 1) / charsPerColumn(width)) * stride() - shift;
    return { left, right: left, top: 0, bottom: 20 };
  };
  const resize = () => ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  resize(); return { resize, width(value) { width = value; resize(); } };
}
async function seedText(c, text = "abcdef", bookmark) {
  const pair = await c.repo.ensureDefault({ title: "Journal" });
  const document = await c.repo.saveDocument(pair.journal.id, c.model.withPrototypeText(pair.document, { leftRaw: text, rightRaw: "" }), { expectedRevision: 0 });
  if (bookmark) await c.repo.saveReadingAnchor(pair.journal.id, { nodeId: bookmark === "deleted" ? "deleted-node" : document.flow[0].id, offset: 4, affinity: "after" });
}
const rows = (ui) => [...ui.q('[data-panel="journal-spreads"]').children];

test("gold icon navigation keeps spread numbers, boundaries and document identity", async (t) => {
  const ui = await uiFixture(t, { seed: seedText });
  const previous = ui.q('[data-journal-action="previous"]'), next = ui.q('[data-journal-action="next"]');
  const left = ui.q('[data-panel="journal-page-turn"][data-journal-side="left"]');
  const right = ui.q('[data-panel="journal-page-turn"][data-journal-side="right"]');
  const number = (side) => ui.q(`[data-panel="journal-page-number"][data-journal-side="${side.dataset.journalSide}"]`);
  assert.equal(left.hidden, true); assert.equal(right.hidden, true);
  ui.action("open"); const dimensions = geometry(ui, { columns: 3 });
  await ui.until(() => ui.api.getSnapshot().pages.columns === 3);
  assert.equal(previous.closest('[data-panel="journal-book-pages"]'), ui.q(".journal-book-editor"));
  assert.equal(next.closest(".journal-rich-viewport"), null);
  assert.equal(previous.textContent, ""); assert.equal(next.textContent, "");
  assert.ok(previous.querySelector('svg[aria-hidden="true"]'));
  const icon = next.querySelector("svg"), content = ui.editor.dom;
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  assert.equal(previous.disabled, true); assert.equal(next.disabled, false);
  assert.equal(number(left).textContent, "1");
  assert.equal(number(right).hidden, false);
  assert.equal(number(right).textContent, "2");
  icon.dispatchEvent(new ui.window.MouseEvent("click", { bubbles: true }));
  assert.equal(number(left).textContent, "3");
  assert.equal(number(left).textContent, "3"); assert.equal(number(right).hidden, true);
  assert.equal(next.disabled, true); assert.equal(right.hidden, false);
  ui.language("en");
  assert.equal(previous.getAttribute("aria-label"), "Previous pages");
  assert.equal(next.title, "Next pages"); assert.equal(next.querySelector("svg"), icon);
  dimensions.width(720);
  await ui.until(() => ui.richEditor.geometry.width === (720));
  assert.equal(ui.editor.dom, content); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  ui.action("previous"); assert.equal(next.disabled, false);
  ui.action("toggle"); assert.equal(left.hidden, true); assert.equal(right.hidden, true);
});

test("opening across the wide/compact layout boundary never auto-opens navigation or replaces its DOM", async (t) => {
  const ui = await uiFixture(t, { reducedMotion: false });
  const workspace = ui.q('[data-panel="journal-book-workspace"]'), stage = ui.q(".journal-book-stage");
  let bookWidth = 700;
  Object.defineProperty(ui.window, "innerWidth", { value: 1920 });
  Object.defineProperty(workspace, "clientWidth", { value: 1400 });
  Object.defineProperty(stage, "clientWidth", { get: () => bookWidth });
  const resize = () => ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  const nav = ui.q('[data-panel="journal-navigation"]'), states = [];
  const hidden = Object.getOwnPropertyDescriptor(ui.window.HTMLElement.prototype, "hidden");
  Object.defineProperty(nav, "hidden", { get() { return hidden.get.call(this); }, set(value) { states.push(value); hidden.set.call(this, value); } });
  resize(); assert.equal(ui.api.getSnapshot().shell.layout, "wide");
  ui.action("open");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(nav.hidden, true);
  bookWidth = 1250; resize();
  assert.equal(ui.api.getSnapshot().shell.layout, "compact");
  assert.ok(states.every(Boolean), "no intermediate render exposes the page panel");
  assert.equal(ui.q('[data-panel="journal-navigation"]'), nav);
  ui.q('[data-journal-shell-action="navigation"]').click(); assert.equal(nav.hidden, false);
  bookWidth = 700; resize();
  assert.equal(nav.hidden, false, "layout preserves an explicit open choice");
  ui.q('[data-journal-shell-action="navigation"]').click(); assert.equal(nav.hidden, true);
  bookWidth = 1250; resize(); bookWidth = 700; resize();
  assert.equal(nav.hidden, true, "resize preserves an explicit closed choice");
  ui.action("toggle"); ui.action("open");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(nav.hidden, true);
});

test("book and toolbar remain centered in their workspace and page controls follow its right edge", async (t) => {
  const ui = await uiFixture(t), workspace = ui.q('[data-panel="journal-book-workspace"]'), stage = ui.q(".journal-book-stage");
  let width = 1400, bookWidth = 700;
  Object.defineProperty(ui.window, "innerWidth", { value: 1920 });
  Object.defineProperty(workspace, "clientWidth", { get: () => width });
  Object.defineProperty(stage, "clientWidth", { get: () => bookWidth });
  Object.defineProperty(stage, "offsetTop", { value: 56 });
  const resize = () => ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  const shell = ui.q('[data-panel="journal-editor-shell"]');
  resize();
  assert.equal(shell.style.getPropertyValue("--journal-shell-left"), "274px");
  assert.equal(shell.style.getPropertyValue("--journal-shell-right"), "214px");
  assert.equal(shell.style.getPropertyValue("--journal-book-center"), "700px");
  assert.equal(shell.style.getPropertyValue("--journal-tools-max-width"), "630px");
  assert.equal(shell.style.getPropertyValue("--journal-navigation-left"), "1008px");
  assert.equal(shell.style.getPropertyValue("--journal-navigation-panel-left"), "1028px");
  assert.equal(shell.style.getPropertyValue("--journal-navigation-width"), "340px");
  assert.equal(shell.style.getPropertyValue("--journal-book-top"), "56px");
  assert.equal(shell.style.getPropertyValue("--journal-navigation-top"), "106px");
  assert.equal(shell.dataset.navigationPlacement, "side");
  bookWidth = 1360; resize(); assert.equal(shell.style.getPropertyValue("--journal-book-center"), "700px");
  bookWidth = 1400; resize(); assert.equal(shell.style.getPropertyValue("--journal-book-center"), "700px");
  width = 680; bookWidth = 400; resize();
  assert.equal(parseFloat(shell.style.getPropertyValue("--journal-book-center")), parseFloat(workspace.style.getPropertyValue("--journal-workspace-width")) / 2);
  bookWidth = 1400; resize(); assert.equal(shell.dataset.navigationPlacement, "compact");
});

test("the scaled book stays centered beside the sidebar across repeated width and height changes", async (t) => {
  const ui = await uiFixture(t), workspace = ui.q('[data-panel="journal-book-workspace"]'), stage = ui.q(".journal-book-stage");
  const sidebar = ui.window.document.createElement("aside"); sidebar.id = "mentorSidebar"; ui.window.document.body.prepend(sidebar);
  let viewport = 1920, height = 1080;
  Object.defineProperty(ui.window, "innerWidth", { get: () => viewport });
  Object.defineProperty(ui.window, "innerHeight", { get: () => height });
  Object.defineProperty(ui.q("#journalBookPrototype"), "clientWidth", { get: () => viewport - 266 });
  Object.defineProperty(stage, "clientWidth", { value: 1000 });
  Object.defineProperty(stage, "offsetTop", { value: 108 });
  const scale = () => Number(workspace.style.getPropertyValue("--journal-workspace-scale"));
  const width = () => parseFloat(workspace.style.getPropertyValue("--journal-workspace-width"));
  workspace.getBoundingClientRect = () => ({ left: 315 + (parseFloat(workspace.style.getPropertyValue("--journal-center-offset")) || 0) * scale(), top: 24, width: width() * scale() });
  sidebar.getBoundingClientRect = () => ({ left: 14, right: 234, width: 220 });
  const check = () => {
    for (let count = 0; count < 3; count++) ui.window.dispatchEvent(new ui.window.Event("resize"));
    const bounds = workspace.getBoundingClientRect();
    assert.ok(Math.abs(bounds.left + bounds.width / 2 - (234 + viewport) / 2) < 1e-7);
    const penLeft = bounds.left + ((width() - stage.clientWidth) / 2 + parseFloat(stage.style.getPropertyValue("--journal-pen-open-left"))) * scale();
    assert.ok(penLeft >= 234, "scaled pen stays clear of the sidebar");
  };
  check(); ui.action("open");
  const heightLimit = stage.style.getPropertyValue("--journal-book-height-limit");
  viewport = 1100; check(); assert.ok(scale() < 1);
  viewport = 1920; height = 900; check(); assert.ok(scale() < 1);
  assert.equal(stage.style.getPropertyValue("--journal-book-height-limit"), heightLimit);
  height = 1080; check(); assert.equal(scale(), 1);
});

test("Reading exposes stable real pair rows, selection and navigation without editing content/history", async (t) => {
  const ui = await uiFixture(t, { seed: seedText });
  ui.action("open"); geometry(ui, { legalOnly: true });
  await ui.until(() => rows(ui).length === 2);
  ui.q('[data-journal-shell-action="navigation"]').click();
  const nav = ui.q('[data-panel="journal-navigation"]');
  assert.equal(nav.hidden, false);
  assert.equal(ui.q('[data-panel="journal-top-tools"]').inert, true);
  assert.equal(ui.q('[data-panel="journal-top-tools"]').getAttribute("aria-hidden"), "true");
  assert.equal(ui.window.getComputedStyle(ui.q('[data-panel="journal-toolbar-surface"]')).visibility, "hidden");
  assert.deepEqual(rows(ui).map((row) => row.textContent), ["Stranice 1–2", "Stranice 3–4"]);
  const first = rows(ui)[0], second = rows(ui)[1], state = ui.editor.state;
  second.click(); assert.equal(ui.api.getSnapshot().pages.index, 1);
  assert.equal(second.getAttribute("aria-current"), "page"); assert.equal(first.hasAttribute("aria-current"), false);
  assert.equal(ui.editor.state, state);
  await ui.api.flushReadingAnchor(); ui.language("en");
  assert.equal(rows(ui)[1], second); assert.equal(second.textContent, "Pages 3–4");
  assert.equal(ui.q('[data-panel="journal-navigation"]'), nav);
  assert.equal((await ui.stored()).document.revision, 1);
  first.click(); assert.equal(ui.api.getSnapshot().pages.index, 0);
});

test("the spread keeps logical pairs and disables a missing final right page", async (t) => {
  const ui = await uiFixture(t, { seed: (c) => seedText(c, "abcd") });
  ui.action("open"); geometry(ui, { columns: 3 });
  await ui.until(() => rows(ui).length === 2);
  ui.q('[data-journal-shell-action="navigation"]').click();
  ui.q('[data-journal-shell-action="page-right"]').click();
  assert.equal(ui.api.getSnapshot().pages.startPage, 1);
  assert.equal(rows(ui)[0].getAttribute("aria-current"), "page");
  assert.equal(ui.api.getSnapshot().shell.page, "right");
  rows(ui)[1].click();
  assert.equal(ui.api.getSnapshot().pages.startPage, 3);
  assert.equal(rows(ui)[1].textContent, "Stranice 3–4");
  assert.equal(ui.q('[data-journal-shell-action="page-right"]').disabled, true);
  assert.equal(ui.api.getSnapshot().shell.page, "left");
});

test("consecutive leading breaks keep blank-page reading anchors distinct from the legal text cursor", async (t) => {
  let secondBreak;
  const ui = await uiFixture(t, { async seed(c) {
    const pair = await c.repo.ensureDefault({ title: "Journal" });
    let state = rich.createState(pair.document, { model: c.model });
    state = rich.applyTransaction(state, state.tr.insertText("abcdef")).state;
    state = state.apply(state.tr.setSelection(rich.TextSelection.create(state.doc, 1)));
    for (let i = 0; i < 2; i++) rich.commands.pageBreak(state, (tr) => { state = rich.applyTransaction(state, tr).state; });
    secondBreak = state.doc.child(1).attrs.id;
    await c.repo.saveDocument(pair.journal.id, rich.withRichContent(pair.document, state.doc, { model: c.model }), { expectedRevision: 0 });
    await c.repo.saveReadingAnchor(pair.journal.id, { nodeId: secondBreak, offset: 0, affinity: "before" });
  } });
  ui.action("open"); geometry(ui, { columns: 5 });
  const shift = () => -(Number(/translateX\(([-\d.]+)px\)/.exec(ui.editor.dom.style.transform)?.[1]) || 0);
  ui.editor.coordsAtPos = (pos) => {
    assert.equal(ui.editor.state.doc.resolve(pos).parent.isTextblock, true);
    const left = 100 + (2 + Math.floor(Math.max(0, pos - 3) / 2)) * 360 - shift();
    return { left, right: left, top: 0, bottom: 20 };
  };
  [...ui.q(".journal-rich-content").querySelectorAll("[data-journal-page-break]")].forEach((node, column) => { node.getBoundingClientRect = () => ({ left: 100 + column * 360 - shift(), top: 0, width: 0, height: 0 }); });
  await ui.until(() => rows(ui).length === 3);
  assert.equal(ui.api.getSnapshot().pages.startPage, 1);
  assert.equal(ui.editor.state.selection.$from.parent.type.name, "paragraph");
  assert.equal(ui.q("#journalSectionTitle").disabled, true, "an empty page cannot rename unseen text on a later page");
  await ui.api.flushReadingAnchor();
  assert.deepEqual(clone((await ui.stored()).journal.presentation.readingAnchor), { nodeId: secondBreak, offset: 0, affinity: "before" });
  assert.equal((await ui.stored()).document.revision, 1);
});

test("section title draft survives focus, save, locale and reflow; apply/undo/redo use canonical history", async (t) => {
  const ui = await uiFixture(t, { seed: seedText }); await ui.openEditor();
  const dimensions = geometry(ui); await ui.until(() => rows(ui).length === 2);
  ui.q('[data-journal-shell-action="navigation"]').click();
  const input = ui.q("#journalSectionTitle"), node = ui.editor.dom;
  input.focus(); input.value = "  Moje beleške  "; input.dispatchEvent(new ui.window.Event("input", { bubbles: true }));
  input.click(); input.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(ui.window.document.activeElement, input); assert.equal(ui.api.getSnapshot().mode, "editor");
  await ui.api.flushSave(); ui.language("en"); dimensions.width(720);
  await new Promise((resolve) => ui.window.setTimeout(resolve, 30));
  assert.equal(ui.q("#journalSectionTitle"), input); assert.equal(input.value, "  Moje beleške  ");
  assert.equal(ui.window.document.activeElement, input);
  ui.q('[data-journal-shell-action="title"]').click();
  assert.equal(ui.editor.state.doc.firstChild.attrs.navigationTitle, "Moje beleške");
  await ui.api.flushSave();
  assert.equal((await ui.stored()).document.flow[0].attrs.navigationTitle, "Moje beleške");
  await ui.until(() => rows(ui).some((row) => row.textContent.includes("Moje beleške")));
  ui.q('[data-journal-rich-command="undo"]').click(); assert.equal(ui.editor.state.doc.firstChild.attrs.navigationTitle, null);
  ui.q('[data-journal-rich-command="redo"]').click(); assert.equal(ui.editor.state.doc.firstChild.attrs.navigationTitle, "Moje beleške");
  assert.equal(ui.editor.dom, node);
});

test("page-break button writes an atom and undo restores the exact document without replacing the view", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("abcd"); await ui.api.flushSave(); ui.select(2);
  const before = clone(ui.editor.state.doc.toJSON()), node = ui.editor.dom;
  ui.q('[data-journal-rich-command="pageBreak"]').click();
  assert.equal(ui.editor.state.doc.child(1).type.name, "page_break");
  assert.ok(ui.q("[data-journal-page-break]")); assert.equal(ui.editor.state.selection.$from.parent.textContent, "cd");
  await ui.api.flushSave(); assert.equal((await ui.stored()).document.flow[1].type, "page_break");
  ui.q('[data-journal-rich-command="undo"]').click();
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before); assert.equal(ui.editor.dom, node);
});

for (const bookmark of ["valid", "deleted"]) test(`${bookmark} saved position restores safely without a content migration write`, async (t) => {
  const ui = await uiFixture(t, { seed: (c) => seedText(c, "abcdef", bookmark) });
  ui.action("open"); const dimensions = geometry(ui);
  await ui.until(() => rows(ui).length === 2);
  assert.equal(ui.api.getSnapshot().pages.index, bookmark === "valid" ? 1 : 0);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  await ui.api.flushReadingAnchor();
  const pair = await ui.stored(); assert.equal(pair.document.schemaVersion, 1); assert.equal(pair.document.revision, 1);
  const node = ui.editor.dom; dimensions.width(720);
  await new Promise((resolve) => ui.window.setTimeout(resolve, 30));
  assert.equal(ui.api.getSnapshot().pages.index, bookmark === "valid" ? 1 : 0); assert.equal(ui.editor.dom, node);
  ui.action("edit"); assert.equal(ui.api.getSnapshot().pages.index, bookmark === "valid" ? 1 : 0);
});

test("navigation keyboard shortcuts are scoped outside text inputs and readonly editor", async (t) => {
  const ui = await uiFixture(t, { seed: seedText }); ui.action("open"); geometry(ui);
  await ui.until(() => rows(ui).length === 2);
  const next = ui.q('[data-journal-action="next"]'); next.focus();
  next.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "PageDown", altKey: true, bubbles: true, cancelable: true }));
  assert.equal(ui.api.getSnapshot().pages.index, 1);
  ui.action("edit"); ui.q('[data-journal-shell-action="navigation"]').click();
  const field = ui.q("#journalSectionTitle"); field.focus();
  field.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "PageUp", altKey: true, bubbles: true, cancelable: true }));
  assert.equal(ui.api.getSnapshot().pages.index, 1);
});

test("repeated resize preserves the content bookmark instead of drifting to an earlier spread start", async (t) => {
  let writes = 0;
  const ui = await uiFixture(t, { seed: (c) => seedText(c, "abcdef", "valid"), repository(repo) { return { ...repo, saveReadingAnchor(...args) { writes++; return repo.saveReadingAnchor(...args); } }; } });
  ui.action("open");
  const dimensions = geometry(ui, { charsPerColumn: (width) => width >= 1000 ? 4 : 2 });
  await ui.until(() => ui.api.getSnapshot().pages.index === 1);
  dimensions.width(1200); await ui.until(() => ui.api.getSnapshot().pages.index === 0);
  dimensions.width(650); await ui.until(() => ui.api.getSnapshot().pages.index === 1);
  await ui.api.flushReadingAnchor(); assert.equal(writes, 0, "reflow alone does not replace a saved position");
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("bookmark failure has its own retry and never marks saved text as failed", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { seed: seedText, repository(repo) { return { ...repo, saveReadingAnchor(...args) { return fail ? Promise.reject(new Error("metadata quota")) : repo.saveReadingAnchor(...args); } }; } });
  ui.action("open"); geometry(ui); await ui.until(() => rows(ui).length === 2);
  rows(ui)[1].click(); assert.equal(await ui.api.flushReadingAnchor(), false);
  assert.equal(ui.api.getSnapshot().persistence.status, "saved");
  assert.equal(ui.q('[data-panel="journal-reading-error"]').hidden, false);
  await ui.openEditor(); ui.input("More"); await ui.api.flushSave();
  assert.equal(ui.api.getSnapshot().persistence.status, "saved");
  fail = false; ui.q('[data-journal-shell-action="retry-position"]').click();
  await ui.until(() => !ui.api.getSnapshot().persistence.readingError);
  assert.equal(ui.q('[data-panel="journal-reading-error"]').hidden, true);
});
