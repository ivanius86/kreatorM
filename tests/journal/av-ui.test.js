"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers"), av = require("./av-test-helpers"), { deferred } = require("./image-test-helpers");
const clone = (value) => JSON.parse(JSON.stringify(value));
const action = (ui, name) => ui.q(`[data-journal-shell-action="${name}"]`);
function choose(ui, kind) { action(ui, "choose").click(); ui.q(`[data-panel="journal-tool-chooser"] [data-shell-tool="${kind}"]`).click(); }
function files(ui, blob) { Object.defineProperty(ui.q("#journalAVFile"), "files", { configurable: true, value: [blob] }); ui.q("#journalAVFile").dispatchEvent(new ui.window.Event("change", { bubbles: true })); }
const nodes = (ui, type = "journal_audio") => { const all = []; ui.editor.state.doc.descendants((node) => { if (node.type.name === type) all.push(node); }); return all; };
for (const kind of ["audio", "video"]) test(`${kind} imports, plays without saving playback state, captions and reload work`, async (t) => {
  const ui = await uiFixture(t, { setupMedia: av.setupMedia }); await ui.openEditor(); ui.input("Keep"); choose(ui, kind); files(ui, kind === "audio" ? av.wav() : av.video());
  await ui.until(() => nodes(ui, `journal_${kind}`).length === 1); await ui.api.flushSave();
  const player = ui.q(`.journal-flow-av ${kind}`); await ui.until(() => player.hasAttribute("src"));
  const revision = ui.api.getSnapshot().persistence.revision; await player.play(); player.currentTime = .5; player.dispatchEvent(new ui.window.Event("timeupdate"));
  assert.equal(ui.api.getSnapshot().persistence.dirty, false); assert.equal(ui.api.getSnapshot().persistence.revision, revision);
  ui.q(".journal-flow-av > button:not([hidden])").click();
  assert.equal(ui.api.getSnapshot().shell.popover, "element");
  const caption = ui.q("#journalImageCaption"); caption.focus(); caption.value = "Local recording"; caption.dispatchEvent(new ui.window.Event("input", { bubbles: true }));
  ui.language("en"); assert.equal(ui.window.document.activeElement, caption); action(ui, "save-caption").click();
  assert.equal(ui.q(`.journal-flow-av ${kind}`), player); assert.equal(player.currentTime, .5);
  // Native controls cannot invoke the selected-element Delete handler.
  player.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
  assert.equal(nodes(ui, `journal_${kind}`).length, 1);
  await ui.api.flushSave(); ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading"); assert.equal(player.paused, true);
  await player.play(); ui.action("toggle"); assert.equal(player.paused, true);
  const pair = await ui.stored(), records = await ui.database.table("media").toArray();
  const next = await uiFixture(t, { setupMedia: av.setupMedia, async seed(c) { await c.database.table("media").bulkPut(records); await c.database.table("journals").put(clone(pair.journal)); await c.database.table("journalDocuments").put(clone(pair.document)); } });
  next.action("open"); await next.until(() => next.q(`.journal-flow-av ${kind}`).hasAttribute("src"));
  assert.equal(nodes(next, `journal_${kind}`)[0].attrs.caption, "Local recording"); assert.equal(next.api.getSnapshot().persistence.dirty, false);
});
test("recording requires explicit Start, stops tracks for preview, and inserts only on Insert recording", async (t) => {
  let mic;
  const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w); mic = av.microphone(w); } }); await ui.openEditor(); choose(ui, "audio");
  assert.equal(mic.streams.length, 0); action(ui, "record-start").click(); await ui.until(() => mic.recorders.length === 1);
  action(ui, "record-stop").click(); await ui.until(() => !action(ui, "record-insert").hidden);
  assert.equal(mic.streams[0].track.stopped, true); assert.equal(nodes(ui).length, 0); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  action(ui, "record-insert").click(); await ui.until(() => nodes(ui).length === 1); await ui.api.flushSave();
  assert.equal(await ui.database.table("media").count(), 1); assert.equal(nodes(ui)[0].attrs.duration, 1);
});
test("cancelled late microphone permission stops the arriving stream and cannot start a recorder", async (t) => {
  const gate = deferred(); let mic;
  const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w); mic = av.microphone(w, { permission: () => gate.promise }); } });
  await ui.openEditor(); choose(ui, "audio"); action(ui, "record-start").click(); ui.action("toggle");
  const stream = mic.makeStream(); gate.resolve(stream); await ui.until(() => stream.track.stopped);
  assert.equal(mic.recorders.length, 0); assert.equal(nodes(ui).length, 0);
});
test("denied microphone permission leaves import available and changes no document", async (t) => {
  const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w); av.microphone(w, { permission: async () => { throw Object.assign(new Error("denied"), { name: "NotAllowedError" }); } }); } });
  await ui.openEditor(); choose(ui, "audio"); action(ui, "record-start").click();
  await ui.until(() => ui.q('[data-panel="journal-recording-status"]').textContent.includes("nije odobrena"));
  assert.equal(ui.q("#journalAVFile").disabled, false); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});
