"use strict";
// Real toolbar/ProseMirror and isolated storage. Physical font layout stays manual.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const rich = require("../../js/journal/richtext");
const Session = require("../../js/journal/services/journal-session.service");
const { fixture, clone, options } = require("./journal-test-helpers");
const { uiFixture, until, ROOT } = require("./rich-ui-helpers");

test("H1-H3 use distinct parchment typography through the existing toolbar in editing and reading", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Naslov Čć Šš Đđ Žž");
  const editorDOM = ui.editor.dom, originalText = ui.editor.state.doc.textContent;
  for (const [level, size, weight, lineHeight, family] of [
    [1, "26px", "700", "1.18", "Journal Cormorant Garamond"],
    [2, "21px", "600", "1.25", "Journal Cormorant Garamond"],
    [3, "18px", "700", "1.35", "Georgia"]
  ]) {
    ui.q('[data-journal-shell-action="format-style"]').click();
    ui.q(`[data-journal-rich-command="heading"][data-rich-arg="${level}"]`).click();
    ui.q('[data-journal-rich-command="alignment"][data-rich-arg="center"]').click();
    const node = ui.q(`.journal-rich-content h${level}`), style = ui.window.getComputedStyle(node);
    assert.ok(node); assert.equal(ui.editor.dom, editorDOM);
    assert.equal(ui.editor.state.doc.textContent, originalText);
    assert.equal(style.fontSize, size); assert.equal(style.fontWeight, weight);
    assert.ok(Math.abs(parseFloat(style.lineHeight) - parseFloat(size) * Number(lineHeight)) < .001);
    assert.ok(style.fontFamily.includes(family));
    assert.equal(style.textAlign, "center"); assert.ok(parseFloat(style.marginBottom) > 0);
    assert.equal(style.maxWidth, "100%"); assert.equal(style.overflowWrap, "anywhere");
    assert.equal(style.boxSizing, "border-box");
    assert.ok(!["absolute", "fixed"].includes(style.position), "headings remain in document flow");
    for (const width of [1920, 1280, 390]) {
      Object.defineProperty(ui.window, "innerWidth", { configurable: true, value: width });
      ui.window.__journalResizeCallbacks.forEach((callback) => callback());
      assert.equal(ui.window.getComputedStyle(node).fontSize, size, "logical typography must not follow viewport width");
      assert.equal(ui.editor.state.doc.textContent, originalText);
    }
  }
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(ui.window.getComputedStyle(ui.q(".journal-rich-content h3")).fontSize, "18px");
  assert.equal(ui.q('[data-journal-rich-command="heading"][data-rich-arg="3"]').getAttribute("aria-pressed"), "true");
});

test("heading changes retain manual inline fonts/sizes, emphasis, navigation titles and undo/redo", async (t) => {
  const ui = await uiFixture(t); await ui.openEditor(); ui.input("Keep my formatting"); ui.select(0, 18);
  const pm = ui.window.MentorJournalRichText;
  const run = (command) => command(ui.editor.state, (tr) => ui.editor.dispatch(tr));
  run(pm.commands.fontFamily("Arial")); run(pm.commands.fontSize(20)); run(pm.commands.italic);
  run(pm.commands.navigationTitle("Saved section"));
  ui.editor.dispatch(pm.closeHistory(ui.editor.state.tr));
  const before = JSON.stringify(ui.editor.state.doc.toJSON());
  run(pm.commands.heading(1));
  const after = JSON.stringify(ui.editor.state.doc.toJSON());
  const node = ui.q(".journal-rich-content h1"), span = node.querySelector("span");
  assert.equal(span.style.fontFamily, "Arial"); assert.equal(span.style.fontSize, "20px");
  assert.equal(ui.window.getComputedStyle(span).fontSize, "20px");
  assert.ok(node.querySelector("em"));
  assert.equal(ui.editor.state.doc.firstChild.attrs.navigationTitle, "Saved section");
  assert.equal(run(pm.commands.undo), true); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), before);
  assert.equal(run(pm.commands.redo), true); assert.equal(JSON.stringify(ui.editor.state.doc.toJSON()), after);
});

