"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const rich = require("../../js/journal/richtext/index.js");
const { fixture, clone } = require("./journal-test-helpers.js");
const p = (id, text = "", navigationTitle = null, marks = []) => ({ type: "paragraph", attrs: { id, align: "left", navigationTitle }, ...(text ? { content: [{ type: "text", text, ...(marks.length ? { marks } : {}) }] } : {}) });
const quote = (id, content) => ({ type: "blockquote", attrs: { id }, content });
const list = (id, content) => ({ type: "bullet_list", attrs: { id }, content: [{ type: "list_item", attrs: { id: `${id}-item` }, content }] });
function identities(doc) { const ids = []; doc.descendants((node) => { if (!node.isText) ids.push(node.attrs.id); }); return ids; }
async function setup(t, flow) {
  const c = await fixture(t);
  const document = rich.toRichDocument(c.model.createDocument("spread-core"), { model: c.model });
  document.flow = flow;
  let counter = 0, state = rich.createState(document, { model: c.model, idFactory: () => `spread-new-${++counter}` });
  return {
    ...c, document, get state() { return state; },
    apply(transaction) { const result = rich.applyTransaction(state, transaction); state = result.state; return result; },
    run(command) { return command(state, (transaction) => { state = rich.applyTransaction(state, transaction).state; }); },
    position(id, offset = 0) { let found; state.doc.descendants((node, position) => { if (node.attrs.id === id) found = position + 1 + offset; }); return found; },
    select(from, to = from) { state = state.apply(state.tr.setSelection(rich.TextSelection.create(state.doc, from, to))); },
    saved() { return rich.withRichContent(document, state.doc, { model: c.model }); },
    check() { state.doc.check(); c.model.validateDocument(rich.withRichContent(document, state.doc, { model: c.model })); const ids = identities(state.doc); assert.equal(new Set(ids).size, ids.length); }
  };
}

for (const [name, offset] of [["start", 0], ["middle", 2], ["end", 4]]) {
  test(`manual break at paragraph ${name} keeps text, marks, section identity and undo/redo`, async (t) => {
    const c = await setup(t, [p("original", "abcd", "Section", [{ type: "strong" }])]);
    c.select(c.position("original", offset));
    const before = c.state.doc.toJSON();
    assert.equal(c.run(rich.commands.pageBreak), true);
    const after = c.state.doc.toJSON(), blocks = after.content;
    assert.equal(blocks.filter((node) => node.type === "page_break").length, 1);
    assert.equal(c.state.doc.textContent, "abcd");
    assert.equal(blocks.find((node) => node.attrs.id === "original").attrs.navigationTitle, "Section");
    assert.equal(c.state.selection.$from.parent.type.name, "paragraph");
    if (name === "start") assert.deepEqual(blocks.map((node) => node.type), ["page_break", "paragraph"]);
    else assert.deepEqual(blocks.map((node) => node.type), ["paragraph", "page_break", "paragraph"]);
    if (name === "middle") {
      assert.equal(blocks[0].content[0].text, "ab"); assert.equal(blocks[2].content[0].text, "cd");
      assert.deepEqual(blocks[0].content[0].marks, [{ type: "strong" }]);
      assert.deepEqual(blocks[2].content[0].marks, [{ type: "strong" }]);
      assert.equal(blocks[2].attrs.navigationTitle, null);
      assert.notEqual(blocks[2].attrs.id, "original");
    }
    assert.ok(rich.plainText(c.saved(), { model: c.model }).includes("\f"));
    c.check();
    assert.equal(c.run(rich.commands.undo), true); assert.deepEqual(c.state.doc.toJSON(), before);
    assert.equal(c.run(rich.commands.redo), true); assert.deepEqual(c.state.doc.toJSON(), after);
  });
}

test("empty paragraphs allow consecutive explicit breaks with a legal trailing cursor", async (t) => {
  const c = await setup(t, [p("empty")]);
  assert.equal(c.run(rich.commands.pageBreak), true);
  const one = c.state.doc.toJSON();
  assert.equal(c.run(rich.commands.pageBreak), true);
  const two = c.state.doc.toJSON();
  assert.deepEqual(two.content.map((node) => node.type), ["page_break", "page_break", "paragraph"]);
  assert.equal(c.state.selection.$from.parent.attrs.id, "empty");
  assert.equal(c.state.selection.$from.parentOffset, 0);
  c.check(); c.run(rich.commands.undo); assert.deepEqual(c.state.doc.toJSON(), one);
  c.run(rich.commands.redo); assert.deepEqual(c.state.doc.toJSON(), two);
});

