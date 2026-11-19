(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MentorJournalBookLayout = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  function measure(width, gap, visibleColumns, scrollWidth) {
    const stride = (width + gap) / visibleColumns;
    if (!(width > 0) || !(stride > 0) || ![1, 2].includes(visibleColumns)) return null;
    const columns = Math.max(visibleColumns, Math.ceil((scrollWidth + gap - 1) / stride));
    return { width, gap, stride, visibleColumns, columns, count: Math.ceil(columns / visibleColumns) };
  }
  const columnAt = (x, left, shift, stride) => Math.max(0, Math.floor((x - left + shift + 0.5) / stride));
  function windowAt(index, geometry) {
    const current = Math.max(0, Math.min(geometry.count - 1, index));
    const first = current * geometry.visibleColumns;
    return { index: current, count: geometry.count, startPage: first + 1,
      endPage: Math.min(geometry.columns, first + geometry.visibleColumns),
      columns: geometry.columns, shift: first * geometry.stride, visibleColumns: geometry.visibleColumns };
  }
  function spreads(columns) {
    return Array.from({ length: Math.ceil(columns / 2) }, (_, index) => ({ index, from: index * 2 + 1, to: index * 2 + 2, blankRight: index * 2 + 2 > columns }));
  }
  return Object.freeze({ measure, columnAt, windowAt, spreads });
});
