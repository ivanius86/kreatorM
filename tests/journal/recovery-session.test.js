"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const Session = require("../../js/journal/services/journal-session.service"), pm = require("../../js/journal/richtext");
const { fixture, clone, options } = require("./journal-test-helpers"), image = require("./image-test-helpers"), av = require("./av-test-helpers");
const { deferred, until } = image;
async function setup(t) {
  const c = await fixture(t); return { ...c, drafts: c.root.MentorJournalData.createDraftRepository(c.database) };
}
function session(t, c, owner, extra = {}) {
  const value = new Session({ repository: c.repo, model: c.model, richText: pm, draftRepository: c.drafts,
    draftOwnerId: owner, defaultTitle: "Recovery", setTimer: () => 1, clearTimer() {}, ...extra });
  t.after(() => value.destroy()); return value;
}
function text(value, content) {
  const next = value.getDocumentContent();
  const find = (nodes) => { for (const node of nodes) { if (node.type === "paragraph") return node; if (node.content) { const found = find(node.content); if (found) return found; } } };
  find(next.flow).content = content ? [{ type: "text", text: content }] : [];
  value.queueDocumentContent(next);
}
const rawText = (value) => pm.plainText(value.getDocumentContent(), { model: value.model });
async function mediaContent(c, value) {
  const journalId = value.journalId, blob = new Blob(["private attachment"], { type: "text/plain" });
  const attachment = { id: "recovery-attachment", kind: "attachment", entityType: "journal", entityId: journalId, journalId, blob,
    ...await c.root.MentorJournalData.AttachmentPolicy.inspect(blob, "note.txt") };
  const records = [await image.record(journalId), await av.record(journalId), await av.record(journalId, "video", "recovery-video"), attachment];
  const source = value.getDocumentContent(); let state = pm.createState(source, { model: c.model });
  const run = (command) => assert.equal(command(state, (tr) => { state = pm.applyTransaction(state, tr).state; }), true);
  for (const record of records) {
    const attrs = { mediaId: record.id, ...(record.kind === "attachment" ? { filename: record.filename, byteSize: record.byteSize, mimeType: record.mimeType } : { caption: "Preserve", ...(record.kind === "image" ? { intrinsicWidth: 1, intrinsicHeight: 1 } : { duration: 1, durationEstimated: false, ...(record.kind === "video" ? { intrinsicWidth: 640, intrinsicHeight: 360 } : {}) }) }) };
    run(pm.elements.insert(record.kind, record.kind === "image" ? { images: [attrs] } : record.kind === "attachment" ? { attachment: attrs } : { media: attrs }));
  }
  const positions = []; state.doc.descendants((node, at) => { if (["journal_image", "journal_audio", "journal_video"].includes(node.type.name)) positions.push(at); });
  for (const at of positions) {
    state = state.apply(state.tr.setSelection(pm.NodeSelection.create(state.doc, at)));
    run(pm.elements.setPlacement({ journalId, reference: pm.elements.selectedReference(state, journalId), placement: {
      mode: "free", rect: { x: .1, y: .1, width: .4, height: .3 }, aspectRatioLocked: true, zIndex: 3, locked: true } }));
  }
  value.stageMedia(records, value.getMediaContext()); value.queueDocumentContent(pm.withRichContent(source, state.doc, { model: c.model })); return records;
}
test("restart explicitly recovers text, locked placements and all four binary media kinds, then atomic save and ZIP preserve bytes", async (t) => {
  const c = await setup(t), first = session(t, c, "restart-a"); await first.initialize(); text(first, "Keep Čć 😀");
  const records = await mediaContent(c, first); await first.flushRecovery();
  const stored = first.getDocumentContent(), candidate = (await c.drafts.list(first.journalId))[0];
  assert.equal(first.getSnapshot().status, "dirty"); assert.equal(first.getSnapshot().draftState, "saved"); assert.equal(await c.database.table("media").count(), 0);
  first.destroy();
  const second = session(t, c, "restart-b"); await second.initialize();
  assert.equal(rawText(second), ""); assert.equal(second.getSnapshot().recoveryCandidates.length, 1);
  assert.equal(await second.recoverDraft(candidate.key, candidate.sequence), true); assert.equal(second.hasUnsavedChanges(), true);
  assert.deepEqual(clone(second.getDocumentContent().flow), clone(stored.flow));
  await second.flush(); assert.equal(second.getSnapshot().status, "saved"); assert.equal(await c.database.table("media").count(), 4);
  assert.equal((await c.drafts.list(second.journalId)).length, 0);
  const archive = await c.idb.IndexedDbBackupService.createCompleteBackup(c.database, options), validated = await c.idb.IndexedDbBackupService.validateArchive(archive.bytes, options);
  assert.equal(validated.stores.media.length, 4);
  for (const record of records) assert.deepEqual(new Uint8Array(await (await c.repo.getMedia(second.journalId, record.id)).blob.arrayBuffer()), new Uint8Array(await record.blob.arrayBuffer()));
});
test("typing during an older commit checkpoints the newest version with the acknowledged revision and survives the next save failure", async (t) => {
  const c = await setup(t), gate = deferred(); let count = 0;
  const repo = { ...c.repo, async saveDocument(...args) { count++; if (count === 1) await gate.promise; if (count === 2) throw new Error("quota"); return c.repo.saveDocument(...args); } };
  const value = session(t, c, "race-a", { repository: repo }); await value.initialize(); text(value, "older");
  const saving = value.flush(); await until(() => count === 1); text(value, "newest");
  gate.resolve(); await assert.rejects(saving, /quota/); await value.flushRecovery();
  const row = (await c.drafts.load((await c.drafts.list(value.journalId))[0].key, value.journalId));
  assert.equal(row.compatible, true); assert.equal(row.record.baseRevision, 1); assert.equal(row.record.sequence, 2);
  assert.ok(pm.plainText(row.record.document, { model: c.model }).includes("newest"));
  assert.ok(pm.plainText((await c.repo.loadJournal(value.journalId)).document, { model: c.model }).includes("older"));
  value.destroy(); const next = session(t, c, "race-b"); await next.initialize();
  assert.equal(await next.recoverDraft(row.record.key, 2), true); await next.flush(); assert.ok(rawText(next).includes("newest"));
});
test("checkpoint quota failure never prevents a successful canonical save and never reports checkpoint-only content as Saved", async (t) => {
  const c = await setup(t), value = session(t, c, "quota-a", { draftRepository: { ...c.drafts, checkpoint() { return Promise.reject(new Error("draft quota")); } } });
  await value.initialize(); text(value, "durable"); await value.flushRecovery();
  assert.equal(value.getSnapshot().draftState, "error"); assert.equal(value.getSnapshot().status, "dirty");
  await value.flush(); assert.equal(value.getSnapshot().status, "saved"); assert.ok(pm.plainText((await c.repo.loadJournal(value.journalId)).document, { model: c.model }).includes("durable"));
});
test("Recover rechecks editor version after async validation and never overwrites typing made while loading", async (t) => {
  const c = await setup(t), first = session(t, c, "old-tab"); await first.initialize(); text(first, "old draft"); await first.flushRecovery(); first.destroy();
  const candidate = (await c.drafts.list(first.journalId))[0], gate = deferred(); let entered = false;
  const next = session(t, c, "new-tab", { draftRepository: { ...c.drafts, async load(...args) { const row = await c.drafts.load(...args); entered = true; await gate.promise; return row; } } });
  await next.initialize(); const recovery = next.recoverDraft(candidate.key, candidate.sequence); await until(() => entered);
  text(next, "new typing"); gate.resolve(); assert.equal(await recovery, false); assert.ok(rawText(next).includes("new typing"));
  assert.ok(await c.database.table("meta").get(candidate.key));
});
test("stale draft stays exportable without canonical overwrite and two journals retain isolated recovery records", async (t) => {
  const c = await setup(t), first = session(t, c, "tab-a"); await first.initialize(); text(first, "private A"); await first.flushRecovery();
  const keyA = (await c.drafts.list(first.journalId))[0].key, other = await c.repo.createJournal({ title: "Other" });
  const second = session(t, c, "tab-b"); await second.open(other.journal.id); text(second, "private B"); await second.flushRecovery();
  const keyB = (await c.drafts.list(other.journal.id))[0].key;
  await assert.rejects(first.discardDraft(keyB, 1)); assert.ok(await c.database.table("meta").get(keyB));
  const pair = await c.repo.loadJournal(first.journalId); await c.repo.saveDocument(first.journalId, pair.document, { expectedRevision: 0 });
  text(first, "latest after conflict"); await first.flushRecovery();
  assert.equal((await c.drafts.load(keyA, first.journalId)).reason, "stale-revision"); first.destroy();
  const third = session(t, c, "tab-c"); await third.initialize();
  assert.equal(await third.recoverDraft(keyA, 2), false); assert.match(await third.recoveryText(keyA, 2), /latest after conflict/);
  assert.equal(rawText(third), ""); assert.equal(third.getSnapshot().recoveryCandidates.length, 1);
});
test("an active source owner's newer checkpoint survives another owner's recovery commit and retains exportable media references", async (t) => {
  const c = await setup(t), first = session(t, c, "source-owner"); await first.initialize(); text(first, "source");
  await mediaContent(c, first); await first.flushRecovery(); const source = (await c.drafts.list(first.journalId))[0];
  const next = session(t, c, "recover-owner"); await next.initialize(); assert.equal(await next.recoverDraft(source.key, source.sequence), true);
  text(first, "source newer"); await first.flushRecovery(); await next.flush();
  const loaded = await c.drafts.load(source.key, first.journalId);
  assert.equal(loaded.reason, "stale-revision"); assert.equal(loaded.record.sequence, 3); assert.equal(loaded.record.stagedMedia.length, 0);
  assert.match(await first.recoveryText(source.key, 3), /source newer/);
  assert.doesNotMatch(rawText(next), /source newer/); assert.equal(await c.database.table("media").count(), 4);
});
test("immutable Blob verification is reused across checkpoints but final canonical commit still verifies bytes", async (t) => {
  const c = await setup(t), value = session(t, c, "hash-owner"); await value.initialize();
  const record = await image.record(value.journalId), original = record.blob.arrayBuffer.bind(record.blob); let reads = 0;
  record.blob.arrayBuffer = async () => { reads++; return original(); };
  let state = pm.createState(value.getDocumentContent(), { model: c.model });
  pm.elements.insert("image", { images: [{ mediaId: record.id, intrinsicWidth: 1, intrinsicHeight: 1 }] })(state, (tr) => { state = pm.applyTransaction(state, tr).state; });
  value.stageMedia([record], value.getMediaContext()); value.queueDocumentContent(pm.withRichContent(value.getDocumentContent(), state.doc, { model: c.model }));
  await value.flushRecovery(); assert.equal(reads, 1);
  text(value, "new text"); await value.flushRecovery(); assert.equal(reads, 1);
  await value.flush(); assert.equal(reads, 2);
});
test("a failed recovery hydration restores RAM content and staging without deleting the source draft", async (t) => {
  const c = await setup(t), first = session(t, c, "hydrate-source"); await first.initialize(); text(first, "recover me"); await first.flushRecovery(); first.destroy();
  const row = (await c.drafts.list(first.journalId))[0]; let rejectHydration = false;
  const next = session(t, c, "hydrate-next", { onHydrateDocument() { if (rejectHydration) throw new Error("render failed"); } }); await next.initialize();
  rejectHydration = true; assert.equal(await next.recoverDraft(row.key, row.sequence), false);
  assert.equal(rawText(next), ""); assert.equal(next.hasUnsavedChanges(), false); assert.equal(next.mediaDrafts.size, 0);
  assert.ok(await c.database.table("meta").get(row.key));
});
