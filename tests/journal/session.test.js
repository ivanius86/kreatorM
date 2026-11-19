"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const JournalSession = require("../../js/journal/services/journal-session.service.js");
const { fixture, clone } = require("./journal-test-helpers");
const fields = (leftRaw, rightRaw = "") => ({ leftRaw, rightRaw });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
async function until(predicate) {
  for (let index = 0; index < 200; index++) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error("Expected asynchronous state was not reached.");
}
function createSession(t, context, options = {}) {
  const session = new JournalSession({ repository: context.repo, model: context.model, defaultTitle: "Dnevnik", ...options });
  t.after(() => session.destroy());
  return session;
}

test("saved text on both book pages survives a fresh session and database reopen", async (t) => {
  const context = await fixture(t);
  const session = createSession(t, context);
  await session.initialize();
  const text = fields("Čćžšđ 😀\n  left  ", "right\n\nend");
  session.queuePrototypeText(text);
  assert.equal(session.getSnapshot().status, "dirty");
  assert.equal(session.hasUnsavedChanges(), true);
  await session.flush();
  assert.equal(session.getSnapshot().status, "saved");
  assert.equal(session.hasUnsavedChanges(), false);
  context.database.close();
  const reopened = context.createDatabase(); await reopened.open();
  const repo = context.root.MentorJournalData.createRepository(reopened);
  const second = createSession(t, context, { repository: repo });
  await second.initialize();
  assert.deepEqual(second.getPrototypeText(), text);
  assert.equal(second.getSnapshot().revision, 1);
  assert.equal(await reopened.table("journals").count(), 1);
});

test("typing is coalesced and an older save acknowledgement never marks a newer draft saved", async (t) => {
  const context = await fixture(t);
  const gate = deferred(), states = [], writes = [];
  const repo = { ...context.repo, async saveDocument(id, document, options) {
    writes.push({ id, fields: clone(context.model.toPrototypeText(document)), revision: options.expectedRevision });
    if (writes.length === 1) await gate.promise;
    return context.repo.saveDocument(id, document, options);
  } };
  const session = createSession(t, context, { repository: repo, onChange: (state) => states.push(state) });
  await session.initialize();
  session.queuePrototypeText(fields("a")); session.queuePrototypeText(fields("ab")); session.queuePrototypeText(fields("abc"));
  const saving = session.flush();
  await until(() => writes.length === 1);
  assert.equal(session.getSnapshot().status, "saving");
  session.queuePrototypeText(fields("latest", "new right"));
  gate.resolve(); await saving;
  assert.equal(writes.length, 2);
  assert.deepEqual(writes[0].fields, fields("abc"));
  assert.deepEqual(writes[1].fields, fields("latest", "new right"));
  assert.deepEqual(writes.map((item) => item.revision), [0, 1]);
  assert.equal(states.some((state) => state.status === "saved" && state.savedVersion === 3), false);
  assert.equal(session.getSnapshot().savedVersion, 4);
  assert.equal(session.getSnapshot().status, "saved");
});

test("debounced autosave runs without a manual save and deleting both pages persists intentionally", async (t) => {
  const context = await fixture(t), timers = new Map();
  let timerId = 0;
  const session = createSession(t, context, {
    setTimer(callback) { timers.set(++timerId, callback); return timerId; },
    clearTimer(id) { timers.delete(id); }
  });
  await session.initialize();
  session.queuePrototypeText(fields("one"));
  session.queuePrototypeText(fields("two", "right"));
  assert.equal(timers.size, 1);
  const callback = [...timers.values()][0]; timers.clear(); callback();
  await until(() => session.getSnapshot().status === "saved");
  assert.equal(session.getSnapshot().revision, 1);
  assert.equal((await context.repo.loadJournal(session.getSnapshot().journalId)).document.prototypeText.rightRaw, "right");
  session.queuePrototypeText(fields("")); await session.flush();
  const empty = await context.repo.loadJournal(session.getSnapshot().journalId);
  assert.equal(empty.document.revision, 2);
  assert.deepEqual(clone(context.model.toPrototypeText(empty.document)), fields(""));
});

test("failed in-flight save retains the newest draft and retry commits that draft", async (t) => {
  const context = await fixture(t), gate = deferred();
  let fail = true, started = false;
  const repo = { ...context.repo, async saveDocument(...args) {
    started = true;
    if (fail) { await gate.promise; throw Object.assign(new Error("quota"), { name: "QuotaExceededError" }); }
    return context.repo.saveDocument(...args);
  } };
  const session = createSession(t, context, { repository: repo });
  await session.initialize();
  session.queuePrototypeText(fields("first"));
  const saving = session.flush();
  const rejected = assert.rejects(saving, { name: "QuotaExceededError" });
  await until(() => started);
  session.queuePrototypeText(fields("newer", "preserve both"));
  gate.resolve(); await rejected;
  assert.equal(session.getSnapshot().status, "error");
  assert.equal(session.hasUnsavedChanges(), true);
  assert.deepEqual(session.getPrototypeText(), fields("newer", "preserve both"));
  const durable = await context.repo.loadJournal(session.getSnapshot().journalId);
  assert.deepEqual(clone(context.model.toPrototypeText(durable.document)), fields(""));
  fail = false; await session.retry();
  assert.equal(session.getSnapshot().status, "saved");
  const recovered = await context.repo.loadJournal(session.getSnapshot().journalId);
  assert.deepEqual(clone(context.model.toPrototypeText(recovered.document)), fields("newer", "preserve both"));
});

