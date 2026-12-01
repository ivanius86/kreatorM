"use strict";
const { Selection, TextSelection } = require("prosemirror-state");
const { Slice } = require("prosemirror-model");

// Transient range including block media at either edge. Unlike AllSelection,
// mapping retains the original bounds instead of expanding to the whole doc.
class PageSelection extends Selection {
  constructor(doc, from, to, column) {
    if (![from, to, column].every(Number.isSafeInteger) || from < 0 || to < from || to > doc.content.size || column < 0) throw new RangeError("Invalid page selection");
    super(doc.resolve(from), doc.resolve(to)); this.column = column;
  }
  eq(other) { return other instanceof PageSelection && this.from === other.from && this.to === other.to && this.column === other.column; }
  map(doc, mapping) { return this.getBookmark().map(mapping).resolve(doc); }
  replace(tr, content = Slice.empty) {
    super.replace(tr, content);
    if (content === Slice.empty) { const marks = this.$from.marksAcross(this.$to); if (marks) tr.ensureMarks(marks); }
  }
  getBookmark() { return new PageBookmark(this.from, this.to, this.column); }
  toJSON() { return { type: "journal_page", from: this.from, to: this.to, column: this.column }; }
  static fromJSON(doc, value) { return new PageSelection(doc, value.from, value.to, value.column); }
}
class PageBookmark {
  constructor(from, to, column) { Object.assign(this, { from, to, column }); }
  map(mapping) { return new PageBookmark(mapping.map(this.from, 1), mapping.map(this.to, -1), this.column); }
  resolve(doc) {
    const from = Math.max(0, Math.min(doc.content.size, this.from));
    const to = Math.max(from, Math.min(doc.content.size, this.to));
    return from === to ? TextSelection.near(doc.resolve(from)) : new PageSelection(doc, from, to, this.column);
  }
}
Selection.jsonID("journal_page", PageSelection);
module.exports = { PageSelection };
