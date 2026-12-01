"use strict";
const { Schema } = require("prosemirror-model");
const MediaPolicy = require("../data/journal-media-policy.js");
const fonts = Object.freeze(["Georgia", "Times New Roman", "Arial", "Verdana", "Inter"]);
const alignments = Object.freeze(["left", "center", "right", "justify"]);
const isId = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9._:-]{0,159}$/i.test(value);
const identity = { id: { default: null } };
const positionableIdentity = { ...identity, placement: { default: null } };
const textBlockAttrs = { ...identity, align: { default: "left" }, navigationTitle: { default: null } };
function blockAttrs(dom, extra = {}) {
  const id = dom.getAttribute("data-journal-node");
  return { id: isId(id) ? id : null, ...extra };
}
const alignedAttrs = (dom, extra) => ({ ...blockAttrs(dom), align: alignments.includes(dom.style.textAlign) ? dom.style.textAlign : "left", ...extra });
function domAttrs(node, aligned = false) {
  return { "data-journal-node": node.attrs.id, ...(aligned ? { style: `text-align: ${node.attrs.align}` } : {}) };
}
function parseColor(value) {
  if (/^#[a-f0-9]{6}$/i.test(value)) return value.toLowerCase();
  const match = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(value || "");
  if (!match || match.slice(1).some((part) => Number(part) > 255)) return null;
  return "#" + match.slice(1).map((part) => Number(part).toString(16).padStart(2, "0")).join("");
}
function parseTextStyle(dom) {
  const font = dom.style.fontFamily.replace(/["']/g, "").trim();
  const size = /^([0-9]+)px$/.exec(dom.style.fontSize);
  const result = {
    fontFamily: fonts.includes(font) ? font : null,
    fontSize: size && Number(size[1]) >= 12 && Number(size[1]) <= 36 ? Number(size[1]) : null,
    color: parseColor(dom.style.color)
  };
  return Object.values(result).some((value) => value !== null) ? result : false;
}
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { attrs: textBlockAttrs, content: "inline*", group: "block", parseDOM: [{ tag: "p", getAttrs: alignedAttrs }], toDOM: (node) => ["p", domAttrs(node, true), 0] },
    heading: { attrs: { ...textBlockAttrs, level: { default: 1 } }, content: "inline*", group: "block", defining: true, parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, getAttrs: (dom) => alignedAttrs(dom, { level }) })), toDOM: (node) => [`h${node.attrs.level}`, domAttrs(node, true), 0] },
    blockquote: { attrs: identity, content: "block+", group: "block", defining: true, parseDOM: [{ tag: "blockquote", getAttrs: blockAttrs }], toDOM: (node) => ["blockquote", domAttrs(node), 0] },
    bullet_list: { attrs: identity, content: "list_item+", group: "block", parseDOM: [{ tag: "ul", getAttrs: blockAttrs }], toDOM: (node) => ["ul", domAttrs(node), 0] },
    ordered_list: { attrs: { ...identity, order: { default: 1 } }, content: "list_item+", group: "block", parseDOM: [{ tag: "ol", getAttrs: (dom) => { const start = Number(dom.getAttribute("start") || 1); return blockAttrs(dom, { order: Number.isSafeInteger(start) && start >= 1 && start <= 1000000 ? start : 1 }); } }], toDOM: (node) => ["ol", { ...domAttrs(node), start: node.attrs.order }, 0] },
    list_item: { attrs: identity, content: "paragraph block*", defining: true, parseDOM: [{ tag: "li", getAttrs: blockAttrs }], toDOM: (node) => ["li", domAttrs(node), 0] },
    page_break: { attrs: identity, group: "block", atom: true, selectable: true, parseDOM: [{ tag: "div[data-journal-page-break]", getAttrs: blockAttrs }], toDOM: (node) => ["div", { ...domAttrs(node), class: "journal-page-break", "data-journal-page-break": "", contenteditable: "false", "aria-hidden": "true" }] },
    separator: { attrs: identity, group: "block", atom: true, selectable: true, draggable: false, parseDOM: [{ tag: "hr[data-journal-element=separator]", getAttrs: blockAttrs }], toDOM: (node) => ["hr", { ...domAttrs(node), "data-journal-element": "separator", contenteditable: "false" }] },
    journal_image: { attrs: { ...positionableIdentity, mediaId: {}, caption: { default: "" }, intrinsicWidth: {}, intrinsicHeight: {}, frameKey: { default: null } }, group: "block", atom: true, selectable: true, draggable: false, toDOM: (node) => ["figure", { ...domAttrs(node), "data-journal-element": "image", contenteditable: "false" }, ["figcaption", node.attrs.caption]] },
    journal_attachment: { attrs: { ...identity, mediaId: {}, filename: {}, byteSize: {}, mimeType: {} }, group: "block", atom: true, selectable: true, draggable: false, toDOM: (node) => ["div", { ...domAttrs(node), "data-journal-element": "attachment", contenteditable: "false" }, node.attrs.filename] },
    journal_audio: { attrs: { ...positionableIdentity, mediaId: {}, caption: { default: "" }, duration: {}, durationEstimated: { default: false } }, group: "block", atom: true, selectable: true, draggable: false, toDOM: (node) => ["figure", { ...domAttrs(node), "data-journal-element": "audio", contenteditable: "false" }, ["figcaption", node.attrs.caption]] },
    journal_video: { attrs: { ...positionableIdentity, mediaId: {}, caption: { default: "" }, duration: {}, durationEstimated: { default: false }, intrinsicWidth: {}, intrinsicHeight: {} }, group: "block", atom: true, selectable: true, draggable: false, toDOM: (node) => ["figure", { ...domAttrs(node), "data-journal-element": "video", contenteditable: "false" }, ["figcaption", node.attrs.caption]] },
    journal_symbol: { attrs: { ...positionableIdentity, symbolKey: {} }, group: "block", atom: true, selectable: true, draggable: false, parseDOM: [{ tag: "div[data-journal-symbol]", getAttrs: (dom) => Object.hasOwn(MediaPolicy.SYMBOLS, dom.getAttribute("data-journal-symbol")) ? blockAttrs(dom, { symbolKey: dom.getAttribute("data-journal-symbol") }) : false }], toDOM: (node) => ["div", { ...domAttrs(node), "data-journal-symbol": node.attrs.symbolKey, "data-journal-element": "symbol", contenteditable: "false" }, MediaPolicy.SYMBOLS[node.attrs.symbolKey] || ""] },
    text: { group: "inline" },
    hard_break: { attrs: { ...identity, lineEnding: { default: "\n" } }, inline: true, group: "inline", selectable: false, parseDOM: [{ tag: "br", getAttrs: (dom) => blockAttrs(dom, { lineEnding: ({ lf: "\n", crlf: "\r\n", cr: "\r" })[dom.getAttribute("data-journal-eol")] || "\n" }) }], toDOM: (node) => ["br", { ...domAttrs(node), "data-journal-eol": node.attrs.lineEnding === "\r\n" ? "crlf" : node.attrs.lineEnding === "\r" ? "cr" : "lf" }] }
  },
  marks: {
    strong: { parseDOM: [{ tag: "strong" }, { tag: "b" }], toDOM: () => ["strong", 0] },
    em: { parseDOM: [{ tag: "em" }, { tag: "i" }], toDOM: () => ["em", 0] },
    underline: { parseDOM: [{ tag: "u" }, { style: "text-decoration", getAttrs: (value) => value.includes("underline") ? null : false }], toDOM: () => ["u", 0] },
    textStyle: { attrs: { fontFamily: { default: null }, fontSize: { default: null }, color: { default: null } }, parseDOM: [{ tag: "span[style]", getAttrs: parseTextStyle }], toDOM(node) {
      const styles = [];
      if (node.attrs.fontFamily) styles.push(`font-family: ${node.attrs.fontFamily}`);
      if (node.attrs.fontSize) styles.push(`font-size: ${node.attrs.fontSize}px`);
      if (node.attrs.color) styles.push(`color: ${node.attrs.color}`);
      return ["span", { style: styles.join("; ") }, 0];
    } }
  }
});
module.exports = { schema, fonts, alignments, isId, parseColor };