test("stale edit session keeps its draft and cannot overwrite or switch away from a conflict", async (t) => {
  const context = await fixture(t);
  const first = createSession(t, context), second = createSession(t, context);
  await first.initialize(); await second.initialize();
  first.queuePrototypeText(fields("new durable")); await first.flush();
  second.queuePrototypeText(fields("my separate draft"));
  await assert.rejects(second.flush(), { code: "JOURNAL_REVISION_CONFLICT" });
  assert.equal(second.getSnapshot().conflict, true);
  assert.deepEqual(second.getPrototypeText(), fields("my separate draft"));
  const another = await context.repo.createJournal({ title: "Other" });
  await assert.rejects(second.open(another.journal.id), { code: "JOURNAL_REVISION_CONFLICT" });
  assert.equal(second.getSnapshot().journalId, first.getSnapshot().journalId);
  assert.equal((await context.repo.loadJournal(first.getSnapshot().journalId)).document.prototypeText.leftRaw, "new durable");
});

test("switching journals flushes the original owner and isolates the next document", async (t) => {
  const context = await fixture(t), gate = deferred();
  let started = false;
  const repo = { ...context.repo, async saveDocument(...args) {
    started = true; await gate.promise;
    return context.repo.saveDocument(...args);
  } };
  const session = createSession(t, context, { repository: repo });
  await session.initialize();
  const originalId = session.getSnapshot().journalId;
  const other = await context.repo.createJournal({ title: "Second" });
  session.queuePrototypeText(fields("belongs to first"));
  const switching = session.open(other.journal.id);
  await until(() => started);
  assert.equal(session.getSnapshot().journalId, originalId);
  gate.resolve(); await switching;
  assert.equal(session.getSnapshot().journalId, other.journal.id);
  assert.deepEqual(session.getPrototypeText(), fields(""));
  assert.equal((await context.repo.loadJournal(originalId)).document.prototypeText.leftRaw, "belongs to first");
  assert.deepEqual(clone(context.model.toPrototypeText((await context.repo.loadJournal(other.journal.id)).document)), fields(""));
});

test("out-of-order journal loads hydrate only the latest requested journal", async (t) => {
  const context = await fixture(t), a = deferred(), b = deferred();
  const first = await context.repo.createJournal({ title: "A" });
  const second = await context.repo.createJournal({ title: "B" });
  let aStarted = false, bStarted = false;
  const hydrated = [];
  const repo = { ...context.repo, async loadJournal(id) {
    if (id === first.journal.id) { aStarted = true; await a.promise; }
    if (id === second.journal.id) { bStarted = true; await b.promise; }
    return context.repo.loadJournal(id);
  } };
  const session = createSession(t, context, { repository: repo, onHydrate: (_, state) => hydrated.push(state.journalId) });
  await session.initialize();
  const requestA = session.open(first.journal.id); await until(() => aStarted);
  const requestB = session.open(second.journal.id); await until(() => bStarted);
  b.resolve(); await requestB;
  a.resolve(); await requestA;
  assert.equal(session.getSnapshot().journalId, second.journal.id);
  assert.equal(hydrated.includes(first.journal.id), false);
});

test("load errors do not hydrate an empty editor and can be retried", async (t) => {
  const context = await fixture(t);
  const pair = await context.repo.ensureDefault({ title: "Dnevnik" });
  await context.repo.saveDocument(pair.journal.id, context.model.withPrototypeText(pair.document, fields("stored text")), { expectedRevision: 0 });
  let fail = true, hydrates = 0;
  const repo = { ...context.repo, async initialize() {
    if (fail) throw Object.assign(new Error("recovery"), { code: "DATA_RECOVERY_REQUIRED" });
    return context.repo.initialize();
  } };
  const session = createSession(t, context, { repository: repo, onHydrate: () => hydrates++ });
  await assert.rejects(session.initialize(), { code: "DATA_RECOVERY_REQUIRED" });
  assert.equal(session.getSnapshot().ready, false);
  assert.equal(hydrates, 0);
  assert.throws(() => session.queuePrototypeText(fields("")), { code: "JOURNAL_SESSION_NOT_READY" });
  fail = false; await session.retry();
  assert.equal(hydrates, 1);
  assert.deepEqual(session.getPrototypeText(), fields("stored text"));
});
