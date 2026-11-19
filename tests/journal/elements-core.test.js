"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const pm = require("../../js/journal/richtext/index.js");
const { fixture, clone } = require("./journal-test-helpers.js");
const paragraph = (id, text = "", marks = []) => ({ type: "paragraph", attrs: { id, align: "left" }, ...(text ? { content: [{ type: "text", text, marks }] } : {}) });
const separator = (id) => ({ type: "separator", attrs: { id } });
const quote = (id, content) => ({ type: "blockquote", attrs: { id }, content });
const list = (id, content) => ({ type: "bullet_list", attrs: { id }, content: [{ type: "list_item", attrs: { id: `${id}-item` }, content }] });
async function setup(t, flow = [paragraph("text", "abcdef", [{ type: "strong" }])]) {
  const c = await fixture(t), model = c.model;
  const document = pm.toRichDocument(model.createDocument("owner"), { model });
  document.flow = flow;
  let number = 0, state = pm.createState(document, { model, idFactory: () => `element-${++number}` });
  return { ...c, document, get state() { return state; },
    apply(transaction) { const result = pm.applyTransaction(state, transaction); state = result.state; return result; },
    run(command) { return command(state, (transaction) => { state = pm.applyTransaction(state, transaction).state; }); },
    select(from, to = from) { state = state.apply(state.tr.setSelection(pm.TextSelection.create(state.doc, from, to))); },
    node(id) { let position; state.doc.descendants((node, at) => { if (node.attrs.id === id) position = at; }); state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, position))); },
    saved() { return pm.withRichContent(document, state.doc, { model }); },
    check() { state.doc.check(); model.validateDocument(pm.withRichContent(document, state.doc, { model })); const ids = []; state.doc.descendants((node) => { if (!node.isText) ids.push(node.attrs.id); }); assert.equal(new Set(ids).size, ids.length); }
  };
}

test("registry is frozen and unavailable media types cannot mutate the document", async (t) => {
  const c = await setup(t), before = c.state.doc.toJSON();
  assert.equal(Object.isFrozen(pm.elements.registry), true);
  for (const [type, descriptor] of Object.entries(pm.elements.registry)) {
    assert.equal(Object.isFrozen(descriptor), true);
    if (["heading", "quote", "separator", "image", "symbols", "audio", "video", "attachment"].includes(type)) assert.equal(descriptor.active, true);
    else { assert.equal(descriptor.active, false); assert.equal(c.run(pm.elements.insert(type)), false); }
  }
  assert.equal(c.run(pm.elements.insert("unknown")), false);
  assert.deepEqual(c.state.doc.toJSON(), before);
});

for (const [name, from, to] of [["start", 1, 1], ["middle", 3, 3], ["end", 7, 7], ["selected text", 2, 4]]) {
  test(`separator insertion at ${name} keeps all text and marks with one undoable action`, async (t) => {
    const c = await setup(t); c.select(from, to);
    const before = c.state.doc.toJSON();
    assert.equal(c.run(pm.elements.insert("separator")), true);
    const after = c.state.doc.toJSON();
    assert.equal(c.state.doc.textContent, "abcdef");
    assert.equal(after.content.filter((node) => node.type === "separator").length, 1);
    for (const node of after.content.filter((node) => node.type === "paragraph")) for (const text of node.content || []) assert.deepEqual(text.marks, [{ type: "strong" }]);
    if (name === "selected text") assert.equal(after.content[0].content[0].text, "abc", "insertion collapses to selection.to");
    assert.equal(c.state.selection instanceof pm.TextSelection, true);
    c.check();
    c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
    c.run(pm.commands.redo); assert.deepEqual(c.state.doc.toJSON(), after);
  });
}

test("insertion across a text range spanning blocks does not delete its selection", async (t) => {
  const c = await setup(t, [paragraph("first", "abcd"), paragraph("second", "efgh")]);
  c.select(2, 9);
  c.run(pm.elements.insert("separator"));
  assert.equal(c.state.doc.textContent, "abcdefgh");
  assert.equal(c.state.doc.child(1).textContent, "ef");
  c.check();
});

