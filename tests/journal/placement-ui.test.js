"use strict";
// Real PM/session in jsdom with explicit geometry; no browser or physical layout claims.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers"), av = require("./av-test-helpers"), image = require("./image-test-helpers");
const clone = (value) => JSON.parse(JSON.stringify(value));
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
const tick = (ui) => new Promise((resolve) => ui.window.requestAnimationFrame(resolve));
function find(ui) { let found; ui.editor.state.doc.descendants((node, at) => { if (["journal_image", "journal_symbol", "journal_audio", "journal_video"].includes(node.type.name)) found = { node, at }; }); return found; }
function select(ui) { const item = find(ui); ui.editor.dispatch(ui.editor.state.tr.setSelection(ui.window.MentorJournalRichText.NodeSelection.create(ui.editor.state.doc, item.at))); }
function pointer(ui, target, type, x = 100, y = 100, id = 1) {
  const event = new ui.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(event, "pointerId", { value: id }); target.dispatchEvent(event); return event;
}
function measured(ui, column = 0) {
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage"), content = ui.editor.dom;
  Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 650 });
  Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 300 });
  Object.defineProperty(stage, "clientWidth", { configurable: true, value: 1000 });
  Object.defineProperty(content, "scrollWidth", { configurable: true, value: 1370 });
  const shift = () => -(Number(/translateX\(([-\d.]+)px\)/.exec(content.style.transform)?.[1]) || 0);
  viewport.getBoundingClientRect = () => ({ left: 100, top: 20, width: 650, height: 300 });
  ui.editor.coordsAtPos = () => ({ left: 100 - shift(), right: 101 - shift(), top: 20, bottom: 40 });
  for (const view of ui.richEditor.mediaViews) {
    view.dom.getBoundingClientRect = () => ({ left: 100 + column * 360 - shift(), top: 20, width: 290, height: 1 });
    view.face.dom.getBoundingClientRect = () => ({ left: 100 + column * 360 - shift(), top: 50, width: 290, height: 160 });
  }
  ui.richEditor.measure(false);
}
async function setup(t, kind = "symbols", free = true) {
  const urls = { created: [], revoked: [] };
  const ui = await uiFixture(t, { urls, setupMedia: av.setupMedia, decodeImage: async () => ({ width: 1, height: 1, close() {} }) });
  await ui.openEditor(); ui.input("Keep this text");
  action(ui, "choose").click(); ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${kind}"]`).click();
  if (kind === "symbols") ui.q('[data-journal-shell-action="insert-symbol"][data-symbol-key="leaf"]').click();
  else {
    const input = ui.q(kind === "image" ? "#journalImageFiles" : "#journalAVFile");
    Object.defineProperty(input, "files", { configurable: true, value: [kind === "image" ? image.blob() : kind === "audio" ? av.wav() : av.video()] });
    input.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
    if (kind === "image") {
      const insert = ui.q('[data-journal-shell-action="photo-insert"]');
      await ui.until(() => !insert.disabled); insert.click();
    }
  }
  await ui.until(() => find(ui));
  if (kind !== "symbols") await ui.until(() => ui.q(kind === "image" ? ".journal-flow-image img" : `.journal-flow-av ${kind}`).hasAttribute("src"));
  await tick(ui); measured(ui); select(ui); await tick(ui);
  if (free) { action(ui, "placement-free").click(); await tick(ui); assert.ok(find(ui).node.attrs.placement); }
  await ui.api.flushSave();
  return { ...ui, urls, handle: (corner = "move") => kind === "image" && corner === "move" ? ui.q(".journal-photo") : ui.q(`[data-journal-placement-handle="${corner}"]`) };
}

