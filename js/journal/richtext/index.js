"use strict";
const { EditorState, TextSelection, NodeSelection } = require("prosemirror-state");
const { EditorView } = require("prosemirror-view");
const { DOMParser, DOMSerializer, Fragment, Slice } = require("prosemirror-model");
const { Mapping } = require("prosemirror-transform");
const { history, closeHistory } = require("prosemirror-history");
const { keymap } = require("prosemirror-keymap");
const { schema, fonts, alignments } = require("./schema.js");
const { commands, keys } = require("./commands.js");
const { stableIds } = require("./stable-ids.js");
const codec = require("./codec.js");

function createState(document, options = {}) {
  return EditorState.create({
    schema,
    doc: codec.toEditorDocument(document, options),
    plugins: [stableIds(options.idFactory), history(), keymap(keys), ...(options.plugins || [])]
  });
}
function applyTransaction(state, transaction) {
  const result = state.applyTransaction(transaction), mapping = new Mapping();
  result.transactions.forEach((item) => mapping.appendMapping(item.mapping));
  return { ...result, mapping };
}
function freshPastedSlice(slice) {
  const clean = (fragment) => {
    const children = [];
    fragment.forEach((node) => children.push(node.isText ? node : node.type.create({ ...node.attrs, id: null, ...("navigationTitle" in node.attrs ? { navigationTitle: null } : {}) }, clean(node.content), node.marks)));
    return Fragment.fromArray(children);
  };
  return new Slice(clean(slice.content), slice.openStart, slice.openEnd);
}
module.exports = { schema, fonts, alignments, Placement: require("../data/journal-placement.js"), AttachmentPolicy: require("../data/journal-attachment-policy.js"), MediaPolicy: require("../data/journal-media-policy.js"), AVPolicy: require("../data/journal-av-policy.js"), EditorView, EditorState, TextSelection, NodeSelection, DOMParser, DOMSerializer, Fragment, Slice, createState, applyTransaction, freshPastedSlice, closeHistory, commands, elements: require("./elements.js"), ...codec, ...require("./anchors.js"), ...require("./page-selection.js") };
