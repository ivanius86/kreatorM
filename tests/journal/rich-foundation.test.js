"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const rich = require("../../js/journal/richtext/index.js");
const Session = require("../../js/journal/services/journal-session.service.js");
const { fixture, clone, options } = require("./journal-test-helpers");
async function setup(t, raw = { leftRaw: "Hello ", rightRaw: "world" }) {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Journal" });
  const legacy = c.model.withPrototypeText(pair.document, raw);
  const document = await c.repo.saveDocument(pair.journal.id, legacy, { expectedRevision: 0 });
  let state = rich.createState(document, { model: c.model });
  return { ...c, document, get state() { return state; },
    apply(tr) { const result = rich.applyTransaction(state, tr); state = result.state; return result; },
    run(command) { return command(state, (tr) => { state = rich.applyTransaction(state, tr).state; }); },
    richDocument() { return rich.withRichContent(document, state.doc, { model: c.model }); }
  };
}
function ids(doc) { const list = []; doc.descendants((node) => { if (!node.isText) list.push(node.attrs.id); }); return list; }

test("legacy fragments form continuous rich text with exact immutable raw capture and line endings", async (t) => {
  const raw = { leftRaw: "  Čć 😀\r\nHel", rightRaw: "lo\r\n\n\r  " };
  const c = await setup(t, raw), converted = rich.toRichDocument(c.document, { model: c.model });
  assert.equal(rich.plainText(converted, { model: c.model }), raw.leftRaw + raw.rightRaw);
  assert.equal(converted.flow.length, 1, "a visual page boundary is not a paragraph");
  assert.equal(converted.flow[0].attrs.id, c.document.flow[0].id);
  assert.deepEqual(converted.legacyCapture.nodeIds, clone(c.document.prototypeText.nodeIds));
  assert.equal(converted.legacyCapture.leftRaw, raw.leftRaw);
  assert.equal(converted.legacyCapture.rightRaw, raw.rightRaw);
  assert.equal(Object.isFrozen(converted.legacyCapture), true);
  assert.equal((await c.repo.loadJournal(c.document.journalId)).document.schemaVersion, 1);
});

test("unsupported legacy fields and rich-to-prototype projection fail closed", async (t) => {
  const c = await setup(t);
  assert.throws(() => rich.toRichDocument({ ...c.document, annotations: ["retain"] }, { model: c.model }), { code: "JOURNAL_LEGACY_CONVERSION_UNSUPPORTED" });
  const converted = rich.toRichDocument(c.document, { model: c.model });
  assert.throws(() => c.model.toPrototypeText(converted), { code: "JOURNAL_PROJECTION_UNAVAILABLE" });
  const changed = clone(converted); changed.legacyCapture.leftRaw = "forged";
  await assert.rejects(c.repo.saveDocument(c.document.journalId, changed, { expectedRevision: 1 }), { code: "JOURNAL_DATA_INVALID" });
});

test("selection-aware marks, font, size and color preserve text and validate durable rich JSON", async (t) => {
  const c = await setup(t);
  c.apply(c.state.tr.setSelection(rich.TextSelection.create(c.state.doc, 1, 6)));
  for (const command of [rich.commands.bold, rich.commands.italic, rich.commands.underline, rich.commands.fontFamily("Arial"), rich.commands.fontSize(24), rich.commands.color("#abcdef")]) assert.equal(c.run(command), true);
  const text = c.state.doc.firstChild.firstChild;
  assert.deepEqual(text.marks.map((m) => m.type.name), ["strong", "em", "underline", "textStyle"]);
  assert.equal(text.marks.at(-1).attrs.fontSize, 24);
  assert.equal(c.state.doc.textContent, "Hello world");
  c.model.validateDocument(c.richDocument());
  for (const cmd of [() => rich.commands.color("url(x)"), () => rich.commands.fontSize(500), () => rich.commands.fontFamily("unknown")]) assert.throws(cmd);
});

