"use strict";
const { toggleMark, wrapIn, lift, chainCommands, baseKeymap } = require("prosemirror-commands");
const { wrapInList, liftListItem, splitListItem } = require("prosemirror-schema-list");
const { undo, redo, closeHistory } = require("prosemirror-history");
const { canSplit } = require("prosemirror-transform");
const { TextSelection } = require("prosemirror-state");
const { schema, fonts, alignments } = require("./schema.js");
const failure = () => Object.assign(new Error("Unsupported rich-text formatting value."), { code: "JOURNAL_RICH_FORMAT_INVALID" });

function textBlock(type, attributes = {}) {
  return (state, dispatch) => {
    const transaction = state.tr;
    let found = false;
    state.doc.nodesBetween(state.selection.from, state.selection.to, (node, position) => {
      if (!["paragraph", "heading"].includes(node.type.name)) return;
      const target = schema.nodes[type];
      const parent = state.doc.resolve(position);
      if (!parent.parent.canReplaceWith(parent.index(), parent.index() + 1, target)) return;
      found = true;
      const next = { id: node.attrs.id, align: node.attrs.align, navigationTitle: node.attrs.navigationTitle, ...attributes };
      if (target !== node.type || Object.keys(next).some((key) => next[key] !== node.attrs[key])) transaction.setNodeMarkup(position, target, next);
    });
    if (found && dispatch && transaction.docChanged) dispatch(transaction.scrollIntoView());
    return found;
  };
}
function ancestor(state, name) {
  for (let depth = state.selection.$from.depth; depth > 0; depth--) {
    if (state.selection.$from.node(depth).type.name === name) return { node: state.selection.$from.node(depth), position: state.selection.$from.before(depth) };
  }
  return null;
}
function list(type) {
  return (state, dispatch) => {
    const current = ancestor(state, "bullet_list") || ancestor(state, "ordered_list");
    if (current?.node.type.name === type) return liftListItem(schema.nodes.list_item)(state, dispatch);
    if (current) {
      if (dispatch) dispatch(state.tr.setNodeMarkup(current.position, schema.nodes[type], { id: current.node.attrs.id, ...(type === "ordered_list" ? { order: 1 } : {}) }).scrollIntoView());
      return true;
    }
    return wrapInList(schema.nodes[type])(state, dispatch);
  };
}
function textStyle(patch) {
  return (state, dispatch) => {
    if (!dispatch) return true;
    const type = schema.marks.textStyle, transaction = state.tr;
    if (state.selection.empty) {
      const current = (state.storedMarks || state.selection.$from.marks()).find((mark) => mark.type === type)?.attrs || {};
      dispatch(transaction.addStoredMark(type.create({ ...current, ...patch })));
    } else {
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, position) => {
        if (!node.isText) return;
        const attrs = node.marks.find((mark) => mark.type === type)?.attrs || {};
        transaction.addMark(Math.max(position, state.selection.from), Math.min(position + node.nodeSize, state.selection.to), type.create({ ...attrs, ...patch }));
      });
      if (transaction.docChanged) dispatch(transaction);
    }
    return true;
  };
}
function pageBreak(state, dispatch) {
  const transaction = state.tr.deleteSelection(), position = transaction.selection.$from;
  if (!position.parent.isTextblock || position.depth < 1) return false;
  let start = position.parentOffset === 0, end = position.parentOffset === position.parent.content.size;
  for (let depth = 1; depth < position.depth; depth++) {
    start = start && position.index(depth) === 0;
    end = end && position.indexAfter(depth) === position.node(depth).childCount;
  }
  let insertAt;
  if (start) insertAt = position.before(1);
  else if (end) insertAt = position.after(1);
  else {
    if (!canSplit(transaction.doc, position.pos, position.depth)) return false;
    transaction.split(position.pos, position.depth);
    insertAt = position.pos + position.depth;
  }
  transaction.insert(insertAt, schema.nodes.page_break.create());
  const after = insertAt + 1;
  const following = transaction.doc.nodeAt(after);
  if (!following || following.type === schema.nodes.page_break) transaction.insert(after, schema.nodes.paragraph.create());
  transaction.setSelection(TextSelection.near(transaction.doc.resolve(after), 1));
  transaction.ensureMarks(state.storedMarks || state.selection.$from.marks());
  if (dispatch) dispatch(closeHistory(transaction).scrollIntoView());
  return true;
}
const commands = {
  bold: toggleMark(schema.marks.strong),
  italic: toggleMark(schema.marks.em),
  underline: toggleMark(schema.marks.underline),
  paragraph: textBlock("paragraph"),
  heading(level) { if (!Number.isInteger(level) || level < 1 || level > 6) throw failure(); return textBlock("heading", { level }); },
  alignment(align) {
    if (!alignments.includes(align)) throw failure();
    return (state, dispatch) => {
      const transaction = state.tr; let found = false;
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node, position) => {
        if (!["paragraph", "heading"].includes(node.type.name)) return;
        found = true;
        if (node.attrs.align !== align) transaction.setNodeMarkup(position, undefined, { ...node.attrs, align });
      });
      if (found && dispatch && transaction.docChanged) dispatch(transaction);
      return found;
    };
  },
  bulletList: list("bullet_list"), orderedList: list("ordered_list"),
  quote: (state, dispatch) => ancestor(state, "blockquote") ? lift(state, dispatch) : wrapIn(schema.nodes.blockquote)(state, dispatch),
  fontFamily(value) { if (!fonts.includes(value)) throw failure(); return textStyle({ fontFamily: value }); },
  fontSize(value) { if (!Number.isInteger(value) || value < 12 || value > 36) throw failure(); return textStyle({ fontSize: value }); },
  color(value) { if (!/^#[a-f0-9]{6}$/i.test(value)) throw failure(); return textStyle({ color: value.toLowerCase() }); },
  navigationTitle(value) {
    if (value !== null && (typeof value !== "string" || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value))) throw failure();
    const title = value === null ? null : value.trim() || null;
    if (title !== null && title.length > 120) throw failure();
    return (state, dispatch) => {
      const { $from } = state.selection;
      if (!["paragraph", "heading"].includes($from.parent.type.name)) return false;
      if (dispatch && $from.parent.attrs.navigationTitle !== title) dispatch(closeHistory(state.tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, navigationTitle: title })));
      return true;
    };
  },
  pageBreak,
  enter: chainCommands(splitListItem(schema.nodes.list_item), baseKeymap.Enter),
  lineBreak(state, dispatch) { if (dispatch) dispatch(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView()); return true; },
  undo, redo
};
const keys = { ...baseKeymap, "Mod-b": commands.bold, "Mod-i": commands.italic, "Mod-u": commands.underline, "Mod-z": undo, "Mod-y": redo, "Shift-Mod-z": redo, Enter: commands.enter, "Shift-Enter": commands.lineBreak, "Mod-Enter": commands.pageBreak };
module.exports = { commands: Object.freeze(commands), keys };