for (const method of ["button", "corner"]) test(`a freshly uploaded full-width photo grows immediately through its ${method}, within page/frame bounds`, async (t) => {
  const ui = await setup(t, "image", false), before = clone(ui.editor.state.doc.toJSON());
  const photo = ui.q(".journal-photo-image"), source = photo.src;
  if (method === "button") ui.q('[data-journal-photo-action="grow"]').click();
  else { pointer(ui, ui.handle("se"), "pointerdown"); pointer(ui, ui.window.document, "pointermove", 135, 125); await tick(ui); pointer(ui, ui.window.document, "pointerup", 135, 125); }
  const placement = clone(find(ui).node.attrs.placement);
  assert.ok(placement.rect.width > 1, "transparent PNG padding must not stop the first enlargement");
  const api = ui.window.MentorJournalData.Placement;
  assert.deepEqual(clone(api.fitPhoto(placement.rect, placement.rotation || 0, 290, 300)), placement.rect);
  assert.equal(photo.src, source); assert.equal(placement.reserveFlow, true);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  ui.richEditor.execute("redo"); assert.deepEqual(clone(find(ui).node.attrs.placement), placement);
  for (let i = 0; i < 12; i++) ui.q('[data-journal-photo-action="grow"]').click();
  const maximum = clone(find(ui).node.attrs.placement);
  assert.deepEqual(clone(api.fitPhoto(maximum.rect, maximum.rotation || 0, 290, 300)), maximum.rect);
  assert.equal(ui.api.getSnapshot().persistence.status === "error", false);
  await ui.api.flushSave(); const pair = await ui.stored(), records = await ui.database.table("media").toArray();
  const next = await uiFixture(t, { async seed(c) {
    await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document));
  } });
  next.action("open"); measured(next);
  assert.deepEqual(clone(find(next).node.attrs.placement), maximum);
  assert.equal(next.api.getSnapshot().persistence.dirty, false);
});

