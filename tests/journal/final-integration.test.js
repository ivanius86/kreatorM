"use strict";
// Final code integration: real PM/session/IDB/ZIP; geometry, codecs and canvas are controlled doubles.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { uiFixture, ROOT } = require("./rich-ui-helpers"), { options } = require("./journal-test-helpers");
const image = require("./image-test-helpers"), av = require("./av-test-helpers");
const clone = (value) => JSON.parse(JSON.stringify(value));
const tick = (ui) => new Promise((resolve) => ui.window.requestAnimationFrame(resolve));
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
function nodes(ui, type) { const result = []; ui.editor.state.doc.descendants((node) => { if (node.type.name === type) result.push(node); }); return result; }
function choose(ui, type) { action(ui, "choose").click(); ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${type}"]`).click(); }
function file(ui, selector, blob) {
  const input = ui.q(selector); Object.defineProperty(input, "files", { configurable: true, value: [blob] });
  input.dispatchEvent(new ui.window.Event("change", { bubbles: true }));
}
function pointer(ui, target, type, x, y) {
  const event = new ui.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(event, "pointerId", { value: 1 }); target.dispatchEvent(event);
}
function geometry(ui) {
  const viewport = ui.q(".journal-rich-viewport"), stage = ui.q(".journal-book-stage"), content = ui.editor.dom;
  for (const [element, key, value] of [[viewport,"clientWidth",650], [viewport,"clientHeight",300], [stage,"clientWidth",1000], [content,"scrollWidth",1370]]) Object.defineProperty(element, key, { configurable: true, value });
  const shift = () => -(Number(/translateX\(([-\d.]+)px\)/.exec(content.style.transform)?.[1]) || 0);
  viewport.getBoundingClientRect = () => ({ left: 100, top: 20, width: 650, height: 300 });
  ui.editor.coordsAtPos = () => ({ left: 100 - shift(), right: 101 - shift(), top: 20, bottom: 40 });
  for (const view of ui.richEditor.mediaViews) {
    const column = view.node.type.name === "journal_video" ? 1 : 0;
    view.dom.getBoundingClientRect = () => ({ left: 100 + column * 360 - shift(), top: 20, width: 290, height: 1 });
    view.face.dom.getBoundingClientRect = () => ({ left: 100 + column * 360 - shift(), top: 50, width: 290, height: 160 });
  }
  ui.richEditor.measure(false);
}
function mediaRuntime(w) {
  av.setupMedia(w);
  w.HTMLCanvasElement.prototype.getContext = () => Object.fromEntries(["clearRect", "drawImage", "beginPath", "moveTo", "arc", "fill", "lineTo", "stroke"].map((name) => [name, () => {}]));
  w.HTMLCanvasElement.prototype.toBlob = (callback) => callback(image.blob());
  w.HTMLAnchorElement.prototype.click = function () {};
}
test("complete multimedia book keeps formatting, placement/history, quiet autosave and owner isolation through modes, module exit, ZIP restore and fresh reload", async (t) => {
  const urls = { created: [], revoked: [] }, ui = await uiFixture(t, { enableRecovery: true, urls, setupMedia: mediaRuntime,
    decodeImage: async () => ({ width: 1, height: 1, close() {} }) });
  const editor = ui.editor.dom;
  assert.equal(ui.api.getSnapshot().mode, "closed"); ui.action("open"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  assert.equal(editor.getAttribute("aria-readonly"), "true"); ui.action("edit");
  const text = "Život Čć 😀 — mir"; ui.input(text); ui.select(0, 5); ui.richEditor.execute("bold"); ui.richEditor.execute("heading", 2);
  ui.richEditor.execute("undo"); ui.richEditor.execute("redo");
  choose(ui, "image"); file(ui, "#journalImageFiles", image.blob());
  await ui.until(() => !action(ui, "photo-insert").disabled); action(ui, "photo-insert").click();
  await ui.until(() => nodes(ui, "journal_image").length === 1);
  choose(ui, "symbols"); ui.q('[data-journal-shell-action="insert-symbol"][data-symbol-key="leaf"]').click();
  choose(ui, "audio"); file(ui, "#journalAVFile", av.wav()); await ui.until(() => nodes(ui, "journal_audio").length === 1);
  choose(ui, "video"); file(ui, "#journalAVFile", av.video()); await ui.until(() => nodes(ui, "journal_video").length === 1);
  choose(ui, "attachment"); const attachment = new Blob(["Private UTF-8 Čć\n"], { type: "text/plain" }); Object.defineProperty(attachment, "name", { value: "iskustvo.txt" });
  file(ui, "#journalAttachmentFile", attachment); await ui.until(() => nodes(ui, "journal_attachment").length === 1);
  choose(ui, "drawing"); const canvas = ui.q('[data-panel="journal-drawing-canvas"]'); canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 700 });
  pointer(ui, canvas, "pointerdown", 100, 100); pointer(ui, ui.window.document, "pointermove", 200, 180); pointer(ui, ui.window.document, "pointerup", 250, 200);
  action(ui, "drawing-insert").click(); await ui.until(() => nodes(ui, "journal_image").length === 2);
  choose(ui, "separator"); action(ui, "apply-tool").click();
  assert.equal(ui.editor.state.doc.textContent, text); assert.equal(nodes(ui, "separator").length, 1);
  assert.ok(nodes(ui, "heading").some((node) => node.attrs.level === 2));
  let bold = false; ui.editor.state.doc.descendants((node) => { if (node.isText && node.text.includes("Život")) bold = node.marks.some((mark) => mark.type.name === "strong"); }); assert.equal(bold, true);
  await ui.until(() => ui.q(".journal-flow-audio audio").hasAttribute("src") && ui.q(".journal-flow-video video").hasAttribute("src"));
  geometry(ui); await tick(ui);
  const photoId = nodes(ui, "journal_image")[0].attrs.id, videoId = nodes(ui, "journal_video")[0].attrs.id;
  ui.richEditor.selectElement(photoId); action(ui, "placement-free").click();
  ui.richEditor.updateImageCaption(ui.richEditor.getSelectedElement(), "Fotografija iz dnevnika"); await tick(ui);
  const originalRect = clone(ui.editor.state.selection.node.attrs.placement.rect), handle = [...ui.richEditor.mediaViews].find((view) => view.node.attrs.id === photoId).face.photo;
  pointer(ui, handle, "pointerdown", 100, 100); pointer(ui, ui.window.document, "pointermove", 120, 110); await tick(ui); pointer(ui, ui.window.document, "pointerup", 120, 110);
  const movedRect = clone(ui.editor.state.selection.node.attrs.placement.rect); assert.notDeepEqual(movedRect, originalRect);
  ui.richEditor.execute("undo"); assert.deepEqual(clone(ui.editor.state.selection.node.attrs.placement.rect), originalRect);
  ui.richEditor.execute("redo"); assert.deepEqual(clone(ui.editor.state.selection.node.attrs.placement.rect), movedRect);
  action(ui, "placement-layer-up").click(); action(ui, "placement-lock").click();
  assert.equal(ui.editor.state.selection.node.attrs.placement.locked, true); assert.equal(ui.q('[data-panel="journal-placement-controls"]').hidden, true);
  ui.richEditor.selectElement(videoId); action(ui, "placement-free").click(); action(ui, "placement-layer-up").click(); action(ui, "placement-layer-up").click(); action(ui, "placement-lock").click();
  const audio = ui.q(".journal-flow-audio audio"), video = ui.q(".journal-flow-video video"), videoSrc = video.src;
  await video.play(); video.currentTime = .5;
  video.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true })); assert.equal(nodes(ui, "journal_video").length, 1);
  await ui.api.flushRecovery(); await ui.api.flushSave();
  assert.equal(ui.editor.dom, editor); assert.equal(ui.q(".journal-flow-video video"), video); assert.equal(video.src, videoSrc); assert.equal(video.currentTime, .5);
  assert.equal(ui.q('[data-panel="journal-recovery"]').hidden, true);
  assert.equal(await ui.database.table("media").count(), 5);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading"); assert.equal(video.paused, true); assert.equal(editor.getAttribute("aria-readonly"), "true");
  const revision = ui.api.getSnapshot().persistence.revision;
  await audio.play(); ui.richEditor.goSpread(1); assert.equal(audio.paused, true); ui.richEditor.goSpread(0); await ui.api.flushReadingAnchor();
  assert.equal(ui.api.getSnapshot().persistence.revision, revision);
  await video.play(); ui.language("en"); assert.equal(ui.q(".journal-flow-video video"), video); assert.equal(video.src, videoSrc); assert.equal(video.currentTime, .5);
  ui.language("sr"); ui.action("toggle"); assert.equal(ui.api.getSnapshot().mode, "closed"); assert.equal(ui.api.getSnapshot().animating, false); assert.equal(video.paused, true);
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().mode === "reading"); ui.action("edit"); assert.equal(ui.editor.dom, editor);
  const pair = await ui.stored(), other = await ui.repo.createJournal({ title: "Other journal" });
  await assert.rejects(ui.repo.getMedia(other.journal.id, nodes(ui, "journal_image")[0].attrs.mediaId), { code: "JOURNAL_MEDIA_NOT_FOUND" });
  ui.root.MentorData = { database: ui.database }; ui.root.MentorJournalBookPrototype = ui.api;
  const artifact = await ui.root.MentorIndexedDbAdmin.exportBackup({ ...options, download: false });
  const archive = await ui.idb.IndexedDbBackupService.validateArchive(artifact.bytes, options);
  assert.equal(archive.stores.journals.length, 2); assert.equal(archive.stores.media.length, 5);
  assert.deepEqual(clone(archive.stores.journalDocuments.find((document) => document.journalId === pair.journal.id).flow), clone(pair.document.flow));
  const binaries = await ui.database.table("media").toArray();
  await ui.api.deactivate(); assert.equal(video.paused, true); assert.equal(ui.editor.dom, editor);
  const restored = await ui.idb.IndexedDbRestoreService.restore(ui.database, artifact.bytes, options); assert.equal(restored.parity.valid, true);
  const journals = await ui.database.table("journals").toArray(), documents = await ui.database.table("journalDocuments").toArray(), media = await ui.database.table("media").toArray();
  for (const record of binaries) assert.deepEqual(new Uint8Array(await media.find((item) => item.id === record.id).blob.arrayBuffer()), new Uint8Array(await record.blob.arrayBuffer()));
  const next = await uiFixture(t, { enableRecovery: true, setupMedia: mediaRuntime, async seed(c) {
    await c.database.table("media").bulkPut(media); await c.database.table("journals").bulkPut(journals); await c.database.table("journalDocuments").bulkPut(documents);
  } });
  next.action("open"); await next.until(() => next.api.getSnapshot().mode === "reading"); geometry(next);
  assert.equal(next.editor.state.doc.textContent, text); assert.equal(nodes(next, "journal_image").length, 2); assert.equal(nodes(next, "journal_symbol").length, 1);
  assert.equal(nodes(next, "journal_attachment")[0].attrs.filename, "iskustvo.txt");
  assert.equal(nodes(next, "journal_image").find((node) => node.attrs.id === photoId).attrs.placement.locked, true);
  assert.equal(nodes(next, "journal_video")[0].attrs.placement.zIndex, 2);
  assert.deepEqual(clone((await next.stored()).document.flow), clone(pair.document.flow));
  assert.equal(next.api.getSnapshot().persistence.dirty, false); next.action("edit"); assert.equal(next.richEditor.getToolbarState().canUndo, false);
});
test("final local manifest contains all Journal runtime/assets and matching SR/EN resource contracts", () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8"), html = read("index.html"), lazy = read("lazyLoader.js");
  const section = lazy.slice(lazy.indexOf("journal: {"), lazy.indexOf("calendar: {"));
  const scripts = [...section.matchAll(/"(js\/[^"?]+\.js)"/g)].map((match) => match[1]);
  assert.ok(scripts.length > 15); scripts.forEach((file) => assert.ok(fs.statSync(path.join(ROOT, file)).isFile(), file));
  assert.ok(scripts.indexOf("js/vendor/journal-richtext.bundle.js") < scripts.indexOf("js/journal/services/journal-rich-editor.js"));
  assert.ok(scripts.indexOf("js/journal/services/journal-recovery-view.js") < scripts.indexOf("js/journal/prototype/book-prototype.js"));
  for (const dependency of ["journal-placement.js", "journal-media-policy.js", "journal-av-policy.js", "journal-attachment-policy.js"]) assert.ok(html.indexOf(dependency) < html.indexOf("journal.model.js"));
  assert.ok(html.indexOf("journal-drafts.js") < html.indexOf('src="lazyLoader.js'));
  for (const file of [
    ...["closed.png", "open-leather-gold.png"].map((name) => `assets/journal/book-prototype/knjigice/${name}`),
    "assets/journal/frames/vintage-torn-tape.png",
    "assets/journal/accessories/golden-lotus-fountain-pen.png",
    "assets/journal/accessories/golden-quill-edit.png",
    "assets/journal/accessories/golden-toolbar-support.png",
    "assets/journal/accessories/extended-leather-cover-panel.png",
    "assets/journal/accessories/golden-vintage-icon-collection.png"
  ]) {
    const bytes = fs.readFileSync(path.join(ROOT, file));
    assert.deepEqual([...bytes.subarray(0, 8)], [137,80,78,71,13,10,26,10]); assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0);
  }
  const resources = {};
  vm.runInNewContext(read("js/i18n/journal-book-prototype.js"), { window: { MentorI18n: { registerResources(language, _namespace, values) { resources[language] = values; } } } });
  assert.deepEqual(Object.keys(resources.sr).sort(), Object.keys(resources.en).sort());
  for (const key of Object.keys(resources.sr)) {
    assert.equal(typeof resources.sr[key], "string"); assert.equal(typeof resources.en[key], "string");
    const parameters = (value) => [...value.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(parameters(resources.sr[key]), parameters(resources.en[key]), key);
  }
});
