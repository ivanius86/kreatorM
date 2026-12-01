"use strict";
// Real editor/session with controlled box metrics. Physical fit is checked manually.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");

function layout(ui, { viewport: initialWidth = 1920, height: initialHeight = 900, bookWidth = 1000, sidebarWidth: initialSidebarWidth = 0, hostInset: initialHostInset = 0 } = {}) {
  const workspace = ui.q('[data-panel="journal-book-workspace"]'), stage = ui.q('[data-panel="journal-book-stage"]');
  let viewport = initialWidth, sidebarWidth = initialSidebarWidth, viewportHeight = initialHeight, hostInset = initialHostInset;
  const width = () => viewport - 32 - sidebarWidth - hostInset;
  if (sidebarWidth > 0) {
    const sidebar = ui.window.document.createElement("aside");
    sidebar.id = "mentorSidebar";
    sidebar.getBoundingClientRect = () => ({ width: sidebarWidth, right: sidebarWidth + 14 });
    ui.window.document.body.prepend(sidebar);
  }
  const scale = () => Number(workspace.style.getPropertyValue("--journal-workspace-scale"));
  const referenceWidth = () => parseFloat(workspace.style.getPropertyValue("--journal-workspace-width"));
  Object.defineProperty(ui.window, "innerWidth", { get: () => viewport });
  Object.defineProperty(ui.window, "innerHeight", { get: () => viewportHeight });
  Object.defineProperty(ui.window.document.documentElement, "clientWidth", { get: () => viewport });
  Object.defineProperty(ui.window.document.documentElement, "clientHeight", { get: () => viewportHeight });
  Object.defineProperty(ui.q("#journalBookPrototype"), "clientWidth", { get: width });
  Object.defineProperty(stage, "clientWidth", { get: () => viewport <= 1100 ? Math.min(width(), 560) : typeof bookWidth === "function" ? bookWidth(stage) : bookWidth });
  Object.defineProperty(stage, "offsetTop", { value: 108 });
  const matchMedia = ui.window.matchMedia;
  ui.window.matchMedia = (query) => query === "(max-width: 1100px)"
    ? { ...matchMedia(query), matches: viewport <= 1100 } : matchMedia(query);
  workspace.getBoundingClientRect = () => ({ left: 16, top: 24, width: referenceWidth() * scale() });
  const resize = (value = viewport, height = viewportHeight, inset = hostInset) => {
    viewport = value; viewportHeight = height; hostInset = inset;
    for (let i = 0; i < 3; i++) ui.window.dispatchEvent(new ui.window.Event("resize"));
  };
  resize();
  const resizeSidebar = (value) => {
    sidebarWidth = value;
    ui.window.__journalResizeCallbacks.forEach((callback) => callback());
  };
  return { workspace, stage, width, scale, referenceWidth, resize, resizeSidebar };
}

test("collapsing and expanding the sidebar restores book size without replacing the editor", async (t) => {
  const ui = await uiFixture(t), box = layout(ui, { sidebarWidth: 220 });
  ui.action("open"); ui.action("pen-cover"); ui.input("Keep this entry and selection"); await ui.api.flushSave();
  ui.select(0, 4);
  const editor = ui.editor.dom, doc = ui.editor.state.doc, selection = ui.editor.state.selection.toJSON();
  const reference = box.referenceWidth(), originalScale = box.scale(), originalBook = box.stage.style.cssText;
  for (let cycle = 0; cycle < 3; cycle++) {
    for (const sidebarWidth of [180, 120, 70, 120, 180, 220]) box.resizeSidebar(sidebarWidth);
    assert.equal(box.referenceWidth(), reference);
    assert.equal(box.scale(), originalScale);
    assert.equal(box.stage.style.cssText, originalBook);
    assert.equal(ui.editor.dom, editor);
    assert.equal(ui.editor.state.doc, doc);
    assert.deepEqual(ui.editor.state.selection.toJSON(), selection);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  }
});