test("all heading levels and explicit page boundaries survive autosave, a new session and ZIP restore", async (t) => {
  const c = await fixture(t), pair = await c.repo.ensureDefault({ title: "Headings" });
  const raw = { leftRaw: "Prvi naslov Čć\r\n", rightRaw: "Drugi naslov Šđ\nTreći naslov Žž" };
  const legacy = await c.repo.saveDocument(pair.journal.id, c.model.withPrototypeText(pair.document, raw), { expectedRevision: pair.document.revision });
  const source = rich.toRichDocument(legacy, { model: c.model });
  source.flow = [];
  ["Prvi naslov Čć", "Drugi naslov Šđ", "Treći naslov Žž"].forEach((text, index) => {
    source.flow.push({ type: "paragraph", attrs: { id: `heading-${index + 1}`, align: ["left", "center", "right"][index], navigationTitle: `Section ${index + 1}` }, content: [{ type: "text", text }] });
    if (index < 2) source.flow.push({ type: "page_break", attrs: { id: `break-${index}` } });
  });
  await c.repo.saveDocument(pair.journal.id, source, { expectedRevision: legacy.revision });
  let autosave;
  const sessionOptions = { repository: c.repo, model: c.model, richText: rich, defaultTitle: "Headings", setTimer(fn) { autosave = fn; return 1; }, clearTimer() {} };
  const session = new Session(sessionOptions); t.after(() => session.destroy()); await session.initialize();
  let document = session.getDocumentContent(), state = rich.createState(document, { model: c.model });
  const capture = clone(document.legacyCapture);
  function apply(tr) {
    const previous = state, result = rich.applyTransaction(state, tr); state = result.state;
    document = rich.withRichContent(document, state.doc, { model: c.model, previousDoc: previous.doc, mapping: result.mapping });
    session.queueDocumentContent(document);
  }
  for (const level of [1, 2, 3]) {
    let position;
    state.doc.descendants((node, at) => { if (node.attrs.id === `heading-${level}`) position = at + 1; });
    state = state.apply(state.tr.setSelection(rich.TextSelection.create(state.doc, position)));
    assert.equal(rich.commands.heading(level)(state, apply), true);
  }
  assert.equal(session.getSnapshot().dirty, true); assert.equal(typeof autosave, "function");
  autosave(); await until(() => session.getSnapshot().status === "saved");
  const saved = (await c.repo.loadJournal(pair.journal.id)).document;
  assert.deepEqual(clone(saved.flow.filter((node) => node.type === "heading").map((node) => [node.attrs.level, node.attrs.align, node.attrs.navigationTitle])), [[1,"left","Section 1"],[2,"center","Section 2"],[3,"right","Section 3"]]);
  assert.equal(saved.flow.filter((node) => node.type === "page_break").length, 2);
  assert.deepEqual(clone(saved.legacyCapture), capture);
  const reopened = new Session(sessionOptions); t.after(() => reopened.destroy()); await reopened.initialize();
  assert.deepEqual(clone(reopened.getDocumentContent()), clone(saved));
  assert.deepEqual(rich.createState(reopened.getDocumentContent(), { model: c.model }).doc.toJSON(), state.doc.toJSON());
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options);
  const validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.deepEqual(clone(validated.stores.journalDocuments.find((item) => item.id === saved.id)), clone(saved));
  const restored = await c.idb.IndexedDbRestoreService.restore(c.database, archive.bytes, options);
  assert.equal(restored.parity.valid, true);
  assert.deepEqual(clone(await c.database.table("journalDocuments").get(saved.id)), clone(saved));
});

test("heading font is a real bundled variable font with matching preload and redistribution license", () => {
  const fontPath = "assets/fonts/cormorant-garamond/CormorantGaramond-variable.ttf";
  const bytes = fs.readFileSync(path.join(ROOT, fontPath));
  assert.equal(bytes.readUInt32BE(0), 0x00010000, "valid TrueType header");
  const tables = [];
  for (let i = 0; i < bytes.readUInt16BE(4); i++) tables.push(bytes.toString("ascii", 12 + i * 16, 16 + i * 16));
  for (const tag of ["cmap", "name", "fvar"]) assert.ok(tables.includes(tag), `${tag} table exists`);
  const license = fs.readFileSync(path.join(ROOT, "assets/fonts/cormorant-garamond/OFL.txt"), "utf8");
  assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const css = fs.readFileSync(path.join(ROOT, "js/journal/prototype/rich-editor.css"), "utf8");
  const preload = html.match(/<link rel="preload" href="([^"]*CormorantGaramond-variable\.ttf[^"]*)" as="font" type="font\/ttf" crossorigin/);
  assert.ok(preload); assert.ok(css.includes(`../../../${preload[1]}`), "preload and font face request the identical asset version");
});