for (const [name, wrap, position] of [["quote", (p) => quote("outer", [p]), 4], ["list", (p) => list("outer", [p]), 5]]) {
  test(`separator can safely split a nested ${name}`, async (t) => {
    const c = await setup(t, [wrap(paragraph("nested", "abcd", [{ type: "em" }]))]);
    c.select(position); c.run(pm.elements.insert("separator"));
    assert.deepEqual(c.state.doc.toJSON().content.map((node) => node.type), [name === "quote" ? "blockquote" : "bullet_list", "separator", name === "quote" ? "blockquote" : "bullet_list"]);
    assert.equal(c.state.doc.textContent, "abcd"); c.check();
  });
}

test("unsupported nested insertion returns false without dispatch or erased content", async (t) => {
  const c = await setup(t, [list("list", [paragraph("required", "prefix"), quote("inside", [paragraph("nested", "abcd")])])]);
  let position; c.state.doc.descendants((node, at) => { if (node.attrs.id === "nested") position = at + 3; });
  c.select(position); const before = c.state.doc.toJSON(); let dispatch = false;
  assert.equal(pm.elements.insert("separator")(c.state, () => { dispatch = true; }), false);
  assert.equal(dispatch, false); assert.deepEqual(c.state.doc.toJSON(), before);
});

test("generic heading and quote reuse supported formatting without replacing text", async (t) => {
  const c = await setup(t), originalId = c.state.doc.firstChild.attrs.id;
  c.run(pm.elements.insert("heading", { level: 3 }));
  assert.equal(c.state.doc.firstChild.type.name, "heading"); assert.equal(c.state.doc.firstChild.attrs.level, 3);
  assert.equal(c.state.doc.firstChild.attrs.id, originalId);
  c.run(pm.elements.insert("quote")); assert.equal(c.state.doc.firstChild.type.name, "blockquote");
  assert.equal(c.state.doc.textContent, "abcdef"); c.check();
});

test("separator duplicate/remove re-resolve explicit selection identity and preserve history", async (t) => {
  const c = await setup(t, [paragraph("text", "keep"), separator("original"), paragraph("after")]);
  assert.equal(c.run(pm.elements.duplicate({ journalId: "owner" })), false, "text selection is not an element selection");
  c.node("original");
  const ref = pm.elements.selectedReference(c.state, "owner"), before = c.state.doc.toJSON();
  assert.deepEqual(ref, { journalId: "owner", nodeId: "original", type: "separator", representation: "flow" });
  assert.equal(c.run(pm.elements.duplicate({ journalId: "foreign", reference: ref })), false);
  assert.equal(c.run(pm.elements.duplicate({ journalId: "owner", reference: { ...ref, nodeId: "stale" } })), false);
  assert.equal(c.run(pm.elements.duplicate({ journalId: "owner", reference: ref })), true);
  assert.equal(c.state.selection instanceof pm.NodeSelection, true);
  const copy = c.state.selection.node.attrs.id, duplicated = c.state.doc.toJSON();
  assert.notEqual(copy, "original"); assert.equal(c.state.doc.textContent, "keep"); c.check();
  c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
  c.run(pm.commands.redo); assert.deepEqual(c.state.doc.toJSON(), duplicated);
  const current = pm.elements.selectedReference(c.state, "owner");
  assert.equal(c.run(pm.elements.remove({ journalId: "owner", reference: ref })), false, "stale original reference cannot remove the selected copy");
  assert.equal(c.run(pm.elements.remove({ journalId: "owner", reference: current })), true);
  assert.equal(c.state.selection instanceof pm.TextSelection, true);
  assert.equal(c.state.doc.textContent, "keep");
  c.run(pm.commands.undo); assert.deepEqual(c.state.doc.toJSON(), duplicated); c.check();
});

