"use strict";
// White-box geometry and controller state only; no DOM, browser or UI actions.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const PhotoWindow = require("../../js/journal/services/journal-photo-window");

test("the floating photo form preserves the supplied artwork's aspect ratio and fits the viewport", () => {
  for (const [width, height] of [[1920,1080], [1280,720], [730,820], [390,844], [844,390], [320,480]]) {
    for (const prior of [null, { left: -500, top: -500 }, { left: 5000, top: 5000 }]) {
      const box = PhotoWindow.fit(width, height, prior);
      assert.ok(Math.abs(box.width / box.height - 1447 / 1087) < 1e-10);
      assert.ok(box.width <= 740 && box.width > 0);
      assert.ok(box.left >= 10 && box.top >= 10);
      assert.ok(box.left + box.width <= width - 10 + 1e-8);
      assert.ok(box.top + box.height <= height - 10 + 1e-8);
    }
  }
});

test("reopening retains the chosen window position and resize clamps it without resetting to center", () => {
  const first = PhotoWindow.fit(1920,1080, { left: 100, top: 200 });
  assert.deepEqual(PhotoWindow.fit(1920,1080,first), first);
  const narrow = PhotoWindow.fit(390,844,first);
  assert.equal(narrow.left, 10); assert.equal(narrow.top, 200);
  const restored = PhotoWindow.fit(1920,1080,narrow);
  assert.equal(restored.left, narrow.left); assert.equal(restored.top, narrow.top);
});

function controller() {
  const win = { innerWidth: 1280, innerHeight: 720 };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, "../../js/journal/services/journal-photo-window.js"), "utf8"), { window: win });
  const value = Object.create(win.MentorJournalPhotoWindow.prototype);
  const styles = {}, properties = {};
  value.element = { hidden: false, dataset: { dragging: "true" }, style: { setProperty(key, content) { properties[key] = content; } } };
  Object.assign(value.element.style, styles);
  value.position = { left: 100, top: 100 };
  return { value, win, properties };
}

test("cancelling a drag restores its original position and releases capture without touching photo content", () => {
  const { value } = controller(); let released = 0;
  const original = { left: 80, top: 70 };
  value.drag = { pointerId: 7, position: original, handle: { hasPointerCapture: () => true, releasePointerCapture(id) { assert.equal(id, 7); released++; } } };
  value.stopDrag(true);
  assert.equal(value.position.left, original.left); assert.equal(value.position.top, original.top);
  assert.equal(value.drag, null); assert.equal(value.element.dataset.dragging, undefined); assert.equal(released, 1);
});

test("hiding the photo window ends capture and reopening preserves its position", () => {
  const { value, properties } = controller();
  value.layout(); const before = { ...value.position };
  value.setVisible(false); assert.equal(value.element.hidden, true);
  value.setVisible(true); assert.equal(value.element.hidden, false);
  assert.deepEqual({ ...value.position }, before);
  assert.ok(parseFloat(properties["--journal-photo-preview-height"]) > 0);
});