test("direct drag of a new photo previews without writing, clicks do not move it, and one release creates one undo step", async (t) => {
  const ui = await setup(t, "image", false), face = ui.q(".journal-flow-image"), photo = ui.q(".journal-photo");
  const before = clone(ui.editor.state.doc.toJSON()), src = ui.q(".journal-photo-image").src;
  assert.equal(ui.q('[data-journal-photo-action="move"]'), null);
  assert.equal(ui.q('[data-journal-placement-handle="move"]').hidden, true);
  assert.equal(ui.window.getComputedStyle([...ui.richEditor.mediaViews][0].spacer).display, "none");
  pointer(ui, photo, "pointerdown"); pointer(ui, ui.window.document, "pointerup");
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  pointer(ui, photo, "pointerdown"); pointer(ui, ui.window.document, "pointermove", 125, 120); await tick(ui);
  assert.ok(ui.richEditor.placementController.active, "a selection layout must not cancel the new gesture");
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  assert.equal(face.closest('[data-panel="journal-placement-layer"]') != null, true);
  assert.ok([...ui.richEditor.mediaViews][0].previewingFlow);
  assert.equal(ui.window.getComputedStyle([...ui.richEditor.mediaViews][0].spacer).display, "flex");
  pointer(ui, ui.window.document, "pointerup", 125, 120);
  const after = clone(ui.editor.state.doc.toJSON()); assert.notDeepEqual(after, before);
  assert.ok(find(ui).node.attrs.placement); assert.equal(ui.q(".journal-flow-image"), face);
  assert.equal(find(ui).node.attrs.placement.reserveFlow, true);
  assert.equal([...ui.richEditor.mediaViews][0].spacer.hidden, false);
  assert.equal(ui.q(".journal-photo-image").src, src);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  ui.richEditor.execute("redo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), after);
});

test("dragging a scaled photo uses the displayed distance and saves its normalized placement", async (t) => {
  const ui = await setup(t, "image"), photo = ui.q(".journal-photo");
  ui.richEditor.getScale = () => .5;
  const before = find(ui).node.attrs.placement.rect;
  pointer(ui, photo, "pointerdown");
  pointer(ui, ui.window.document, "pointermove", 100, 115);
  pointer(ui, ui.window.document, "pointerup", 100, 115);
  const after = find(ui).node.attrs.placement.rect;
  assert.ok(Math.abs(after.y - before.y - .1) < 1e-7);
  assert.equal(after.width, before.width);
  await ui.api.flushSave();
  ui.richEditor.execute("undo");
  assert.deepEqual(clone(find(ui).node.attrs.placement.rect), clone(before));
});

for (const reason of ["escape", "pointercancel", "lostpointercapture", "mode"]) test(`direct flow-photo drag cancels on ${reason} without a placement write or detached photo`, async (t) => {
  const ui = await setup(t, "image", false), face = ui.q(".journal-flow-image"), photo = ui.q(".journal-photo");
  const before = clone(ui.editor.state.doc.toJSON());
  pointer(ui, photo, "pointerdown"); pointer(ui, ui.window.document, "pointermove", 130, 120); await tick(ui);
  if (reason === "escape") face.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  else if (reason === "pointercancel") pointer(ui, ui.window.document, "pointercancel");
  else if (reason === "lostpointercapture") pointer(ui, ui.richEditor.controlsPlane, "lostpointercapture");
  else ui.action("done-editing");
  pointer(ui, ui.window.document, "pointerup", 130, 120);
  assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  assert.equal(ui.richEditor.placementController.active, null);
  assert.equal(ui.editor.dom.contains(face), true); assert.equal([...ui.richEditor.mediaViews][0].previewingFlow, false);
  assert.equal(ui.window.getComputedStyle([...ui.richEditor.mediaViews][0].spacer).display, "none");
});

test("photo hover follows the picture and resize controls and clears on leaving, without content changes", async (t) => {
  const ui = await setup(t, "image"), face = ui.q(".journal-flow-image"), controls = ui.q('[data-panel="journal-placement-controls"]');
  const before = ui.editor.state.doc;
  face.dispatchEvent(new ui.window.MouseEvent("pointerenter")); assert.equal(controls.dataset.photoHover, "true");
  face.dispatchEvent(new ui.window.MouseEvent("pointerleave", { relatedTarget: ui.handle("se") }));
  assert.equal(controls.dataset.photoHover, "true");
  controls.dispatchEvent(new ui.window.MouseEvent("pointerleave", { relatedTarget: ui.window.document.body }));
  assert.equal(controls.dataset.photoHover, "false");
  assert.equal(ui.editor.state.doc, before); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("framed flow photo rotates and resizes as one saved group through direct controls, undo and Reading without replacing media", async (t) => {
  const ui = await setup(t, "image", false), face = ui.q(".journal-flow-image"), photo = ui.q(".journal-photo-image"), frame = ui.q('[data-panel="journal-photo-frame"]');
  const content = ui.editor.dom, source = photo.src, created = ui.urls.created.length;
  const before = clone(ui.editor.state.doc.toJSON()), original = clone(find(ui).node.attrs);
  const control = (name) => ui.q(`[data-journal-photo-action="${name}"]`);
  photo.dispatchEvent(new ui.window.Event("load"));
  assert.equal(photo.parentElement, frame.parentElement); assert.equal(photo.nextSibling, frame);
  assert.equal(frame.getAttribute("aria-hidden"), "true"); assert.match(frame.src, /vintage-torn-tape\.png$/);
  control("shrink").click();
  const smaller = clone(find(ui).node.attrs.placement); assert.ok(smaller); assert.ok(smaller.rect.width < 1);
  assert.equal(ui.q('[data-panel="journal-tool-context"]').hidden, true);
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').hidden, false);
  assert.equal(ui.richEditor.getSelectedElement()?.nodeId, original.id);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(ui.editor.state.doc.toJSON()), before);
  ui.richEditor.execute("redo"); assert.deepEqual(clone(find(ui).node.attrs.placement), smaller);
  control("rotate-right").click(); assert.equal(find(ui).node.attrs.placement.rotation, 5);
  const rotated = clone(find(ui).node.attrs.placement);
  assert.equal(face.parentElement.style.transform, "rotate(5deg)");
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').style.transform, "rotate(5deg)");
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').hidden, false);
  await ui.api.flushSave();
  const stationary = ui.editor.state.doc;
  pointer(ui, ui.handle("se"), "pointerdown"); pointer(ui, ui.window.document, "pointerup");
  assert.equal(ui.editor.state.doc, stationary, "a stationary rotated handle must not write or add history");
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  control("grow").click(); assert.ok(find(ui).node.attrs.placement.rect.width > rotated.rect.width);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(find(ui).node.attrs.placement), rotated);
  ui.language("en"); assert.equal(control("rotate-left").title, "Rotate left by 5°");
  assert.equal(ui.q(".journal-flow-image"), face); assert.equal(ui.q('[data-panel="journal-photo-frame"]'), frame);
  assert.equal(ui.editor.dom, content); assert.equal(photo.src, source); assert.equal(ui.urls.created.length, created);
  assert.equal(find(ui).node.attrs.mediaId, original.mediaId); assert.equal(ui.editor.state.doc.textContent, "Keep this text");
  await ui.api.flushSave(); const stored = await ui.stored(), records = await ui.database.table("media").toArray();
  const savedPhoto = stored.document.flow.find((node) => node.type === "journal_image");
  assert.deepEqual(clone(savedPhoto.attrs.placement), rotated); assert.equal(records.length, 1);
  assert.deepEqual(new Uint8Array(await records[0].blob.arrayBuffer()), new Uint8Array(await image.blob().arrayBuffer()));
  control("lock").click(); assert.equal(find(ui).node.attrs.placement.locked, true);
  assert.equal(control("rotate-right").disabled, true);
  assert.equal(ui.richEditor.transformImage(original.id, "grow"), false);
  control("lock").click(); assert.equal(find(ui).node.attrs.placement.locked, false);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.q('[data-panel="journal-photo-tools"]').hidden, true);
  assert.equal(ui.richEditor.transformImage(original.id, "rotate-right"), false);
  const next = await uiFixture(t, { async seed(c) {
    await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(stored.journal)); await c.database.table("journalDocuments").put(clone(stored.document));
  } });
  next.action("open"); measured(next);
  assert.deepEqual(clone(find(next).node.attrs.placement), rotated);
  assert.ok(next.q('[data-panel="journal-photo-frame"]')); assert.equal(next.api.getSnapshot().persistence.dirty, false);
});
test("free drag previews without doc writes; one commit/undo/redo keeps anchor, text and stable face", async (t) => {
  const ui = await setup(t), initial = clone(find(ui).node.attrs.placement), dom = ui.editor.dom, face = ui.q(".journal-flow-symbol");
  assert.equal(ui.editor.dom.contains(face), false); assert.equal(face.closest('[data-panel="journal-placement-layer"]') != null, true);
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').hidden, false);
  pointer(ui, ui.handle(), "pointerdown"); pointer(ui, ui.window.document, "pointermove", 125, 120);
  await tick(ui);
  assert.deepEqual(clone(find(ui).node.attrs.placement), initial);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  pointer(ui, ui.window.document, "pointerup", 125, 120);
  const placed = clone(find(ui).node.attrs.placement); assert.notDeepEqual(placed, initial);
  assert.equal(ui.api.getSnapshot().persistence.dirty, true); assert.equal(ui.editor.dom, dom); assert.equal(ui.q(".journal-flow-symbol"), face);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(find(ui).node.attrs.placement), initial);
  ui.richEditor.execute("redo"); assert.deepEqual(clone(find(ui).node.attrs.placement), placed);
  assert.equal(ui.editor.state.doc.textContent, "Keep this text"); assert.equal(ui.api.getSnapshot().pages.columns, 4);
});