test("headings, alignment, quote and both list types operate on canonical blocks", async (t) => {
  const c = await setup(t);
  c.run(rich.commands.heading(2)); assert.equal(c.state.doc.firstChild.type.name, "heading");
  c.run(rich.commands.alignment("justify")); assert.equal(c.state.doc.firstChild.attrs.align, "justify");
  c.run(rich.commands.paragraph);
  c.run(rich.commands.bulletList); assert.equal(c.state.doc.firstChild.type.name, "bullet_list");
  assert.doesNotThrow(() => c.run(rich.commands.heading(1)), "heading in a required list paragraph cannot corrupt schema");
  c.run(rich.commands.orderedList); assert.equal(c.state.doc.firstChild.type.name, "ordered_list");
  c.run(rich.commands.orderedList); assert.equal(c.state.doc.firstChild.type.name, "paragraph");
  c.run(rich.commands.quote); assert.equal(c.state.doc.firstChild.type.name, "blockquote");
  c.run(rich.commands.quote); assert.equal(c.state.doc.firstChild.type.name, "paragraph");
  c.model.validateDocument(c.richDocument());
});

test("Enter, Shift+Enter and undo/redo keep unique stable IDs and exact history", async (t) => {
  const c = await setup(t), original = c.state.doc.toJSON();
  c.apply(c.state.tr.setSelection(rich.TextSelection.create(c.state.doc, 6)));
  c.run(rich.commands.enter);
  const split = c.state.doc.toJSON(), splitIds = ids(c.state.doc);
  assert.equal(c.state.doc.childCount, 2);
  assert.equal(new Set(splitIds).size, splitIds.length);
  assert.equal(c.state.doc.firstChild.attrs.id, original.content[0].attrs.id);
  c.run(rich.commands.undo); assert.deepEqual(c.state.doc.toJSON(), original);
  c.run(rich.commands.redo); assert.deepEqual(c.state.doc.toJSON(), split);
  c.run(rich.commands.lineBreak);
  assert.equal(new Set(ids(c.state.doc)).size, ids(c.state.doc).length);
  assert.ok(JSON.stringify(c.state.doc.toJSON()).includes("hard_break"));
});

test("pasted external IDs are replaced and unsupported HTML/style cannot enter the schema", async (t) => {
  const c = await setup(t), dom = new JSDOM('<div id="paste"><p data-journal-node="foreign-node" onclick="bad()"><strong>safe</strong><img src="https://example.invalid/x"><script>bad()</script><span style="font-family: Evil; color: red"> text</span></p></div>');
  t.after(() => dom.window.close());
  const parsed = rich.DOMParser.fromSchema(rich.schema).parseSlice(dom.window.document.getElementById("paste"));
  const cleaned = rich.freshPastedSlice(parsed);
  c.apply(c.state.tr.replaceSelection(cleaned));
  const serialized = JSON.stringify(c.state.doc.toJSON());
  assert.equal(serialized.includes("foreign-node"), false);
  for (const unsafe of ["onclick", "example.invalid", '"image"', "Evil", "bad()"] ) assert.equal(serialized.includes(unsafe), false);
  assert.ok(serialized.includes("safe"));
  c.model.validateDocument(c.richDocument());
});

test("strict v2 validator rejects unknown nodes, marks, attributes, duplicate IDs and versions", async (t) => {
  const c = await setup(t), good = c.richDocument();
  const variants = [
    (d) => { d.flow[0].attrs.onclick = "bad"; },
    (d) => { d.flow[0].type = "script"; },
    (d) => { d.flow.push(clone(d.flow[0])); },
    (d) => { d.flow[0].content[0].marks = [{ type: "link", attrs: { href: "bad" } }]; },
    (d) => { d.schemaVersion = 999; }
  ];
  for (const mutate of variants) { const bad = clone(good); mutate(bad); assert.throws(() => c.model.validateDocument(bad), { code: "JOURNAL_DATA_INVALID" }); }
});

