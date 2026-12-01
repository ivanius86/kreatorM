"use strict";
const { NodeSelection, TextSelection } = require("prosemirror-state");
const { canSplit } = require("prosemirror-transform");
const { closeHistory } = require("prosemirror-history");
const { schema, isId } = require("./schema.js");
const { commands } = require("./commands.js");
const MediaPolicy = require("../data/journal-media-policy.js");
const AVPolicy = require("../data/journal-av-policy.js");
const Placement = require("../data/journal-placement.js");
const AttachmentPolicy = require("../data/journal-attachment-policy.js");
const mediaTypes = new Set(["journal_image", "journal_audio", "journal_video", "journal_attachment"]);
const managed = new Set(["separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"]);
const registry = Object.freeze(Object.fromEntries([
  ["heading", true, "flow", "heading"], ["quote", true, "flow", "blockquote"], ["separator", true, "flow", "separator"],
  ["image", true, "flow", "journal_image"], ["symbols", true, "flow", "journal_symbol"],
  ["audio", true, "flow", "journal_audio"], ["video", true, "flow", "journal_video"],
  ["attachment", true, "flow", "journal_attachment"], ["drawing", false, "positioned", "drawing"]
].map(([type, active, representation, nodeType]) => [type, Object.freeze({ type, active, representation, nodeType })])));
const failure = () => Object.assign(new Error("Journal content reference is invalid or belongs to another journal."), { code: "JOURNAL_ELEMENT_REFERENCE_INVALID" });
const plain = (value) => JSON.parse(JSON.stringify(value));
function flowNode(document, nodeId) {
  let found = null, matches = 0;
  const visit = (nodes) => (nodes || []).forEach((node) => {
    if ((document.schemaVersion === 2 ? node.attrs?.id : node.id) === nodeId) { found = node; matches++; }
    visit(node.content);
  });
  visit(document.flow);
  if (matches > 1) throw failure();
  return found;
}
function reference(document, nodeId) {
  if (![1, 2].includes(document?.schemaVersion) || !Array.isArray(document.flow) || !Array.isArray(document.positionedObjects) || !isId(document?.journalId) || !isId(nodeId)) throw failure();
  const node = flowNode(document, nodeId);
  const objects = document.positionedObjects.filter((item) => item.id === nodeId);
  if (objects.length > 1) throw failure();
  const object = objects[0];
  if (node && object) throw failure();
  if (node) return Object.freeze({ journalId: document.journalId, nodeId, type: node.type, representation: "flow", ...(mediaTypes.has(node.type) ? { mediaId: node.attrs.mediaId } : {}) });
  if (object?.journalId === document.journalId && isId(object.mediaId)) return Object.freeze({ journalId: document.journalId, nodeId, type: object.type, representation: "positioned", mediaId: object.mediaId });
  throw failure();
}
function resolve(document, ref) {
  if (!ref || ref.journalId !== document?.journalId) throw failure();
  const current = reference(document, ref.nodeId);
  if (["type", "representation", "mediaId"].some((key) => current[key] !== ref[key])) throw failure();
  return plain(current.representation === "flow" ? flowNode(document, ref.nodeId) : document.positionedObjects.find((object) => object.id === ref.nodeId));
}
function selectedReference(state, journalId) {
  const selection = state.selection;
  if (!isId(journalId) || !(selection instanceof NodeSelection) || !managed.has(selection.node.type.name) || !isId(selection.node.attrs.id)) return null;
  return Object.freeze({ journalId, nodeId: selection.node.attrs.id, type: selection.node.type.name, representation: "flow", ...(mediaTypes.has(selection.node.type.name) ? { mediaId: selection.node.attrs.mediaId } : {}) });
}
function selected(state, options) {
  const ref = selectedReference(state, options?.journalId);
  if (!ref) return null;
  if (options.reference && ["journalId", "nodeId", "type", "representation", "mediaId"].some((key) => options.reference[key] !== ref[key])) return null;
  let matches = 0;
  state.doc.descendants((node) => { if (node.attrs.id === ref.nodeId) matches++; });
  return matches === 1 ? ref : null;
}
function legalCaret(transaction, position) {
  const following = transaction.doc.nodeAt(position);
  if (!following || following.isAtom) transaction.insert(position, schema.nodes.paragraph.create());
  transaction.setSelection(TextSelection.near(transaction.doc.resolve(position), 1));
}
function insertNodes(nodes) { return (state, dispatch) => {
  const transaction = state.tr;
  const position = state.selection.$to;
  let insertAt;
  if (position.depth === 0) insertAt = position.pos;
  else {
    if (!position.parent.isTextblock) return false;
    let start = position.parentOffset === 0, end = position.parentOffset === position.parent.content.size;
    for (let depth = 1; depth < position.depth; depth++) {
      start = start && position.index(depth) === 0;
      end = end && position.indexAfter(depth) === position.node(depth).childCount;
    }
    if (start) insertAt = position.before(1);
    else if (end) insertAt = position.after(1);
    else {
      if (!canSplit(transaction.doc, position.pos, position.depth)) return false;
      transaction.split(position.pos, position.depth);
      insertAt = position.pos + position.depth;
    }
  }
  transaction.insert(insertAt, nodes);
  legalCaret(transaction, insertAt + nodes.reduce((total, node) => total + node.nodeSize, 0));
  transaction.ensureMarks(state.storedMarks || state.selection.$to.marks());
  if (dispatch) dispatch(closeHistory(transaction).scrollIntoView());
  return true;
}; }
function insert(type, options = {}) {
  if (type === "heading") return commands.heading(options.level ?? 2);
  if (type === "quote") return commands.quote;
  if (type === "separator") return insertNodes([schema.nodes.separator.create()]);
  if (type === "symbols") {
    if (!Object.hasOwn(MediaPolicy.SYMBOLS, options.symbolKey)) return () => false;
    return insertNodes([schema.nodes.journal_symbol.create({ symbolKey: options.symbolKey })]);
  }
  if (type === "image") {
    if (!Array.isArray(options.images) || !options.images.length || options.images.length > MediaPolicy.LIMITS.maxBatchFiles) return () => false;
    let images;
    try { images = options.images.map((image) => {
      const attrs = { ...image, id: null, caption: image.caption ?? "" };
      MediaPolicy.validateImageAttributes(attrs, { requireId: false });
      return schema.nodes.journal_image.create(attrs);
    }); } catch (_) { return () => false; }
    return insertNodes(images);
  }
  if (type === "audio" || type === "video") {
    try {
      const attrs = { ...options.media, id: null, caption: options.media?.caption ?? "", durationEstimated: options.media?.durationEstimated ?? false };
      AVPolicy.validateAttributes(type, attrs, { requireId: false });
      return insertNodes([schema.nodes[`journal_${type}`].create(attrs)]);
    } catch (_) { return () => false; }
  }
  if (type === "attachment") {
    try {
      const attrs = { ...options.attachment, id: null };
      AttachmentPolicy.validateAttributes(attrs, { requireId: false });
      return insertNodes([schema.nodes.journal_attachment.create(attrs)]);
    } catch (_) { return () => false; }
  }
  return () => false;
}
function duplicate(options = {}) {
  return (state, dispatch) => {
    if (!selected(state, options)) return false;
    const transaction = state.tr, at = state.selection.to;
    transaction.insert(at, state.selection.node.type.create({ ...state.selection.node.attrs, id: null }));
    if (!transaction.doc.nodeAt(at + 1)) transaction.insert(at + 1, schema.nodes.paragraph.create());
    transaction.setSelection(NodeSelection.create(transaction.doc, at));
    if (dispatch) dispatch(closeHistory(transaction).scrollIntoView());
    return true;
  };
}
function remove(options = {}) {
  return (state, dispatch) => {
    if (!selected(state, options)) return false;
    const at = state.selection.from, transaction = state.tr.delete(at, state.selection.to);
    legalCaret(transaction, Math.min(at, transaction.doc.content.size));
    if (dispatch) dispatch(closeHistory(transaction).scrollIntoView());
    return true;
  };
}
function updateCaption(options = {}) {
  try { MediaPolicy.validateCaption(options.caption); } catch (_) { return () => false; }
  return (state, dispatch) => {
    const ref = selected(state, options);
    if (!ref || !mediaTypes.has(ref.type) || ref.type === "journal_attachment") return false;
    if (dispatch && state.selection.node.attrs.caption !== options.caption) dispatch(closeHistory(state.tr.setNodeMarkup(state.selection.from, undefined, { ...state.selection.node.attrs, caption: options.caption })));
    return true;
  };
}
function setPlacement(options = {}) {
  let placement;
  try { Placement.validate(options.placement); placement = options.placement == null ? null : plain(options.placement); }
  catch (_) { return () => false; }
  return (state, dispatch) => {
    const ref = selected(state, options);
    if (!ref || !["journal_image", "journal_symbol", "journal_audio", "journal_video"].includes(ref.type)) return false;
    if ((placement?.allowOverflow || placement?.reserveFlow) && ref.type !== "journal_image") return false;
    const current = state.selection.node.attrs.placement;
    if (current?.locked && (!placement || placement.locked !== false || placement.aspectRatioLocked !== current.aspectRatioLocked ||
        (placement.zIndex ?? 0) !== (current.zIndex ?? 0) || (placement.rotation ?? 0) !== (current.rotation ?? 0) ||
        Boolean(placement.allowOverflow) !== Boolean(current.allowOverflow) ||
        Boolean(placement.reserveFlow) !== Boolean(current.reserveFlow) ||
        ["x", "y", "width", "height"].some((key) => placement.rect[key] !== current.rect[key]))) return false;
    if (dispatch && JSON.stringify(state.selection.node.attrs.placement ?? null) !== JSON.stringify(placement)) {
      dispatch(closeHistory(state.tr.setNodeMarkup(state.selection.from, undefined, { ...state.selection.node.attrs, placement })));
    }
    return true;
  };
}
function resetPlacement(options = {}) { return setPlacement({ ...options, placement: null }); }
function replaceImage(options = {}) {
  let image;
  try {
    if (!options.image || Object.keys(options.image).some((key) => !["mediaId", "intrinsicWidth", "intrinsicHeight", "frameKey"].includes(key))) return () => false;
    image = plain(options.image);
    MediaPolicy.validateImageAttributes({ ...image, id: null, caption: "" }, { requireId: false });
  }
  catch (_) { return () => false; }
  return (state, dispatch) => {
    const ref = selected(state, options);
    if (ref?.type !== "journal_image") return false;
    if (dispatch && Object.keys(image).some((key) => state.selection.node.attrs[key] !== image[key]))
      dispatch(closeHistory(state.tr.setNodeMarkup(state.selection.from, undefined, { ...state.selection.node.attrs, ...image })));
    return true;
  };
}
module.exports = Object.freeze({ registry, insert, reference, resolve, selectedReference, duplicate, remove, updateCaption, setPlacement, resetPlacement, replaceImage });
