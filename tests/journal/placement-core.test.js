"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const pm = require("../../js/journal/richtext/index.js"), placement = pm.Placement;
const { fixture, clone } = require("./journal-test-helpers.js");
const rect = { x: .2, y: .2, width: .3, height: .2 };
const free = () => ({ mode: "free", rect: { ...rect }, aspectRatioLocked: true });
const options = { pageWidth: 600, pageHeight: 800, minWidth: .05, minHeight: .05 };
const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≈ ${expected}`);

test("placement strictly validates normalized attributes and rejects nonfinite, screen/page metadata and unsafe rectangles", () => {
  assert.equal(Object.isFrozen(placement), true); assert.equal(placement.validate(null), null); assert.equal(placement.validate(undefined), undefined);
  assert.doesNotThrow(() => placement.validate(free()));
  for (const bad of [
    { ...free(), pageId: "physical-page" }, { ...free(), mode: "absolute" }, { ...free(), aspectRatioLocked: 1 },
    { ...free(), rect: { ...rect, x: NaN } }, { ...free(), rect: { ...rect, width: 0 } },
    { ...free(), rect: { ...rect, x: -.1 } }, { ...free(), rect: { ...rect, width: 1 } },
    { ...free(), rect: { ...rect, clientX: 50 } }
  ]) assert.throws(() => placement.validate(bad), { code: "JOURNAL_PLACEMENT_INVALID" });
  assert.throws(() => placement.move(rect, Infinity, 0));
  assert.throws(() => placement.resize(rect, "middle", 0, 0, options));
});
test("move clamps within the same normalized page and preserves dimensions without mutating its input", () => {
  const initial = { ...rect };
  assert.deepEqual(placement.move(initial, -2, -2), { ...rect, x: 0, y: 0 });
  assert.deepEqual(placement.move(initial, 2, 2), { ...rect, x: .7, y: .8 });
  const moved = placement.move(initial, .1, -.1); approx(moved.x, .3); approx(moved.y, .1);
  assert.deepEqual(initial, rect);
});

test("opt-in photo overflow crosses each page edge and stays reachable without changing bounded media", () => {
  const overflow = { ...free(), allowOverflow: true }, movement = { allowOverflow: true };
  const negative = placement.move(rect, -10, -10, movement);
  assert.ok(negative.x < 0 && negative.y < 0);
  assert.doesNotThrow(() => placement.validate({ ...overflow, rect: negative }));
  assert.throws(() => placement.validate({ ...free(), rect: negative }));
  const positive = placement.move(rect, 10, 10, movement);
  assert.ok(positive.x + positive.width > 1 && positive.y + positive.height > 1);
  for (const angle of [-90, 0, 45]) for (const corner of ["nw", "ne", "sw", "se"]) {
    const resized = placement.resizeRotated(negative, corner, .02, .03, { ...options, ...movement, rotation: angle, aspectRatioLocked: true });
    assert.doesNotThrow(() => placement.validate({ ...overflow, rect: resized, rotation: angle }));
  }
  assert.throws(() => placement.validate({ ...overflow, rect: { ...rect, x: -10 } }));
  assert.throws(() => placement.validate({ ...overflow, allowOverflow: "yes" }));
  assert.equal(placement.project({ anchorColumn: 0, pageWidth: 300, pageHeight: 400, stride: 330, rect: negative, ...movement }).left, negative.x * 300);
});

test("photo fitting keeps every rotated photo corner inside its page and solid frame within 20 px", () => {
  const corners = (rect, area, angle, pageWidth, pageHeight) => {
    const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
    return [[area.x, area.y], [area.x + area.width, area.y], [area.x, area.y + area.height], [area.x + area.width, area.y + area.height]].map(([x, y]) => {
      const dx = (x - .5) * rect.width * pageWidth, dy = (y - .5) * rect.height * pageHeight;
      return { x: (rect.x + rect.width / 2) * pageWidth + c * dx - s * dy,
        y: (rect.y + rect.height / 2) * pageHeight + s * dx + c * dy };
    });
  };
  for (const [pageWidth, pageHeight] of [[290, 300], [600, 400], [180, 700], [700, 180]]) {
    for (const rotation of [-180, -135, -90, -45, -5, 0, 5, 45, 90, 135, 180]) {
      for (const rect of [{ x: -.2, y: -.2, width: .9, height: .8 }, { x: .85, y: .85, width: .5, height: .6 }, { x: 0, y: 0, width: 1, height: 1 }, { x: -.15, y: -.1, width: 1.3, height: 1.2 }]) {
        const fit = placement.fitPhoto(rect, rotation, pageWidth, pageHeight);
        placement.validateRect(fit, { allowOverflow: true });
        assert.deepEqual(placement.fitPhoto(fit, rotation, pageWidth, pageHeight), fit, "fit must be idempotent");
        approx(fit.width / fit.height, rect.width / rect.height);
        for (const p of corners(fit, placement.PHOTO_WINDOW, rotation, pageWidth, pageHeight)) {
          assert.ok(p.x >= -1e-7 && p.x <= pageWidth + 1e-7 && p.y >= -1e-7 && p.y <= pageHeight + 1e-7, "photo must stay inside its owning page");
        }
        for (const p of corners(fit, placement.PHOTO_FRAME, rotation, pageWidth, pageHeight)) {
          assert.ok(p.x >= -20 - 1e-7 && p.x <= pageWidth + 20 + 1e-7 && p.y >= -20 - 1e-7 && p.y <= pageHeight + 20 + 1e-7, "frame may cross by at most 20 CSS px");
        }
      }
    }
  }
  assert.throws(() => placement.fitPhoto(rect, NaN, 290, 300));
  assert.throws(() => placement.validate({ ...free(), reserveFlow: "true" }));
});

test("photo resize can grow its transparent canvas beyond page width while ordinary media keep their size cap", () => {
  const initial = { x: 0, y: .1, width: 1, height: .5 };
  const grown = placement.resize(initial, "se", .15, .1, { pageWidth: 290, pageHeight: 300, aspectRatioLocked: true, allowOverflow: true });
  assert.ok(grown.width > 1); assert.ok(grown.height > initial.height);
  assert.doesNotThrow(() => placement.validate({ mode: "free", rect: grown, aspectRatioLocked: true, allowOverflow: true }));
  assert.throws(() => placement.validate({ mode: "free", rect: grown, aspectRatioLocked: true }));
  assert.equal(placement.resize(initial, "se", .15, .1, { pageWidth: 290, pageHeight: 300, aspectRatioLocked: true }).width, 1);
  assert.throws(() => placement.validate({ ...free(), allowOverflow: true, rect: { ...rect, width: 20 } }));
});

test("optional rotation validates old placements and fits the full rotated envelope at every page aspect ratio", () => {
  assert.doesNotThrow(() => placement.validate(free()));
  for (const angle of [-180, -90, -35, 0, 5, 45, 90, 180]) {
    assert.doesNotThrow(() => placement.validate({ ...free(), rotation: angle }));
    for (const [pageWidth, pageHeight] of [[290, 300], [600, 300], [250, 800]]) {
      const source = { x: .2, y: .1, width: .8, height: .9 }, fitted = placement.fitRotated(source, angle, pageWidth, pageHeight);
      assert.deepEqual(placement.fitRotated(fitted, angle, pageWidth, pageHeight), fitted, "fitting an already fitted frame must be idempotent");
      placement.validateRect(fitted); assert.deepEqual(source, { x: .2, y: .1, width: .8, height: .9 });
      const radians = angle * Math.PI / 180, cosine = Math.abs(Math.cos(radians)), sine = Math.abs(Math.sin(radians));
      const halfWidth = (cosine * fitted.width * pageWidth + sine * fitted.height * pageHeight) / 2;
      const halfHeight = (sine * fitted.width * pageWidth + cosine * fitted.height * pageHeight) / 2;
      const centerX = (fitted.x + fitted.width / 2) * pageWidth, centerY = (fitted.y + fitted.height / 2) * pageHeight;
      assert.ok(centerX - halfWidth >= -1e-8 && centerX + halfWidth <= pageWidth + 1e-8);
      assert.ok(centerY - halfHeight >= -1e-8 && centerY + halfHeight <= pageHeight + 1e-8);
      approx(fitted.width / fitted.height, source.width / source.height);
    }
  }
  for (const rotation of [NaN, Infinity, -181, 181, "5", null]) assert.throws(() => placement.validate({ ...free(), rotation }), { code: "JOURNAL_PLACEMENT_INVALID" });
});

test("rotated corner resize uses local pointer axes and preserves the opposite world corner away from page bounds", () => {
  const source = { x: .3, y: .3, width: .25, height: .2 }, angle = 30 * Math.PI / 180;
  for (const corner of ["nw", "ne", "sw", "se"]) {
    const sx = corner.includes("w") ? 1 : -1, sy = corner.includes("n") ? 1 : -1;
    const worldCorner = (r) => ({ x: (r.x + r.width / 2) * 600 + Math.cos(angle) * sx * r.width * 600 / 2 - Math.sin(angle) * sy * r.height * 800 / 2,
      y: (r.y + r.height / 2) * 800 + Math.sin(angle) * sx * r.width * 600 / 2 + Math.cos(angle) * sy * r.height * 800 / 2 });
    const resized = placement.resizeRotated(source, corner, sx * -.03, sy * -.02, { ...options, rotation: 30, aspectRatioLocked: true });
    const before = worldCorner(source), after = worldCorner(resized);
    assert.ok(Math.abs(after.x - before.x) < 1e-7 && Math.abs(after.y - before.y) < 1e-7);
    approx(resized.width / resized.height, source.width / source.height);
  }
});
for (const corner of ["nw", "ne", "sw", "se"]) {
  test(`resize ${corner} keeps its opposite corner fixed, respects minima, bounds and screen aspect ratio`, () => {
    const west = corner.includes("w"), north = corner.includes("n");
    const anchorX = west ? rect.x + rect.width : rect.x, anchorY = north ? rect.y + rect.height : rect.y;
    const changed = placement.resize(rect, corner, west ? -.1 : .1, north ? -.1 : .1, options);
    approx(west ? changed.x + changed.width : changed.x, anchorX);
    approx(north ? changed.y + changed.height : changed.y, anchorY);
    approx(changed.width, .4); approx(changed.height, .3);
    const minimum = placement.resize(rect, corner, west ? 10 : -10, north ? 10 : -10, options);
    approx(minimum.width, .05); approx(minimum.height, .05);
    const locked = placement.resize(rect, corner, west ? -10 : 10, north ? -10 : 10, { ...options, aspectRatioLocked: true });
    placement.validateRect(locked);
    approx(locked.width * options.pageWidth / (locked.height * options.pageHeight), rect.width * options.pageWidth / (rect.height * options.pageHeight));
    approx(west ? locked.x + locked.width : locked.x, anchorX);
    approx(north ? locked.y + locked.height : locked.y, anchorY);
  });
}
test("projection uses logical anchor columns and viewport translation without persisting geometry", () => {
  const first = placement.project({ anchorColumn: 3, pageWidth: 600, pageHeight: 800, stride: 640, viewportShift: 1280, firstColumn: 2, visibleColumns: 2, rect });
  assert.deepEqual(first, { left: 760, top: 160, width: 180, height: 160, visible: true });
  const next = placement.project({ anchorColumn: 3, pageWidth: 300, pageHeight: 400, stride: 320, viewportShift: 640, firstColumn: 0, rect });
  approx(next.left, first.left / 2); approx(next.top, first.top / 2); assert.equal(next.visible, false);
  assert.throws(() => placement.project({ anchorColumn: 0, pageWidth: 600, pageHeight: 800, stride: 500, rect }));
  assert.throws(() => placement.resize(rect, "se", .1, .1, { ...options, minWidth: .9 }));
});
test("locked resize fits exact bounds despite floating point multiplication at the page edge", () => {
  for (let index = 1; index < 1000; index++) {
    const width = (index % 179 + 1) / 200, height = (index % 173 + 1) / 200;
    const input = { x: (1 - width) * (index % 37 / 40), y: (1 - height) * (index % 41 / 44), width, height };
    for (const corner of ["nw", "ne", "sw", "se"]) {
      const result = placement.resize(input, corner, 2, -2, { pageWidth: 290, pageHeight: 300, aspectRatioLocked: true, minWidth: .001, minHeight: .001 });
      placement.validateRect(result); approx(result.width / result.height, input.width / input.height);
    }
  }
});

async function setup(t, kind) {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Placement" });
  const document = pm.toRichDocument(c.model.withPrototypeText(pair.document, { leftRaw: "keep ", rightRaw: "exact" }), { model: c.model });
  let state = pm.createState(document, { model: c.model });
  const run = (command) => command(state, (tr) => { state = pm.applyTransaction(state, tr).state; });
  const image = { mediaId: "image-media", caption: "image caption", intrinsicWidth: 640, intrinsicHeight: 480 };
  const media = { mediaId: `${kind}-media`, caption: `${kind} caption`, duration: 2, durationEstimated: false, ...(kind === "video" ? { intrinsicWidth: 640, intrinsicHeight: 480 } : {}) };
  run(pm.elements.insert(kind, kind === "symbols" ? { symbolKey: "leaf" } : kind === "image" ? { images: [image] } : { media }));
  let at; state.doc.descendants((node, pos) => { if (node.type.name === (kind === "symbols" ? "journal_symbol" : `journal_${kind}`)) at = pos; });
  state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, at)));
  return { ...c, document, run, get state() { return state; }, saved: () => pm.withRichContent(document, state.doc, { model: c.model }) };
}
test("locked photo cannot rotate or resize through an unlock transaction; an exact unlock retains its rotation", async (t) => {
  const c = await setup(t, "image"), reference = pm.elements.selectedReference(c.state, c.document.journalId);
  const current = { ...free(), rotation: 25, reserveFlow: true, locked: true };
  assert.equal(c.run(pm.elements.setPlacement({ journalId: c.document.journalId, reference, placement: current })), true);
  for (const altered of [{ ...current, rotation: 30 }, { ...current, locked: false, rotation: 30 }, { ...current, locked: false, reserveFlow: false }, { ...current, locked: false, rect: { ...rect, width: .4 } }]) {
    assert.equal(c.run(pm.elements.setPlacement({ journalId: c.document.journalId, reference, placement: altered })), false);
  }
  assert.equal(c.run(pm.elements.setPlacement({ journalId: c.document.journalId, reference, placement: { ...current, locked: false } })), true);
  assert.equal(c.state.selection.node.attrs.placement.rotation, 25);
  c.run(pm.commands.undo); assert.equal(c.state.selection.node.attrs.placement.locked, true);
});
for (const kind of ["image", "symbols", "audio", "video"]) {
  test(`${kind} placement/reset is one guarded PM history step preserving content, media identity and legacy capture`, async (t) => {
    const c = await setup(t, kind), ref = pm.elements.selectedReference(c.state, c.document.journalId), initial = c.state.doc.toJSON();
    const attrs = clone(c.state.selection.node.attrs), source = free();
    assert.equal(c.run(pm.elements.setPlacement({ journalId: "foreign", reference: ref, placement: source })), false);
    assert.equal(c.run(pm.elements.setPlacement({ journalId: c.document.journalId, reference: { ...ref, nodeId: "stale" }, placement: source })), false);
    const command = pm.elements.setPlacement({ journalId: c.document.journalId, reference: ref, placement: source }); source.rect.x = .9;
    assert.equal(c.run(command), true);
    assert.deepEqual(c.state.selection.node.attrs.placement, free());
    const placed = c.state.doc.toJSON(), saved = c.saved();
    assert.deepEqual({ ...c.state.selection.node.attrs, placement: null }, { ...attrs, placement: null });
    assert.deepEqual(saved.legacyCapture, c.document.legacyCapture);
    assert.equal(c.state.doc.textContent, "keep exact");
    c.model.validateDocument(saved);
    c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), initial);
    c.run(pm.commands.redo); assert.deepEqual(c.state.doc.toJSON(), placed);
    c.run(pm.elements.resetPlacement({ journalId: c.document.journalId, reference: ref }));
    assert.equal(c.state.selection.node.attrs.placement, null);
    c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), placed);
    const bad = clone(saved); const node = bad.flow.find((item) => item.type === c.state.selection.node.type.name); node.attrs.placement.rect.width = 5;
    assert.throws(() => c.model.validateDocument(bad));
  });
}