test("native player Escape and time events are terminal; module exit pauses Reading playback", async (t) => {
  const ui = await uiFixture(t, { setupMedia: av.setupMedia }); await ui.openEditor(); choose(ui, "audio"); files(ui, av.wav()); await ui.until(() => nodes(ui).length === 1);
  ui.action("done-editing"); await ui.until(() => ui.api.getSnapshot().mode === "reading");
  const player = ui.q(".journal-flow-av audio"); await player.play(); player.dispatchEvent(new ui.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(ui.api.getSnapshot().mode, "reading"); await ui.api.deactivate(); assert.equal(player.paused, true);
});
test("late metadata after closing is discarded and probe URLs are released", async (t) => {
  let ready; const urls = { created: [], revoked: [] };
  const ui = await uiFixture(t, { urls, setupMedia(w) { av.setupMedia(w, { onProbe(_element, complete) { ready = complete; } }); } });
  await ui.openEditor(); choose(ui, "audio"); files(ui, av.wav()); await ui.until(() => ready); ui.action("toggle"); ready();
  await ui.until(() => urls.revoked.length === urls.created.length); assert.equal(nodes(ui).length, 0); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});
test("Infinity duration resolution is bounded and approximation is restricted to own recordings", async (t) => {
  const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w, { duration: Infinity }); } });
  const prepare = ui.window.MentorJournalAVPreparer;
  await assert.rejects(prepare.probe(av.wav(), "audio", { isCurrent: () => true, timeoutMs: 5 }), { code: "JOURNAL_AV_DECODE_FAILED" });
  const result = await prepare.probe(av.wav(), "audio", { isCurrent: () => true, timeoutMs: 5, recordedDuration: 2 });
  assert.equal(result.duration, 2); assert.equal(result.durationEstimated, true);
});
test("recorder rejects an oversized final chunk, and stale permission rejection cannot stop a newer recording", async (t) => {
  let mic; const first = deferred(); let count = 0;
  const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w); mic = av.microphone(w, { permission: () => ++count === 1 ? first.promise : Promise.resolve(mic.makeStream()) }); } });
  const Recorder = ui.window.MentorJournalAudioRecorder, recorder = new Recorder();
  const old = recorder.start(() => true); recorder.cancel(); await recorder.start(() => true); const current = mic.streams[0];
  first.reject(new Error("old failure")); await old; assert.equal(current.track.stopped, false);
  mic.recorders[0].ondataavailable({ data: { size: ui.window.MentorJournalData.AVPolicy.LIMITS.maxRecordingBytes + 1 } });
  assert.equal(recorder.snapshot().status, "error"); assert.equal(current.track.stopped, true); recorder.destroy();
});
test("recording final elapsed and metadata duration obey the recording limit, not the longer import limit", async (t) => {
  let mic; const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w); mic = av.microphone(w); } });
  let clock = 0; const recorder = new ui.window.MentorJournalAudioRecorder({ now: () => clock });
  await recorder.start(() => true); clock = 350000; assert.equal(recorder.stop(), false);
  assert.equal(recorder.snapshot().status, "error"); assert.equal(mic.streams[0].track.stopped, true); assert.equal(recorder.preview(), null);
  const prepare = ui.window.MentorJournalAVPreparer.prepare, base = { journalId: "owner", isCurrent: () => true };
  await assert.rejects(prepare(av.wav(), "audio", { ...base, recordedDuration: 350, probe: async () => ({ duration: 350, width: 0, height: 0 }) }), { code: "JOURNAL_RECORDING_LIMIT" });
  await assert.rejects(prepare(av.wav(), "audio", { ...base, recordedDuration: 300, probe: async () => ({ duration: 350, width: 0, height: 0 }) }), { code: "JOURNAL_RECORDING_LIMIT" });
  recorder.destroy();
});
test("recording time limit stops capture to preview without automatic insertion", async (t) => {
  let mic; const ui = await uiFixture(t, { setupMedia(w) { av.setupMedia(w); mic = av.microphone(w); } });
  let clock = 0; const recorder = new ui.window.MentorJournalAudioRecorder({ now: () => clock });
  await recorder.start(() => true); clock = 300000;
  await ui.until(() => recorder.snapshot().status === "preview");
  assert.equal(recorder.snapshot().limit, true); assert.equal(mic.streams[0].track.stopped, true);
  assert.equal(nodes(ui).length, 0); recorder.destroy();
});