test("leaving and returning to the journal preserves pen geometry while the hidden book measures zero", async (t) => {
  let visible = true;
  const ui = await uiFixture(t), box = layout(ui, { bookWidth: () => visible ? 1000 : 0 });
  ui.action("open");
  const geometry = () => ["--journal-pen-top", "--journal-pen-open-top", "--journal-pen-cover-top"].map((key) => box.stage.style.getPropertyValue(key));
  const before = geometry(), editor = ui.editor.dom, doc = ui.editor.state.doc;
  for (let cycle = 0; cycle < 3; cycle++) {
    await ui.api.deactivate();
    visible = false; ui.window.document.body.dataset.activeView = "nutrition";
    ui.window.__journalResizeCallbacks.forEach((callback) => callback());
    assert.deepEqual(geometry(), before, "hidden layout must not reset the pen to the book's top");
    visible = true; ui.window.document.body.dataset.activeView = "journal";
    ui.api.activate();
    ui.window.__journalResizeCallbacks.forEach((callback) => callback());
    assert.deepEqual(geometry(), before);
    assert.equal(ui.editor.dom, editor); assert.equal(ui.editor.state.doc, doc);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  }
});

test("restoring the window after enlarging both dimensions restores the original displayed book size", async (t) => {
  const ui = await uiFixture(t), box = layout(ui, { sidebarWidth: 220 });
  ui.action("open"); ui.action("pen-cover"); ui.input("Same pages after window growth"); await ui.api.flushSave();
  const before = { width: box.referenceWidth(), height: box.workspace.style.getPropertyValue("--journal-workspace-height-reference"), scale: box.scale(), physicalWidth: box.stage.clientWidth * box.scale(), pages: box.stage.style.cssText };
  const doc = ui.editor.state.doc, editor = ui.editor.dom;
  for (let cycle = 0; cycle < 3; cycle++) {
    box.resize(2560, 1440); box.resizeSidebar(70);
    box.resize(1920, 900); box.resizeSidebar(220);
    assert.equal(box.referenceWidth(), before.width);
    assert.equal(box.workspace.style.getPropertyValue("--journal-workspace-height-reference"), before.height);
    assert.equal(box.scale(), before.scale);
    assert.equal(box.stage.clientWidth * box.scale(), before.physicalWidth);
    assert.equal(box.stage.style.cssText, before.pages);
    assert.equal(ui.editor.state.doc, doc); assert.equal(ui.editor.dom, editor);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  }
});

test("a capped desktop app does not shrink a complete composition that fits the free viewport", async (t) => {
  const ui = await uiFixture(t), box = layout(ui, { sidebarWidth: 220, hostInset: 402 });
  ui.action("open"); ui.action("pen-cover");
  assert.equal(box.referenceWidth(), 1266);
  assert.equal(box.scale(), 1);
  box.resizeSidebar(70); box.resizeSidebar(220);
  assert.equal(box.scale(), 1);
});

for (const initialViewport of [1280, 1230, 1100]) test(`opening at ${initialViewport}px then maximizing uses the original full desktop display size with the same logical pages`, async (t) => {
  const ui = await uiFixture(t), box = layout(ui, { viewport: initialViewport, height: 720, sidebarWidth: 160, bookWidth(stage) {
    return Math.min(parseFloat(stage.style.getPropertyValue("--journal-book-open-width")), parseFloat(stage.style.getPropertyValue("--journal-book-height-limit")));
  } });
  ui.action("open"); ui.action(initialViewport <= 1100 ? "compact-edit" : "pen-cover");
  ui.input("Keep these exact logical pages after maximizing"); await ui.api.flushSave();
  const doc = ui.editor.state.doc, editor = ui.editor.dom;
  const properties = ["--journal-content-width", "--journal-content-page-width", "--journal-content-height", "--journal-content-gap", "--journal-text-size"];
  const original = properties.map((property) => box.stage.style.getPropertyValue(property));
  for (let cycle = 0; cycle < 2; cycle++) {
    box.resizeSidebar(220); box.resize(1920, 1080, 402);
    assert.ok(Math.abs(box.stage.clientWidth * box.scale() - 1266) < 1e-7);
    assert.ok(box.scale() > 1);
    assert.ok(box.referenceWidth() * box.scale() <= box.width() + 1e-7);
    assert.deepEqual(properties.map((property) => box.stage.style.getPropertyValue(property)), original);
    assert.equal(ui.editor.state.doc, doc); assert.equal(ui.editor.dom, editor);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
    box.resize(1230, 823, 0); box.resizeSidebar(160);
  }
});

