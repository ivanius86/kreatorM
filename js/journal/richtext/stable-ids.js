"use strict";
const { Plugin } = require("prosemirror-state");
const { Mapping } = require("prosemirror-transform");
const { isId } = require("./schema.js");
const defaultId = () => `node-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;

function stableIds(idFactory = defaultId) {
  return new Plugin({
    appendTransaction(transactions, previous, current) {
      if (!transactions.some((transaction) => transaction.docChanged)) return null;
      const mapping = new Mapping();
      transactions.forEach((transaction) => mapping.appendMapping(transaction.mapping));
      const original = new Map();
      previous.doc.descendants((node, position) => { if (node.attrs.id) original.set(node.attrs.id, mapping.map(position, 1)); });
      const positions = new Map(), reserved = new Set();
      current.doc.descendants((node, position) => {
        if (node.isText) return;
        const id = node.attrs.id;
        if (isId(id)) {
          reserved.add(id);
          if (!positions.has(id)) positions.set(id, []);
          positions.get(id).push(position);
        }
      });
      const retained = new Map([...positions].map(([id, values]) => [id, values.includes(original.get(id)) ? original.get(id) : values[0]]));
      let transaction = null;
      current.doc.descendants((node, position) => {
        if (node.isText || (isId(node.attrs.id) && retained.get(node.attrs.id) === position)) return;
        let id, attempts = 0;
        do {
          if (++attempts > 1000) throw new Error("Journal node ID generator did not produce a unique identifier.");
          id = idFactory();
        } while (!isId(id) || reserved.has(id));
        reserved.add(id);
        if (!transaction) transaction = current.tr;
        transaction.setNodeMarkup(position, undefined, { ...node.attrs, id, ...("navigationTitle" in node.attrs ? { navigationTitle: null } : {}) });
      });
      return transaction;
    }
  });
}
module.exports = { stableIds, defaultId };