test("photo stays on its owning page with only bounded frame bleed through rotation, undo and reload", async (t) => {
  const ui = await setup(t, "image"), layer = ui.q('[data-panel="journal-placement-layer"]');
  assert.equal(layer.parentElement, ui.q(".journal-book-editor"));
  assert.equal(ui.q(".journal-rich-viewport").contains(layer), false);
  assert.equal(ui.q('[data-journal-placement-select]').hidden, true);
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').dataset.mediaKind, "journal_image");
  pointer(ui, ui.handle(), "pointerdown"); pointer(ui, ui.window.document, "pointerup", -50, -50);
  const moved = clone(find(ui).node.attrs.placement);
  assert.ok(moved.allowOverflow); assert.ok(moved.rect.x < 0 && moved.rect.y < 0);
  const portal = ui.q(".journal-positioned-media"), source = ui.q(".journal-photo-image").src;
  assert.ok(parseFloat(portal.style.left) < 0 && parseFloat(portal.style.top) < 0);
  ui.q('[data-journal-photo-action="rotate-right"]').click();
  const rotated = clone(find(ui).node.attrs.placement); assert.equal(rotated.rotation, 5);
  assert.deepEqual(clone(ui.window.MentorJournalData.Placement.fitPhoto(rotated.rect, rotated.rotation, 290, 300)), rotated.rect);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(find(ui).node.attrs.placement), moved);
  ui.richEditor.execute("redo"); assert.deepEqual(clone(find(ui).node.attrs.placement), rotated);
  assert.equal(ui.q(".journal-photo-image").src, source); await ui.api.flushSave();
  const pair = await ui.stored(), records = await ui.database.table("media").toArray();
  const next = await uiFixture(t, { async seed(c) {
    await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document));
  } });
  next.action("open"); measured(next);
  assert.deepEqual(clone(find(next).node.attrs.placement), rotated);
  assert.ok(parseFloat(next.q(".journal-positioned-media").style.left) < 0);
  assert.equal(next.api.getSnapshot().persistence.dirty, false);
});