test("mobile-first pages keep their full desktop artwork through a transient narrow host during resize", async (t) => {
  const ui = await uiFixture(t, { mobile: true }), box = layout(ui, { viewport: 390 });
  ui.action("open"); ui.action("compact-edit"); ui.input("Keep mobile-first pages and their artwork"); await ui.api.flushSave();
  const doc = ui.editor.state.doc, contentWidth = box.stage.style.getPropertyValue("--journal-content-width");
  // A CSS app-shell transition can briefly leave just 506px in the host,
  // even though the viewport has already switched to the desktop breakpoint.
  box.resize(1440, 900, 902);
  assert.equal(box.width(), 506);
  assert.ok(box.referenceWidth() >= 2 * parseFloat(box.stage.style.getPropertyValue("--journal-direct-book-width")));
  assert.equal(box.workspace.dataset.journalLayout, "book");
  box.resize(1440, 900, 0); box.resize(1920, 1080);
  assert.ok(box.referenceWidth() >= 2 * parseFloat(box.stage.style.getPropertyValue("--journal-direct-book-width")));
  assert.equal(box.stage.style.getPropertyValue("--journal-content-width"), contentWidth);
  assert.ok(box.scale() > 1);
  assert.equal(ui.editor.state.doc, doc);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("narrowing and restoring the window scales the entire desktop spread without moving its content", async (t) => {
  const ui = await uiFixture(t), box = layout(ui);
  ui.action("open"); ui.action("pen-cover"); ui.input("Keep the real entry"); await ui.api.flushSave();
  ui.select(0, 4);
  const editor = ui.editor.dom, pen = ui.q('[data-journal-action="pen-cover"]'), cover = ui.q('[data-panel="journal-pen-cover"]');
  const doc = ui.editor.state.doc, selection = ui.editor.state.selection.toJSON();
  ui.q('[data-journal-content="symbols"]').click();
  const shell = ui.q('[data-panel="journal-editor-shell"]');
  const originalBook = box.stage.style.cssText, originalTools = shell.style.cssText;
  const toolbarSize = box.workspace.dataset.toolbarSize;
  const reference = box.referenceWidth();
  assert.equal(box.scale(), 1);
  assert.equal(ui.q('[data-journal-shell-action="navigation"]').hidden, true);
  for (const viewport of [1440, 1200, 1920]) {
    box.resize(viewport);
    assert.ok(box.referenceWidth() <= reference);
    assert.ok(box.referenceWidth() * box.scale() <= box.width() + 1e-7);
    assert.equal(box.stage.style.cssText, originalBook);
    assert.equal(parseFloat(shell.style.getPropertyValue("--journal-book-center")), box.referenceWidth() / 2);
    assert.equal(box.workspace.dataset.toolbarSize, toolbarSize);
    const offset = parseFloat(box.workspace.style.getPropertyValue("--journal-composition-offset"));
    assert.ok(Math.abs(offset * box.scale() - (viewport <= 1440 ? 40 : 0)) < 1e-7);
    assert.equal(ui.api.getSnapshot().pages.visibleColumns, 2);
    assert.equal(ui.api.getSnapshot().shell.popover, "symbols");
    assert.equal(ui.editor.dom, editor); assert.equal(ui.editor.state.doc, doc);
    assert.equal(ui.q('[data-journal-action="pen-cover"]'), pen); assert.equal(ui.q('[data-panel="journal-pen-cover"]'), cover);
    assert.deepEqual(ui.editor.state.selection.toJSON(), selection);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  }
  box.resize(390);
  assert.equal(box.workspace.dataset.journalLayout, "direct");
  assert.equal(ui.editor.state.doc, doc);
  assert.equal(ui.q('[data-journal-action="compact-edit"]').hidden, false);
  box.resize(1920);
  assert.equal(box.workspace.dataset.journalLayout, "book");
  assert.equal(box.stage.style.cssText, originalBook);
  assert.equal(shell.style.cssText, originalTools);
  assert.equal(box.scale(), 1);
});

test("the complete open book and pen cover fit beside expanded and collapsed intermediate sidebars", async (t) => {
  const ui = await uiFixture(t), box = layout(ui, { sidebarWidth: 220, bookWidth(stage) {
    return Math.min(parseFloat(stage.style.getPropertyValue("--journal-book-open-width")), parseFloat(stage.style.getPropertyValue("--journal-book-height-limit")));
  } });
  box.workspace.getBoundingClientRect = () => ({ left: 16 + (parseFloat(box.workspace.style.getPropertyValue("--journal-center-offset")) || 0) * box.scale(), top: 24, width: box.referenceWidth() * box.scale() });
  box.resize(); ui.action("open"); ui.action("pen-cover"); ui.input("Keep the same desktop page"); await ui.api.flushSave();
  const doc = ui.editor.state.doc, editor = ui.editor.dom;
  const pageWidth = box.stage.style.getPropertyValue("--journal-content-page-width");
  const pageHeight = box.stage.style.getPropertyValue("--journal-content-height");
  for (const viewport of [1440, 1366, 1280, 1230, 1150, 1101, 1920]) {
    box.resize(viewport);
    for (const sidebarWidth of [viewport <= 1440 ? 160 : 220, 70, viewport <= 1440 ? 160 : 220]) {
      box.resizeSidebar(sidebarWidth);
      const scale = box.scale(), offset = parseFloat(box.workspace.style.getPropertyValue("--journal-composition-offset"));
      const bookLeft = box.workspace.getBoundingClientRect().left + ((box.referenceWidth() - box.stage.clientWidth) / 2 + offset) * scale;
      const penLeft = parseFloat(box.stage.style.getPropertyValue("--journal-pen-open-left"));
      const coverLeft = parseFloat(box.stage.style.getPropertyValue("--journal-pen-cover-left"));
      assert.ok(bookLeft + Math.min(penLeft, coverLeft, 0) * scale >= sidebarWidth + 14 + 8 - 1e-7, `left clearance at ${viewport}/${sidebarWidth}`);
      assert.ok(bookLeft + box.stage.clientWidth * scale <= viewport - 8 + 1e-7, `right clearance at ${viewport}/${sidebarWidth}`);
      assert.equal(box.stage.style.getPropertyValue("--journal-content-page-width"), pageWidth);
      assert.equal(box.stage.style.getPropertyValue("--journal-content-height"), pageHeight);
      assert.equal(ui.editor.dom, editor); assert.equal(ui.editor.state.doc, doc);
      assert.equal(ui.api.getSnapshot().persistence.dirty, false);
    }
  }
});

test("formatting and page coordinates work in the scaled spread without ResizeObserver", async (t) => {
  const ui = await uiFixture(t, { setupMedia(w) { w.ResizeObserver = undefined; } }), box = layout(ui);
  ui.action("open"); ui.action("pen-cover"); ui.input("Format me"); ui.select(0, 6);
  box.resize(1120);
  assert.ok(box.scale() < 1);
  const viewport = ui.q(".journal-rich-viewport");
  viewport.getBoundingClientRect = () => ({ left: 100 });
  assert.equal(ui.richEditor.columnAtScreenX(100 + box.scale() * 370, 360), 1);
  ui.q('[data-journal-shell-action="format-style"]').click();
  assert.equal(ui.q('[data-panel="journal-format-style-popup"]').hidden, false);
  ui.q('[data-journal-rich-command="heading"][data-rich-arg="2"]').click();
  assert.equal(ui.editor.state.doc.firstChild.type.name, "heading");
  assert.equal(ui.editor.state.doc.textContent, "Format me");
  assert.equal(ui.api.getSnapshot().mode, "editor");
});

test("the cover slides fully behind the book while its pen stays in front even at a narrow desktop margin", async (t) => {
  const ui = await uiFixture(t), box = layout(ui, { viewport: 1280, bookWidth: 1192 });
  ui.action("open");
  const cover = ui.q('[data-panel="journal-pen-cover"]');
  const shell = ui.q('[data-panel="journal-editor-shell"]');
  const bookWidth = box.stage.style.getPropertyValue("--journal-book-open-width");
  assert.equal(parseFloat(bookWidth), (900 - 240) / (850 / 1280) * 1.2);
  assert.equal(ui.window.getComputedStyle(cover).zIndex, "-1");
  ui.action("pen-cover");
  assert.equal(ui.window.getComputedStyle(cover).zIndex, "-1");
  const pen = ui.q('[data-journal-action="pen-cover"]');
  assert.equal(ui.window.getComputedStyle(pen).zIndex, "3");
  const coverHeight = parseFloat(box.stage.style.getPropertyValue("--journal-pen-cover-height"));
  const coverWidth = parseFloat(box.stage.style.getPropertyValue("--journal-pen-cover-width"));
  const oldCoverHeight = (900 - 240) * .74;
  assert.ok(Math.abs(coverWidth - oldCoverHeight * 655 / 1659) < 1e-7, "the cover retains its horizontal footprint");
  assert.ok(Math.abs(coverHeight - (oldCoverHeight * .60 / .74 + 40 / box.scale())) < 1e-7, "the shortened leather includes 5 extra physical pixels at each edge");
  const coverLeft = parseFloat(box.stage.style.getPropertyValue("--journal-pen-cover-left"));
  assert.ok(Math.abs(coverLeft + coverWidth - (1192 * .05 + 8)) < 1e-7);
  const halfPen = parseFloat(box.stage.style.getPropertyValue("--journal-pen-half-width"));
  const penLeft = parseFloat(box.stage.style.getPropertyValue("--journal-pen-open-left"));
  const penHeight = parseFloat(box.stage.style.getPropertyValue("--journal-pen-height"));
  const penTop = parseFloat(box.stage.style.getPropertyValue("--journal-pen-open-top"));
  assert.ok(Math.abs(penHeight - (900 - 240) * .5) < 1e-7);
  assert.ok(Math.abs(penTop - (1192 * (850 / 1280) * .49 - penHeight / 2 - 30 / box.scale())) < 1e-7, "the pen moves up 30 physical pixels without resizing");
  assert.ok(Math.abs(penLeft + halfPen - coverLeft) < 1e-7);
  assert.ok(coverLeft < -(box.width() - 1192) / 2, "the workspace edge must allow the full slide");
  assert.equal(box.stage.style.getPropertyValue("--journal-book-open-width"), bookWidth);
  assert.equal(shell.style.getPropertyValue("--journal-book-center"), `${box.width() / 2}px`);
  assert.equal(box.scale(), 1);
});

test("the raised cover extends 5 physical pixels at each edge while the pen stays fixed across desktop scales", async (t) => {
  const ui = await uiFixture(t), box = layout(ui);
  ui.action("open"); ui.action("pen-cover");
  const bookWidth = box.stage.style.getPropertyValue("--journal-book-open-width");
  const pageWidth = box.stage.style.getPropertyValue("--journal-content-page-width");
  for (const viewport of [1920, 1200, 1120, 1920]) {
    box.resize(viewport);
    const scale = box.scale(), value = (name) => parseFloat(box.stage.style.getPropertyValue(name));
    const baseHeight = (900 - 240) * .60, penHeight = (900 - 240) * .5;
    const baseTop = 1000 * (850 / 1280) * .49 - baseHeight / 2;
    assert.ok(Math.abs((value("--journal-pen-cover-height") - baseHeight) * scale - 40) < 1e-7);
    assert.ok(Math.abs((value("--journal-pen-cover-top") - baseTop) * scale + 55) < 1e-7);
    assert.ok(Math.abs((value("--journal-pen-cover-top") + value("--journal-pen-cover-height") - baseTop - baseHeight) * scale + 15) < 1e-7, "the bottom extends 5 pixels below its previous position");
    const basePenTop = baseTop + (baseHeight - penHeight) / 2;
    assert.ok(Math.abs((value("--journal-pen-open-top") - basePenTop) * scale + 30) < 1e-7);
    assert.ok(Math.abs((value("--journal-pen-top") - basePenTop) * scale + 30) < 1e-7);
    assert.ok(Math.abs(value("--journal-pen-height") - penHeight) < 1e-7);
    assert.ok(Math.abs(value("--journal-pen-cover-width") - (900 - 240) * .74 * 655 / 1659) < 1e-7);
    assert.equal(box.stage.style.getPropertyValue("--journal-book-open-width"), bookWidth);
    assert.equal(box.stage.style.getPropertyValue("--journal-content-page-width"), pageWidth);
  }
});

test("desktop page dimensions, image flow and typography stay fixed while only responsive display scale changes", async (t) => {
  const image = require("./image-test-helpers");
  const ui = await uiFixture(t, { decodeImage: async () => ({ width: 1, height: 1, close() {} }) });
  const box = layout(ui), viewport = ui.q(".journal-rich-viewport");
  const property = (name) => parseFloat(box.stage.style.getPropertyValue(name));
  const single = () => box.workspace.dataset.journalLayout === "direct";
  const width = () => property(single() ? "--journal-content-page-width" : "--journal-content-width");
  const height = () => property("--journal-content-height");
  const scale = () => box.scale() * property("--journal-direct-scale");
  const gap = () => property("--journal-content-gap");
  const pageWidth = () => (property("--journal-content-width") - gap()) / 2;
  Object.defineProperty(viewport, "clientWidth", { get: () => Math.round(width()) });
  Object.defineProperty(viewport, "clientHeight", { get: () => Math.round(height()) });
  viewport.getBoundingClientRect = () => ({ left: 100, top: 24, width: width() * scale(), height: height() * scale() });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { get: () => (pageWidth() + gap()) * 4 - gap() });
  const measure = () => {
    // jsdom does not resolve inherited CSS custom properties to computed pixels.
    viewport.style.width = `${width()}px`; viewport.style.height = `${height()}px`;
    ui.richEditor.measure(false);
  };
  measure();
  ui.action("open"); ui.action("pen-cover"); ui.input("Desktop paragraph, image and another paragraph");
  ui.q('[data-journal-shell-action="choose"]').click();
  ui.q('[data-panel="journal-tool-chooser"] [data-shell-tool="image"]').click();
  const input = ui.q("#journalImageFiles");
  Object.defineProperty(input, "files", { value: [image.blob()] });
  input.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
  const insert = ui.q('[data-journal-shell-action="photo-insert"]');
  await ui.until(() => !insert.disabled); insert.click();
  await ui.until(() => ui.q(".journal-flow-image .journal-photo-image")?.hasAttribute("src"));
  measure(); await ui.api.flushSave();
  const content = ui.editor.dom, doc = ui.editor.state.doc, photo = ui.q(".journal-photo-image");
  const geometry = { width: ui.richEditor.geometry.stride - gap(), height: height(), gap: gap(), font: box.stage.style.getPropertyValue("--journal-text-size"), image: content.style.getPropertyValue("--journal-image-block-height") };
  for (const viewportWidth of [1100, 800, 390, 1920, 2560, 1280, 390, 1920]) {
    box.resize(viewportWidth); measure();
    assert.ok(Math.abs(ui.richEditor.geometry.stride - gap() - geometry.width) < 1e-7, JSON.stringify({ viewportWidth, actual: ui.richEditor.geometry, expected: geometry, computed: ui.window.getComputedStyle(viewport).width }));
    assert.equal(height(), geometry.height);
    assert.equal(gap(), geometry.gap);
    assert.equal(box.stage.style.getPropertyValue("--journal-text-size"), geometry.font);
    assert.equal(content.style.getPropertyValue("--journal-image-block-height"), geometry.image);
    assert.equal(ui.richEditor.geometry.columns, 4);
    assert.equal(ui.richEditor.columnAtScreenX(100 + scale() * (ui.richEditor.geometry.stride + 10)), 1);
    assert.equal(ui.editor.dom, content); assert.equal(ui.editor.state.doc, doc); assert.equal(ui.q(".journal-photo-image"), photo);
    assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  }
});

test("a narrow window opens instantly with one scaled desktop page and direct editing controls", async (t) => {
  const ui = await uiFixture(t, { mobile: true, reducedMotion: false });
  const box = layout(ui, { viewport: 390 });
  const edit = ui.q('[data-journal-action="compact-edit"]');
  const close = ui.q('[data-journal-action="compact-close"]');
  const viewport = ui.q(".journal-rich-viewport");
  Object.defineProperty(viewport, "clientWidth", { value: 270 });
  Object.defineProperty(viewport, "clientHeight", { value: 260 });
  Object.defineProperty(ui.editor.dom, "scrollWidth", { value: 556 });

  assert.equal(edit.parentElement.hidden, true);
  ui.action("open");
  assert.equal(box.workspace.dataset.journalLayout, "direct");
  assert.equal(box.stage.dataset.bookState, "open");
  assert.equal(box.scale(), 1);
  assert.equal(box.referenceWidth(), box.width());
  assert.equal(parseFloat(box.stage.style.getPropertyValue("--journal-text-size")), (900 - 240) / (850 / 1280) * .0165);
  assert.ok(parseFloat(box.stage.style.getPropertyValue("--journal-direct-scale")) < 1);
  assert.equal(edit.parentElement.hidden, false);
  assert.equal(ui.q('[data-journal-action="pen-cover"]').parentElement.hidden, true);
  ui.action("compact-edit");
  ui.input("Edit on the enlarged page");
  ui.richEditor.measure(false);
  assert.equal(edit.getAttribute("aria-pressed"), "true");
  assert.equal(ui.api.getSnapshot().pages.visibleColumns, 1);
  ui.action("next");
  assert.equal(box.stage.dataset.mobilePage, "right");
  ui.action("previous");
  assert.equal(box.stage.dataset.mobilePage, "left");
  ui.q('[data-journal-shell-action="choose"]').click();
  assert.equal(ui.api.getSnapshot().shell.popover, "choose");
  ui.window.document.activeElement.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(ui.api.getSnapshot().shell.popover, null);

  ui.action("compact-edit");
  await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "Edit on the enlarged page");
  close.click();
  await ui.until(() => box.stage.dataset.bookState === "closed");
  assert.equal(edit.parentElement.hidden, true);
});

test("routine Saved badge stays hidden while save failure and retry remain visible and preserve the draft", async (t) => {
  let fail = true;
  const ui = await uiFixture(t, { repository(repo) {
    return { ...repo, async saveDocument(...args) { if (fail) throw new Error("quota"); return repo.saveDocument(...args); } };
  } });
  const status = ui.q(".journal-book-save-status");
  assert.equal(status.hidden, true);
  await ui.openEditor(); ui.input("Preserved draft");
  await assert.rejects(ui.api.flushSave());
  assert.equal(status.hidden, false); assert.equal(status.dataset.saveState, "error");
  const retry = ui.q('[data-journal-action="retry-save"]'); assert.equal(retry.hidden, false);
  assert.equal(ui.editor.state.doc.textContent, "Preserved draft");
  fail = false; retry.click(); await ui.until(() => ui.api.getSnapshot().persistence.status === "saved");
  assert.equal(status.hidden, true); assert.equal(retry.hidden, true);
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "Preserved draft");
});
