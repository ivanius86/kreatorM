"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const ViewState = require("../../js/journal/services/journal-view-state.js");
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const opened = (options) => {
  const view = new ViewState(options);
  view.syncAnimation({ state: "open" });
  return view;
};

test("closed and opening never allow editing; an open endpoint enters Reading", () => {
  const view = new ViewState();
  assert.equal(view.getSnapshot().mode, "closed");
  assert.equal(view.edit(), false);
  view.syncAnimation({ state: "opening" });
  assert.equal(view.getSnapshot().opening, true);
  assert.equal(view.getSnapshot().canWrite, false);
  assert.equal(view.edit(), false);
  view.syncAnimation({ state: "open" });
  assert.equal(view.getSnapshot().mode, "reading");
  assert.equal(view.getSnapshot().canWrite, false);
});

test("readiness guards editing and repeated open updates preserve Editor", () => {
  let ready = false;
  const changes = [];
  const view = opened({ isReady: () => ready, onChange: (state) => changes.push(state.mode) });
  assert.equal(view.edit(), false);
  ready = true;
  assert.equal(view.edit(), true);
  view.syncAnimation({ state: "open", framesAvailable: false, reducedMotion: true });
  assert.equal(view.getSnapshot().mode, "editor");
  assert.equal(view.getSnapshot().canWrite, true);
  assert.deepEqual(changes, ["reading", "editor"]);
});

test("Done coalesces repeated requests and reaches Reading only after flush succeeds", async () => {
  const gate = deferred(); let calls = 0;
  const view = opened({ flush: () => { calls++; return gate.promise; } });
  view.edit();
  const first = view.exitEditor(), second = view.exitEditor();
  assert.equal(first, second);
  assert.equal(view.getSnapshot().mode, "editor");
  assert.equal(view.getSnapshot().pendingExit, true);
  assert.equal(view.getSnapshot().canWrite, false);
  await Promise.resolve(); assert.equal(calls, 1);
  gate.resolve();
  assert.equal(await first, true);
  assert.equal(view.getSnapshot().mode, "reading");
});

test("failed flush keeps Editor available and a later Done can retry", async () => {
  let fail = true;
  const view = opened({ flush: () => fail ? Promise.reject(Object.assign(new Error("quota"), { name: "QuotaExceededError" })) : Promise.resolve() });
  view.edit();
  assert.equal(await view.exitEditor(), false);
  assert.equal(view.getSnapshot().mode, "editor");
  assert.equal(view.getSnapshot().pendingExit, false);
  assert.equal(view.getSnapshot().canWrite, true);
  assert.equal(view.getSnapshot().errorCode, "QuotaExceededError");
  fail = false;
  assert.equal(await view.exitEditor(), true);
  assert.equal(view.getSnapshot().mode, "reading");
});

test("close/reopen and a newer edit intent invalidate late Done completions", async () => {
  const gate = deferred(), view = opened({ flush: () => gate.promise });
  view.edit();
  const older = view.exitEditor();
  view.close();
  assert.equal(view.getSnapshot().mode, "closed");
  view.syncAnimation({ state: "open" });
  assert.equal(view.getSnapshot().mode, "reading");
  view.edit();
  gate.resolve();
  assert.equal(await older, false);
  assert.equal(view.getSnapshot().mode, "editor");
  const next = deferred(); view.flush = () => next.promise;
  const cancelled = view.exitEditor();
  view.edit();
  next.resolve();
  assert.equal(await cancelled, false);
  assert.equal(view.getSnapshot().mode, "editor");
});

test("fallback/reduced-motion open and cancelled opening endpoints use the same states", () => {
  const view = new ViewState();
  view.syncAnimation({ state: "open", framesAvailable: false, reducedMotion: true });
  assert.equal(view.getSnapshot().mode, "reading");
  view.close();
  view.syncAnimation({ state: "opening" });
  view.syncAnimation({ state: "closed" });
  assert.equal(view.getSnapshot().mode, "closed");
  view.syncAnimation({ state: "opening" });
  view.syncAnimation({ state: "open" });
  assert.equal(view.getSnapshot().mode, "reading");
});

test("deactivation or destruction cancels a pending mode exit without late callbacks", async () => {
  const gate = deferred(), changes = [];
  const view = opened({ flush: () => gate.promise, onChange: (snapshot) => changes.push(snapshot.mode) });
  view.edit();
  const pending = view.exitEditor();
  view.cancelPendingExit();
  assert.equal(view.getSnapshot().mode, "editor");
  gate.resolve();
  assert.equal(await pending, false);
  const next = deferred(); view.flush = () => next.promise;
  const abandoned = view.exitEditor();
  view.destroy();
  const count = changes.length;
  next.reject(new Error("late failure"));
  assert.equal(await abandoned, false);
  assert.equal(changes.length, count);
});