test("first drag on the right-hand page reserves the original flow footprint and cannot move the photo to the left page", async (t) => {
  const ui = await setup(t, "image", false); measured(ui, 1);
  const view = [...ui.richEditor.mediaViews][0];
  pointer(ui, view.face.photo, "pointerdown", 500, 100);
  pointer(ui, ui.window.document, "pointermove", -1000, -1000); await tick(ui);
  pointer(ui, ui.window.document, "pointerup", -1000, -1000);
  const placement = clone(find(ui).node.attrs.placement);
  assert.equal(placement.reserveFlow, true); assert.equal(view.spacer.hidden, false);
  assert.equal(view.dom.dataset.reserveFlow, "true"); assert.equal(ui.richEditor.placementMetrics(view).anchorColumn, 1);
  const aperture = ui.window.MentorJournalData.Placement.PHOTO_WINDOW;
  const photoLeft = parseFloat(view.portal.style.left) + aperture.x * placement.rect.width * 290;
  assert.ok(photoLeft >= 360 - 1e-7, "photo must not cross the gutter into the previous page");
  const photoTop = parseFloat(view.portal.style.top) + aperture.y * placement.rect.height * 300;
  assert.ok(photoTop >= -1e-7);
  await ui.api.flushSave(); const pair = await ui.stored(), records = await ui.database.table("media").toArray();
  const next = await uiFixture(t, { async seed(c) {
    await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document));
  } });
  next.action("open"); measured(next, 1);
  assert.equal([...next.richEditor.mediaViews][0].spacer.hidden, false);
  assert.deepEqual(clone(find(next).node.attrs.placement), placement);
});

test("older overflow photos are fitted for display without rewriting their saved coordinates on load", async (t) => {
  const ui = await setup(t, "image"), pair = await ui.stored(), records = await ui.database.table("media").toArray();
  const document = clone(pair.document), photo = document.flow.find((node) => node.type === "journal_image");
  photo.attrs.placement = { mode: "free", rect: { x: .8, y: .8, width: .5, height: .5 }, rotation: 35, allowOverflow: true, aspectRatioLocked: true };
  const previous = clone(photo.attrs.placement);
  const next = await uiFixture(t, { async seed(c) {
    await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(document);
  } });
  next.action("open"); measured(next);
  const view = [...next.richEditor.mediaViews][0], api = next.window.MentorJournalData.Placement;
  const metrics = next.richEditor.placementMetrics(view);
  const expected = api.fitPhoto(previous.rect, previous.rotation, metrics.pageWidth, metrics.pageHeight);
  // CSSOM serialization rounds pixel values; allow one thousandth of a CSS px.
  assert.ok(Math.abs(parseFloat(view.portal.style.left) - (metrics.anchorColumn * metrics.stride - metrics.viewportShift + expected.x * metrics.pageWidth)) < .001);
  assert.ok(Math.abs(parseFloat(view.portal.style.top) - expected.y * metrics.pageHeight) < .001);
  assert.deepEqual(clone(find(next).node.attrs.placement), previous);
  assert.deepEqual(clone((await next.stored()).document.flow.find((node) => node.type === "journal_image").attrs.placement), previous);
  assert.equal(next.api.getSnapshot().persistence.dirty, false);
  assert.equal(next.window.getComputedStyle(view.spacer).display, "none");
});
for (const reason of ["escape", "pointercancel", "lostpointercapture", "resize", "mode", "module", "document"]) {
  test(`active placement cancels on ${reason} without a preview commit`, async (t) => {
    const ui = await setup(t), initial = clone(find(ui).node.attrs.placement);
    pointer(ui, ui.handle(), "pointerdown"); pointer(ui, ui.window.document, "pointermove", 125, 120); await tick(ui);
    if (reason === "escape") ui.handle().dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    if (reason === "pointercancel") pointer(ui, ui.window.document, "pointercancel", 125, 120);
    if (reason === "lostpointercapture") pointer(ui, ui.handle(), "lostpointercapture", 125, 120);
    if (reason === "resize") ui.richEditor.measure(false);
    if (reason === "mode") ui.action("done-editing");
    if (reason === "module") await ui.api.deactivate();
    if (reason === "document") ui.editor.dispatch(ui.editor.state.tr.insertText("!", ui.editor.state.doc.content.size - 1));
    pointer(ui, ui.window.document, "pointerup", 125, 120);
    assert.deepEqual(clone(find(ui).node.attrs.placement), initial); assert.equal(ui.richEditor.placementController.active, null);
    if (reason === "escape") assert.equal(ui.api.getSnapshot().mode, "editor");
    if (reason !== "document") assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  });
}
test("second pointer cannot take over; corner resize and focused handle arrows use guarded commands", async (t) => {
  const ui = await setup(t), before = clone(find(ui).node.attrs.placement);
  pointer(ui, ui.handle("se"), "pointerdown"); pointer(ui, ui.handle("nw"), "pointerdown", 0, 0, 2);
  pointer(ui, ui.window.document, "pointermove", 1000, 1000, 2); pointer(ui, ui.window.document, "pointerup", 1000, 1000, 2);
  assert.ok(ui.richEditor.placementController.active); assert.deepEqual(clone(find(ui).node.attrs.placement), before);
  pointer(ui, ui.window.document, "pointerup", 115, 115);
  const after = clone(find(ui).node.attrs.placement); assert.notDeepEqual(after.rect, before.rect);
  assert.ok(Math.abs(after.rect.width / after.rect.height - before.rect.width / before.rect.height) < 1e-9);
  ui.handle().dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  assert.ok(find(ui).node.attrs.placement.rect.x > after.rect.x);
  action(ui, "placement-ratio").click(); assert.equal(find(ui).node.attrs.placement.aspectRatioLocked, false);
  action(ui, "placement-flow").click(); assert.equal(find(ui).node.attrs.placement, null);
  assert.ok(ui.editor.dom.contains(ui.q(".journal-flow-symbol")));
});
test("stale owner token and zero-size reflow cancel pending geometry without a commit", async (t) => {
  const ui = await setup(t), initial = clone(find(ui).node.attrs.placement), owner = ui.richEditor.getMediaContext;
  pointer(ui, ui.handle(), "pointerdown"); pointer(ui, ui.window.document, "pointermove", 130, 120);
  ui.richEditor.getMediaContext = () => ({ ...owner(), token: "new-owner-session" });
  pointer(ui, ui.window.document, "pointerup", 130, 120);
  assert.deepEqual(clone(find(ui).node.attrs.placement), initial);
  ui.richEditor.getMediaContext = owner;
  pointer(ui, ui.handle(), "pointerdown"); pointer(ui, ui.window.document, "pointermove", 130, 120);
  Object.defineProperty(ui.q(".journal-rich-viewport"), "clientWidth", { configurable: true, value: 0 });
  ui.richEditor.resize();
  pointer(ui, ui.window.document, "pointerup", 130, 120);
  assert.deepEqual(clone(find(ui).node.attrs.placement), initial); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});
