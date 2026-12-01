"use strict";
const { schema } = require("./schema.js");
const MediaPolicy = require("../data/journal-media-policy.js");
const { mapPositionedObjects } = require("./anchors.js");
const clone = (value) => JSON.parse(JSON.stringify(value));
const failure = (code) => Object.assign(new Error(code), { code });
function modelFor(options = {}) {
  const model = options.model || globalThis.MentorJournalData?.Model;
  if (!model?.validateRichFlow) throw failure("JOURNAL_RICH_MODEL_UNAVAILABLE");
  return model;
}
function freeze(value) {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
function inlineFromText(text, id, used) {
  const content = []; let from = 0, counter = 0;
  for (const match of text.matchAll(/\r\n|\n|\r/g)) {
    if (match.index > from) content.push({ type: "text", text: text.slice(from, match.index) });
    let breakId;
    do { breakId = `${id.slice(0, 120)}:break-${++counter}`; } while (used.has(breakId));
    used.add(breakId);
    content.push({ type: "hard_break", attrs: { id: breakId, lineEnding: match[0] } });
    from = match.index + match[0].length;
  }
  if (from < text.length) content.push({ type: "text", text: text.slice(from) });
  return content;
}
function toRichDocument(document, options = {}) {
  const model = modelFor(options);
  model.validateDocument(document);
  if (document.schemaVersion === 2) {
    const result = clone(document);
    if (result.legacyCapture) freeze(result.legacyCapture);
    return result;
  }
  const keys = ["id", "journalId", "schemaVersion", "revision", "flow", "positionedObjects", "createdAt", "updatedAt", "prototypeText"];
  if (Object.keys(document).some((key) => !keys.includes(key)) || document.flow.some((node) =>
    Object.keys(node).some((key) => !["id", "type", "text", "marks", "attributes"].includes(key)) ||
    node.type !== "paragraph" || (node.marks || []).length || Object.keys(node.attributes || {}).length)) {
    throw failure("JOURNAL_LEGACY_CONVERSION_UNSUPPORTED");
  }
  const raw = document.prototypeText
    ? { leftRaw: document.prototypeText.leftRaw, rightRaw: document.prototypeText.rightRaw }
    : { leftRaw: document.flow.map((node) => node.text).join("\n"), rightRaw: "" };
  if (document.prototypeText && (document.flow.length !== 2 || document.flow.some((node, index) => node.id !== document.prototypeText.nodeIds[index]))) throw failure("JOURNAL_LEGACY_CONVERSION_UNSUPPORTED");
  const sourceFlow = document.prototypeText
    ? [{ id: document.prototypeText.nodeIds[0], text: raw.leftRaw + raw.rightRaw }]
    : document.flow.length ? document.flow : [{ id: `${document.id}:text-a`, text: "" }];
  const used = new Set(sourceFlow.map((node) => node.id));
  const flow = sourceFlow.map((node) => ({
    type: "paragraph", attrs: { id: node.id, align: "left" }, content: inlineFromText(node.text, node.id, used)
  }));
  const result = {
    id: document.id, journalId: document.journalId, schemaVersion: 2,
    revision: document.revision, flow, positionedObjects: clone(document.positionedObjects).map((object) => {
      if (!document.prototypeText || object.anchor.nodeId !== document.prototypeText.nodeIds[1]) return object;
      return { ...object, anchor: { ...object.anchor, nodeId: document.prototypeText.nodeIds[0], offset: raw.leftRaw.length + object.anchor.offset } };
    }),
    createdAt: document.createdAt, updatedAt: document.updatedAt,
    legacyCapture: {
      version: 1, documentId: document.id, journalId: document.journalId,
      sourceRevision: document.revision, leftRaw: raw.leftRaw, rightRaw: raw.rightRaw,
      nodeIds: document.prototypeText ? [...document.prototypeText.nodeIds] : document.flow.map((node) => node.id), continuous: Boolean(document.prototypeText)
    }
  };
  model.validateDocument(result);
  freeze(result.legacyCapture);
  return result;
}
function toEditorDocument(document, options = {}) {
  const result = toRichDocument(document, options);
  const doc = schema.nodeFromJSON({ type: "doc", content: result.flow });
  doc.check();
  return doc;
}
function withRichContent(document, content, options = {}) {
  const model = modelFor(options);
  const source = toRichDocument(document, options);
  const json = typeof content?.toJSON === "function" ? content.toJSON() : content;
  if (!json || json.type !== "doc" || !Array.isArray(json.content) || Object.keys(json).some((key) => !["type", "content"].includes(key))) throw failure("JOURNAL_RICH_CONTENT_INVALID");
  model.validateRichFlow(json.content);
  const editorDoc = schema.nodeFromJSON(json);
  editorDoc.check();
  let positionedObjects = source.positionedObjects;
  if (options.mapping) positionedObjects = mapPositionedObjects(source, options.previousDoc || toEditorDocument(source, options), editorDoc, options.mapping);
  if (options.mappedPositionedObjects) positionedObjects = clone(options.mappedPositionedObjects);
  if (positionedObjects.length !== source.positionedObjects.length || positionedObjects.some((object, index) =>
    JSON.stringify({ ...object, anchor: source.positionedObjects[index].anchor }) !== JSON.stringify(source.positionedObjects[index]))) {
    throw failure("JOURNAL_POSITIONED_OBJECTS_CHANGED");
  }
  const next = { ...source, flow: clone(json.content), positionedObjects };
  const omitDefaultFrame = (nodes) => nodes.forEach((node) => {
    if (node.type === "journal_image" && node.attrs.frameKey == null) delete node.attrs.frameKey;
    if (node.content) omitDefaultFrame(node.content);
  });
  omitDefaultFrame(next.flow);
  model.validateDocument(next);
  model.assertLegacyCaptureUnchanged(source, next);
  return next;
}
function blockText(node) {
  if (node.type === "text") return node.text;
  if (node.type === "hard_break") return node.attrs.lineEnding;
  if (node.type === "page_break") return "\f";
  if (node.type === "separator") return "---";
  if (node.type === "journal_image") return node.attrs.caption ? `[image: ${node.attrs.caption}]` : "[image]";
  if (node.type === "journal_attachment") return `[attachment: ${node.attrs.filename}]`;
  if (node.type === "journal_audio" || node.type === "journal_video") {
    const kind = node.type.slice("journal_".length);
    return node.attrs.caption ? `[${kind}: ${node.attrs.caption}]` : `[${kind}]`;
  }
  if (node.type === "journal_symbol") return MediaPolicy.SYMBOLS[node.attrs.symbolKey];
  return (node.content || []).map(blockText).join(["paragraph", "heading"].includes(node.type) ? "" : "\n");
}
function plainText(document, options = {}) {
  const rich = toRichDocument(document, options), ids = rich.legacyCapture?.nodeIds || [];
  return rich.flow.map((node, index, flow) => {
    const continuous = rich.legacyCapture?.continuous && ids.length === 2 && index > 0 && flow[index - 1].attrs.id === ids[0] && node.attrs.id === ids[1];
    return (index && !continuous ? "\n" : "") + blockText(node);
  }).join("");
}
module.exports = { modelFor, toRichDocument, toEditorDocument, withRichContent, plainText, mapPositionedObjects };