test("mixed legacy/rich backup and full restore retain formatting and exact original capture", async (t) => {
  const c = await setup(t), other = await c.repo.createJournal({ title: "Legacy" });
  c.run(rich.commands.heading(2));
  const saved = await c.repo.saveDocument(c.document.journalId, c.richDocument(), { expectedRevision: 1 });
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(validated.stores.journalDocuments.length, 2);
  const result = await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options);
  assert.equal(result.parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(saved.id)), clone(saved));
  assert.equal((await c.database.table("journalDocuments").get(other.document.id)).schemaVersion, 1);
});

test("rich queue keeps latest immutable draft across slow save and rejects late plain snapshots", async (t) => {
  const c = await setup(t); let release, entered = false;
  const gate = new Promise((resolve) => { release = resolve; });
  const repo = { ...c.repo, async saveDocument(...args) { entered = true; await gate; return c.repo.saveDocument(...args); } };
  const session = new Session({ repository: repo, model: c.model, richText: rich, defaultTitle: "Journal" });
  t.after(() => session.destroy()); await session.initialize();
  c.run(rich.commands.heading(1)); const first = c.richDocument(); session.queueDocumentContent(first);
  const saving = session.flush();
  while (!entered) await new Promise((resolve) => setImmediate(resolve));
  c.run(rich.commands.alignment("right")); const latest = c.richDocument(); session.queueDocumentContent(latest);
  latest.flow[0].attrs.align = "left";
  assert.throws(() => session.queuePrototypeText({ leftRaw: "stale", rightRaw: "" }), { code: "JOURNAL_PROJECTION_UNAVAILABLE" });
  release(); await saving;
  const stored = (await c.repo.loadJournal(c.document.journalId)).document;
  assert.equal(stored.flow[0].attrs.align, "right");
  assert.equal(stored.flow[0].type, "heading");
  assert.equal(session.getSnapshot().dirty, false);
});

test("rich save failure/retry and journal switch preserve the original owner and reset only hydration", async (t) => {
  const c = await setup(t); let fail = true, hydrated = 0;
  const other = await c.repo.createJournal({ title: "Other" });
  const repo = { ...c.repo, async saveDocument(...args) { if (fail) throw new Error("quota"); return c.repo.saveDocument(...args); } };
  const session = new Session({ repository: repo, model: c.model, richText: rich, defaultTitle: "Journal", onHydrateDocument() { hydrated++; } });
  t.after(() => session.destroy()); await session.initialize();
  c.run(rich.commands.heading(3)); session.queueDocumentContent(c.richDocument());
  await assert.rejects(session.flush());
  await assert.rejects(session.open(other.journal.id));
  assert.equal(session.getSnapshot().journalId, c.document.journalId);
  fail = false; await session.retry();
  assert.equal(hydrated, 1, "save never rehydrates or resets editor history");
  await session.open(other.journal.id);
  assert.equal(hydrated, 2);
  assert.equal((await c.repo.loadJournal(c.document.journalId)).document.flow[0].type, "heading");
  assert.equal((await c.repo.loadJournal(other.journal.id)).document.schemaVersion, 1);
});

test("legacy right-fragment object anchors map into continuous text and follow rich edit steps", async (t) => {
  const c = await setup(t, { leftRaw: "Hel", rightRaw: "lo" });
  const document = clone(c.document);
  document.positionedObjects = [{ id: "object-one", journalId: document.journalId, type: "image", mediaId: "media-one",
    anchor: { nodeId: document.flow[1].id, offset: 1, affinity: "after" }, layoutMode: "free",
    rect: { x: .1, y: .1, width: .2, height: .2 }, zIndex: 0, locked: false, aspectRatioLocked: true }];
  const converted = rich.toRichDocument(document, { model: c.model });
  assert.equal(converted.positionedObjects[0].anchor.nodeId, document.flow[0].id);
  assert.equal(converted.positionedObjects[0].anchor.offset, 4);
  const state = rich.createState(converted, { model: c.model });
  const result = rich.applyTransaction(state, state.tr.insertText("X", 2));
  const changed = rich.withRichContent(converted, result.state.doc, { model: c.model, mapping: result.mapping, previousDoc: state.doc });
  assert.equal(changed.positionedObjects[0].anchor.offset, 5);
  assert.equal(changed.positionedObjects[0].id, "object-one");
});