test("break after text and before an existing trailing atom creates a reachable paragraph", async (t) => {
  const c = await setup(t, [p("text", "abc"), { type: "page_break", attrs: { id: "existing-break" } }]);
  c.select(c.position("text", 3));
  c.run(rich.commands.pageBreak);
  assert.deepEqual(c.state.doc.toJSON().content.map((node) => node.type), ["paragraph", "page_break", "paragraph", "page_break"]);
  assert.equal(c.state.doc.lastChild.attrs.id, "existing-break");
  assert.equal(c.state.selection.$from.parent.type.name, "paragraph");
  assert.equal(c.state.selection.$from.parent.textContent, "");
  c.check();
});

for (const [name, wrap] of [["quote", (child) => quote("wrapper", [child])], ["list", (child) => list("wrapper", [child])]]) {
  test(`manual break splits a nested ${name} into legal top-level halves`, async (t) => {
    const c = await setup(t, [wrap(p("nested", "abcd", "Nested section", [{ type: "em" }]))]);
    c.select(c.position("nested", 2));
    const before = c.state.doc.toJSON();
    assert.equal(c.run(rich.commands.pageBreak), true);
    const after = c.state.doc.toJSON();
    assert.equal(after.content[1].type, "page_break");
    assert.equal(c.state.doc.textContent, "abcd");
    assert.equal(c.state.doc.firstChild.attrs.id, "wrapper");
    assert.notEqual(c.state.doc.lastChild.attrs.id, "wrapper");
    assert.equal(c.state.selection.$from.parent.textContent, "cd");
    assert.equal(c.state.selection.$from.parent.attrs.navigationTitle, null);
    c.check(); c.run(rich.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
    c.run(rich.commands.redo); assert.deepEqual(c.state.doc.toJSON(), after);
  });
}

test("break before a nested top-level start preserves the original container and title", async (t) => {
  const c = await setup(t, [list("list", [p("start", "text", "Section")])]);
  c.select(c.position("start", 0));
  const original = c.state.doc.firstChild.toJSON();
  c.run(rich.commands.pageBreak);
  assert.equal(c.state.doc.firstChild.type.name, "page_break");
  assert.deepEqual(c.state.doc.lastChild.toJSON(), original);
  assert.equal(c.state.selection.$from.parent.attrs.id, "start");
  c.check();
});

test("multi-paragraph selected content is replaced once and remaining marks/history are preserved", async (t) => {
  const c = await setup(t, [p("first", "abcd", "First", [{ type: "strong" }]), p("second", "efgh", "Second", [{ type: "em" }])]);
  c.select(c.position("first", 2), c.position("second", 2));
  const before = c.state.doc.toJSON();
  c.run(rich.commands.pageBreak);
  const blocks = c.state.doc.toJSON().content;
  assert.deepEqual(blocks.map((node) => node.type), ["paragraph", "page_break", "paragraph"]);
  assert.equal(c.state.doc.textContent, "abgh");
  assert.deepEqual(blocks[0].content[0].marks, [{ type: "strong" }]);
  assert.deepEqual(blocks[2].content[0].marks, [{ type: "em" }]);
  c.check(); c.run(rich.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
});

test("an unsupported nested split returns false without dispatching or editing content", async (t) => {
  const c = await setup(t, [list("list", [p("required", "prefix"), quote("inner-quote", [p("inside", "abcd")])])]);
  c.select(c.position("inside", 2));
  const before = c.state.doc.toJSON(); let called = false;
  assert.equal(rich.commands.pageBreak(c.state, () => { called = true; }), false);
  assert.equal(called, false); assert.deepEqual(c.state.doc.toJSON(), before);
});

test("section title is trimmed, preserved across block formatting and removed through undoable history", async (t) => {
  const c = await setup(t, [p("section", "Text")]);
  c.run(rich.commands.navigationTitle("  My section 😀  "));
  assert.equal(c.state.doc.firstChild.attrs.navigationTitle, "My section 😀");
  c.run(rich.commands.heading(2));
  assert.equal(c.state.doc.firstChild.attrs.navigationTitle, "My section 😀");
  c.run(rich.commands.paragraph);
  assert.equal(c.state.doc.firstChild.attrs.navigationTitle, "My section 😀");
  const titled = c.state.doc.toJSON();
  c.run(rich.commands.navigationTitle("  "));
  assert.equal(c.state.doc.firstChild.attrs.navigationTitle, null);
  c.run(rich.commands.undo); assert.deepEqual(c.state.doc.toJSON(), titled);
  c.check();
  for (const title of ["x".repeat(121), "new\nline", "tab\ttext", "hidden\u0085control", 42]) assert.throws(() => rich.commands.navigationTitle(title), { code: "JOURNAL_RICH_FORMAT_INVALID" });
});

test("Enter clears only the new split section title; undo/redo restores original metadata and IDs", async (t) => {
  const c = await setup(t, [p("titled", "abcd", "Keep left")]);
  c.select(c.position("titled", 2));
  const before = c.state.doc.toJSON();
  c.run(rich.commands.enter);
  const after = c.state.doc.toJSON();
  assert.equal(after.content[0].attrs.id, "titled");
  assert.equal(after.content[0].attrs.navigationTitle, "Keep left");
  assert.equal(after.content[1].attrs.navigationTitle, null);
  c.run(rich.commands.undo); assert.deepEqual(c.state.doc.toJSON(), before);
  c.run(rich.commands.redo); assert.deepEqual(c.state.doc.toJSON(), after);
});

test("paste and DOM parsing never import section titles or external identities", async (t) => {
  const c = await setup(t, [p("owned", "Own text", "Private title")]);
  const copied = new rich.Slice(rich.Fragment.from(c.state.doc.firstChild), 0, 0);
  const sanitized = rich.freshPastedSlice(copied);
  assert.equal(sanitized.content.firstChild.attrs.navigationTitle, null);
  c.apply(c.state.tr.insert(0, sanitized.content));
  assert.equal(c.state.doc.child(1).attrs.navigationTitle, "Private title");
  assert.notEqual(c.state.doc.firstChild.attrs.id, "owned");
  assert.equal(c.state.doc.firstChild.attrs.navigationTitle, null);
  const dom = new JSDOM('<div><h2 title="forged" data-navigation-title="forged" data-journal-node="foreign">Text</h2></div>');
  t.after(() => dom.window.close());
  const parsed = rich.DOMParser.fromSchema(rich.schema).parse(dom.window.document.body.firstChild);
  assert.equal(parsed.firstChild.attrs.navigationTitle, null);
  const exported = rich.DOMSerializer.fromSchema(rich.schema).serializeNode(c.state.doc.child(1), { document: dom.window.document });
  assert.equal(exported.outerHTML.includes("Private title"), false);
  c.check();
});

test("pure model accepts old missing titles and explicit page breaks, rejects unsafe break/title attributes", async (t) => {
  const c = await setup(t, [p("safe", "Text")]);
  c.run(rich.commands.pageBreak);
  const saved = c.saved();
  const older = clone(saved); older.flow.forEach((node) => { if (node.type === "paragraph") delete node.attrs.navigationTitle; });
  assert.doesNotThrow(() => c.model.validateDocument(older));
  for (const mutate of [
    (doc) => { doc.flow.find((node) => node.type === "page_break").attrs.onclick = "bad"; },
    (doc) => { doc.flow.find((node) => node.type === "page_break").content = [{ type: "text", text: "bad" }]; },
    (doc) => { doc.flow.find((node) => node.type === "page_break").attrs.navigationTitle = "bad"; },
    (doc) => { doc.flow.find((node) => node.type === "paragraph").attrs.navigationTitle = "x".repeat(121); },
    (doc) => { doc.flow.find((node) => node.type === "paragraph").attrs.navigationTitle = "bad\u2028line"; }
  ]) { const bad = clone(saved); mutate(bad); assert.throws(() => c.model.validateDocument(bad), { code: "JOURNAL_DATA_INVALID" }); }
  const legacy = c.model.withPrototypeText(c.model.createDocument("legacy"), { leftRaw: "  old\r\n", rightRaw: "exact 😀  " });
  assert.deepEqual(clone(c.model.toPrototypeText(legacy)), { leftRaw: "  old\r\n", rightRaw: "exact 😀  " });
  const converted = rich.toRichDocument(legacy, { model: c.model });
  assert.equal(rich.plainText(converted, { model: c.model }), "  old\r\nexact 😀  ");
});
