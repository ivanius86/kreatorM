"use strict";
const failure = () => Object.assign(new Error("Journal anchor needs a supported text-block mapping."), { code: "JOURNAL_ANCHOR_MAPPING_UNSUPPORTED" });
function textBlocks(doc) {
  const result = [];
  doc.descendants((node, position) => { if (node.isTextblock) result.push({ node, position }); });
  return result;
}
function inlineOffset(node, offset, toProseMirror, affinity) {
  let source = 0, target = 0, result = null;
  node.forEach((child) => {
    if (result !== null) return;
    const rawSize = child.isText ? child.text.length : child.type.name === "hard_break" ? child.attrs.lineEnding.length : null;
    if (rawSize === null) throw failure();
    const sourceSize = toProseMirror ? rawSize : child.nodeSize;
    const targetSize = toProseMirror ? child.nodeSize : rawSize;
    if (offset <= source + sourceSize) {
      const delta = offset - source;
      result = target + (child.isText ? delta : delta <= 0 ? 0 : delta >= sourceSize ? targetSize : affinity === "before" ? 0 : targetSize);
    }
    source += sourceSize; target += targetSize;
  });
  if (result !== null) return result;
  if (offset === source) return target;
  throw failure();
}
function mapPositionedObjects(document, previous, next, mapping) {
  if (!mapping?.mapResult) throw failure();
  const before = textBlocks(previous), after = textBlocks(next);
  return document.positionedObjects.map((object) => {
    const source = before.find(({ node }) => node.attrs.id === object.anchor.nodeId);
    if (!source || !after.length) throw failure();
    const oldPosition = source.position + 1 + inlineOffset(source.node, object.anchor.offset, true, object.anchor.affinity);
    const mapped = mapping.mapResult(oldPosition, object.anchor.affinity === "before" ? -1 : 1);
    const position = Math.max(0, Math.min(next.content.size, mapped.pos));
    let target = after.find((block) => position >= block.position + 1 && position <= block.position + 1 + block.node.content.size);
    if (!target) {
      const distance = (block) => Math.min(Math.abs(position - block.position - 1), Math.abs(position - block.position - 1 - block.node.content.size));
      target = [...after].sort((left, right) => distance(left) - distance(right) || (object.anchor.affinity === "before" ? right.position - left.position : left.position - right.position))[0];
    }
    const local = Math.max(0, Math.min(target.node.content.size, position - target.position - 1));
    return { ...object, anchor: { ...object.anchor, nodeId: target.node.attrs.id, offset: inlineOffset(target.node, local, false, object.anchor.affinity) } };
  });
}
// Reading bookmarks use raw UTF-16 offsets, just like positioned-object anchors.
// They are hints: deletion or an old node ID resolves to the document start.
function anchorBlocks(doc) {
  const result = [];
  doc.descendants((node, position) => {
    if (node.isTextblock || ["page_break", "separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"].includes(node.type.name)) result.push({ node, position });
  });
  return result;
}
function resolveContentAnchor(doc, anchor) {
  const block = anchorBlocks(doc).find(({ node }) => node.attrs.id === anchor?.nodeId);
  if (!block) return null;
  if (!block.node.isTextblock) return block.position + (anchor.affinity === "after" ? block.node.nodeSize : 0);
  try { return block.position + 1 + inlineOffset(block.node, anchor.offset, true, anchor.affinity); }
  catch (_) { return block.position + 1; }
}
function captureContentAnchor(doc, position, affinity = "after") {
  const blocks = anchorBlocks(doc);
  const block = blocks.find(({ node, position: start }) => !node.isTextblock && (affinity === "before" ? position === start : position === start + node.nodeSize))
    || blocks.find(({ node, position: start }) => node.isTextblock
    ? position >= start + 1 && position <= start + 1 + node.content.size
    : position === start || position === start + node.nodeSize)
    || blocks.find(({ position: start }) => start >= position) || blocks.at(-1);
  if (!block) return null;
  const local = Math.max(0, Math.min(block.node.content.size, position - block.position - 1));
  return { nodeId: block.node.attrs.id, offset: block.node.isTextblock ? inlineOffset(block.node, local, false, affinity) : 0,
    affinity: block.node.isTextblock ? affinity : position <= block.position ? "before" : "after" };
}
function mapContentAnchor(anchor, previous, next, mapping) {
  const position = resolveContentAnchor(previous, anchor);
  if (position === null) return captureContentAnchor(next, 1);
  const result = mapping.mapResult(position, anchor.affinity === "before" ? -1 : 1);
  if (result.deleted) return captureContentAnchor(next, 1);
  return captureContentAnchor(next, Math.max(0, Math.min(next.content.size, result.pos)), anchor.affinity);
}
module.exports = { mapPositionedObjects, resolveContentAnchor, captureContentAnchor, mapContentAnchor };