for (const kind of ["image", "audio", "video"]) test(`${kind} free placement keeps media face/src/URL stable; Reading and off-page playback remain isolated`, async (t) => {
  const ui = await setup(t, kind), face = ui.q(kind === "image" ? ".journal-flow-image" : ".journal-flow-av"), media = face.querySelector(kind === "image" ? "img" : kind);
  const src = media.src, created = ui.urls.created.length, revoked = ui.urls.revoked.length;
  if (kind !== "image") { await media.play(); media.currentTime = .5; }
  pointer(ui, ui.handle(), "pointerdown"); pointer(ui, ui.window.document, "pointerup", 110, 105);
  assert.equal(ui.q(kind === "image" ? ".journal-flow-image" : ".journal-flow-av"), face); assert.equal(media.src, src);
  assert.equal(ui.urls.created.length, created); assert.equal(ui.urls.revoked.length, revoked);
  if (kind !== "image") assert.equal(media.currentTime, .5);
  await ui.api.flushSave(); const stored = await ui.stored(), placement = clone(find(ui).node.attrs.placement);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.q('[data-panel="journal-placement-controls"]').hidden, true);
  if (kind !== "image") await media.play();
  ui.richEditor.show(1, false);
  assert.equal(face.parentElement.hidden, true); if (kind !== "image") assert.equal(media.paused, true);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  const records = await ui.database.table("media").toArray();
  const next = await uiFixture(t, { setupMedia: av.setupMedia, async seed(c) {
    await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(stored.journal)); await c.database.table("journalDocuments").put(clone(stored.document));
  } });
  next.action("open"); measured(next);
  assert.deepEqual(clone(find(next).node.attrs.placement), placement); assert.equal(next.api.getSnapshot().persistence.dirty, false);
  assert.ok(next.q('[data-panel="journal-placement-layer"]').contains(next.q(kind === "image" ? ".journal-flow-image" : ".journal-flow-av")));
});