test("atom-only duplicate/remove retain a legal paragraph and unsupported node selections cannot use CRUD", async (t) => {
  const c = await setup(t, [separator("only")]); c.node("only");
  c.run(pm.elements.duplicate({ journalId: "owner" }));
  assert.equal(c.state.doc.lastChild.type.name, "paragraph");
  const copy = c.state.selection.node.attrs.id;
  c.run(pm.elements.remove({ journalId: "owner" }));
  assert.equal(c.state.selection instanceof pm.TextSelection, true); assert.equal(c.state.doc.textContent, "");
  c.node("only"); c.run(pm.elements.remove({ journalId: "owner" }));
  assert.equal(c.state.doc.firstChild.type.name, "paragraph"); assert.equal(c.state.doc.childCount, 1); c.check();
  const obsolete = { journalId: "owner", nodeId: copy, type: "separator", representation: "flow" };
  assert.throws(() => pm.elements.resolve(c.saved(), obsolete), { code: "JOURNAL_ELEMENT_REFERENCE_INVALID" });
});

test("read-only refs distinguish current flow, positioned ownership, stale IDs and media references", async (t) => {
  const c = await setup(t, [paragraph("text", "keep"), separator("rule")]);
  const document = c.saved(), ref = pm.elements.reference(document, "rule");
  assert.equal(Object.isFrozen(ref), true); assert.deepEqual(pm.elements.resolve(document, ref), separator("rule"));
  assert.throws(() => pm.elements.resolve({ ...document, journalId: "other" }, ref), { code: "JOURNAL_ELEMENT_REFERENCE_INVALID" });
  document.positionedObjects.push({ id: "image", journalId: "owner", type: "image", mediaId: "media-owned", anchor: { nodeId: "text", offset: 2, affinity: "after" }, layoutMode: "free", rect: { x: 0, y: 0, width: .3, height: .2 }, zIndex: 1, locked: false, aspectRatioLocked: true });
  c.model.validateDocument(document);
  const mediaRef = pm.elements.reference(document, "image"), object = pm.elements.resolve(document, mediaRef);
  assert.equal(mediaRef.representation, "positioned"); assert.equal(mediaRef.mediaId, "media-owned");
  object.mediaId = "cannot mutate source"; assert.equal(document.positionedObjects[0].mediaId, "media-owned");
  assert.throws(() => pm.elements.resolve(document, { ...mediaRef, mediaId: "stale-media" }), { code: "JOURNAL_ELEMENT_REFERENCE_INVALID" });
  document.positionedObjects[0].journalId = "foreign";
  assert.throws(() => pm.elements.reference(document, "image"), { code: "JOURNAL_ELEMENT_REFERENCE_INVALID" });
});

test("separator DOM/paste/anchors/plaintext use strict block atoms distinct from manual page breaks", async (t) => {
  const c = await setup(t, [separator("rule"), { type: "page_break", attrs: { id: "break" } }, paragraph("text")]);
  const document = c.saved();
  assert.equal(pm.plainText(document, { model: c.model }), "---\n\f\n");
  const anchor = pm.captureContentAnchor(c.state.doc, 0, "before");
  assert.equal(anchor.nodeId, "rule"); assert.equal(pm.resolveContentAnchor(c.state.doc, anchor), 0);
  const dom = new JSDOM('<div><hr data-journal-element="separator" data-journal-node="foreign" onclick="bad()"></div>');
  t.after(() => dom.window.close());
  const parsed = pm.DOMParser.fromSchema(pm.schema).parseSlice(dom.window.document.body.firstChild);
  const cleaned = pm.freshPastedSlice(parsed);
  assert.equal(cleaned.content.firstChild.type.name, "separator"); assert.equal(cleaned.content.firstChild.attrs.id, null);
  c.apply(c.state.tr.insert(c.state.doc.content.size, cleaned.content)); c.check();
  const element = pm.DOMSerializer.fromSchema(pm.schema).serializeNode(c.state.doc.firstChild, { document: dom.window.document });
  assert.equal(element.tagName, "HR"); assert.equal(element.getAttribute("contenteditable"), "false");
  assert.equal(pm.schema.nodes.separator.spec.draggable, false);
  for (const mutate of [
    (d) => { d.flow[0].attrs.mediaId = "forged"; },
    (d) => { d.flow[0].content = [{ type: "text", text: "forged" }]; },
    (d) => { d.flow[0].marks = [{ type: "strong" }]; }
  ]) { const bad = clone(document); mutate(bad); assert.throws(() => c.model.validateDocument(bad), { code: "JOURNAL_DATA_INVALID" }); }
});
