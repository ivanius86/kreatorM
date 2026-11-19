"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), pm = require("../../js/journal/richtext");
const { uiFixture } = require("./rich-ui-helpers");
const action = (ui, name) => ui.q(`[data-journal-recovery-action="${name}"]`);
test("routine typing and checkpoints never expose the recovery panel or ZIP button and preserve editor focus", async (t) => {
  const ui = await uiFixture(t, { enableRecovery: true }); await ui.openEditor();
  const panel = ui.q('[data-panel="journal-recovery"]'), editor = ui.editor.dom, states = [];
  const hidden = Object.getOwnPropertyDescriptor(ui.window.HTMLElement.prototype, "hidden");
  Object.defineProperty(panel, "hidden", { get() { return hidden.get.call(this); }, set(value) { states.push(value); hidden.set.call(this, value); } });
  ui.input("Keep writing"); await ui.api.flushRecovery();
  assert.equal(ui.api.getSnapshot().persistence.draftState, "saved");
  assert.equal(panel.hidden, true); assert.equal(action(ui, "backup").hidden, true);
  assert.equal(ui.q('[data-panel="journal-checkpoint-status"]').hidden, true);
  assert.equal(ui.window.document.activeElement, editor);
  ui.input(" more"); await ui.api.flushRecovery(); await ui.api.flushSave();
  assert.ok(states.length > 0 && states.every(Boolean), "no intermediate save render exposes the panel");
  assert.equal(ui.editor.dom, editor); assert.equal(ui.window.document.activeElement, editor);
  assert.equal(ui.api.getSnapshot().persistence.status, "saved");
  assert.match(pm.plainText((await ui.stored()).document, { model: ui.model }), /Keep writing more/);
});
async function seedDraft(c, extra = {}) {
  const pair = await c.repo.ensureDefault({ title: "Recovery" }), document = pm.toRichDocument(pair.document, { model: c.model });
  document.flow[0].content = [{ type: "text", text: "Recovered Čć 😀" }];
  const drafts = c.root.MentorJournalData.createDraftRepository(c.database);
  const record = await drafts.checkpoint({ ownerId: "previous-tab", journalId: pair.journal.id, documentId: document.id,
    baseRevision: 0, sequence: 1, document, stagedMedia: [] });
  if (extra.invalid) await c.database.table("meta").put({ ...record, unsupported: true });
  if (extra.quarantined) await c.database.table("meta").put({ ...record, quarantined: true });
}
test("recovery is explicit, Keep preserves data, selection is terminal and restore saves through the same editor/session", async (t) => {
  const ui = await uiFixture(t, { enableRecovery: true, seed: seedDraft }); ui.action("open");
  assert.equal(ui.editor.state.doc.textContent, ""); assert.equal(ui.q('[data-panel="journal-recovery"]').hidden, false);
  action(ui, "keep").click(); assert.equal(ui.q('[data-panel="journal-recovery-choice"]').hidden, true);
  assert.equal((await ui.database.table("meta").where("key").startsWith("journal:draft:v1:").toArray()).length, 1);
  action(ui, "show").click(); const select = ui.q("#journalRecoveryChoice"), editor = ui.editor.dom;
  select.focus(); select.click(); select.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  ui.language("en"); assert.equal(ui.window.document.activeElement, select); assert.equal(ui.api.getSnapshot().mode, "reading");
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  action(ui, "restore").click(); await ui.until(() => ui.editor.state.doc.textContent.includes("Recovered"));
  await ui.api.flushSave(); assert.equal(ui.editor.dom, editor); assert.equal(ui.api.getSnapshot().persistence.status, "saved");
  assert.equal((await ui.database.table("meta").where("key").startsWith("journal:draft:v1:").toArray()).length, 0);
});
test("invalid recovery cannot block opening, restore or text export; explicit discard changes no canonical content", async (t) => {
  const ui = await uiFixture(t, { enableRecovery: true, seed: (c) => seedDraft(c, { invalid: true }) });
  assert.equal(ui.api.getSnapshot().persistence.ready, true); assert.equal(action(ui, "restore").disabled, true); assert.equal(action(ui, "text").disabled, true);
  const pair = await ui.stored(); action(ui, "discard").click();
  await ui.until(() => ui.api.getSnapshot().persistence.recoveryCandidates.length === 0);
  assert.deepEqual(await ui.stored(), pair);
});
test("quarantined draft text can be downloaded, while restore stays disabled and canonical content is unchanged", async (t) => {
  const downloads = [];
  const ui = await uiFixture(t, { enableRecovery: true, seed: (c) => seedDraft(c, { quarantined: true }), setupMedia(w) {
    w.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  } });
  assert.equal(action(ui, "restore").disabled, true); assert.equal(action(ui, "text").disabled, false);
  action(ui, "text").click(); await ui.until(() => downloads.length === 1);
  assert.equal(downloads[0], "kreatorm-journal-draft.txt"); assert.equal(ui.editor.state.doc.textContent, "");
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});
test("canonical save error keeps checkpoint status separate; ordinary backup fails and explicit draft backup verifies latest content", async (t) => {
  const calls = [];
  const ui = await uiFixture(t, { enableRecovery: true, repository(repo) { return { ...repo, saveDocument() { return Promise.reject(new Error("quota")); } }; }, setupMedia(w) {
    w.MentorIndexedDbAdmin = { async exportBackup(options) { calls.push(await w.MentorJournalBookPrototype.prepareBackup({ allowDrafts: options.allowJournalDrafts })); } };
  } });
  await ui.openEditor(); ui.input("Uncommitted text"); await ui.api.flushRecovery(); await assert.rejects(ui.api.flushSave());
  assert.equal(ui.api.getSnapshot().persistence.status, "error"); assert.equal(ui.api.getSnapshot().persistence.draftState, "saved");
  assert.equal(ui.q(".journal-book-save-status").dataset.saveState, "error");
  await assert.rejects(ui.api.prepareBackup()); action(ui, "backup").click(); await ui.until(() => calls.length === 1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { canonicalSaved: false, recoveryIncluded: true });
});
