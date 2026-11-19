"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const layout = require("../../js/journal/services/journal-book-layout");
test("two-column geometry counts empty, paired and odd final windows without invented pages", () => {
  const first = layout.measure(650, 70, 2, 650);
  assert.equal(first.stride, 360); assert.equal(first.columns, 2); assert.equal(first.count, 1);
  const odd = layout.measure(650, 70, 2, 1010);
  assert.equal(odd.columns, 3); assert.equal(odd.count, 2);
  assert.deepEqual(layout.windowAt(1, odd), { index: 1, count: 2, startPage: 3, endPage: 3, columns: 3, shift: 720, visibleColumns: 2 });
});
test("rounding tolerance avoids an empty extra spread and clamps invalid window requests", () => {
  const g = layout.measure(650.4, 70.1, 2, 651);
  assert.equal(g.columns, 2);
  assert.equal(layout.windowAt(100, g).index, 0);
  assert.equal(layout.windowAt(-1, g).index, 0);
  assert.equal(layout.measure(0, 70, 2, 0), null);
});
test("caret coordinates compensate translation once at exact column boundaries", () => {
  assert.equal(layout.columnAt(100, 100, 0, 360), 0);
  assert.equal(layout.columnAt(460, 100, 0, 360), 1);
  assert.equal(layout.columnAt(100, 100, 720, 360), 2);
  assert.equal(layout.columnAt(460, 100, 720, 360), 3);
});
test("compact single-column viewport traverses each existing page", () => {
  const g = layout.measure(300, 16, 1, 932);
  assert.equal(g.columns, 3); assert.equal(g.count, 3);
  assert.equal(layout.windowAt(1, g).startPage, 2);
  assert.equal(layout.windowAt(2, g).shift, 632);
});
