"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fflate = require("fflate");
const { runtime, fixture, options, clone } = require("../journal/journal-test-helpers.js");

test("Journal additive v1 to v2 upgrade preserves every historical store and repeated open is idempotent", async (t) => {
  const context = runtime(); t.after(context.close);
  const idb = context.root.MentorIndexedDB;
  assert.equal(idb.SchemaV1.structuralVersion, 1);
  assert.equal(idb.SchemaV1.storeNames.length, 13);
  const legacy = context.createDatabase(idb.SchemaV1); await legacy.open();
  const records = {};
  for (const store of idb.SchemaV1.storeNames) {
    const key = ["meta", "legacyBackups", "settings", "cache"].includes(store) ? "key" : "id";
    records[store] = { [key]: `${store}-old`, value: { text: "stari podaci\n✨", nested: [1, 2] } };
    await legacy.table(store).put(records[store]);
  }
  legacy.close();
  const upgraded = context.createDatabase(); await upgraded.open();
  assert.equal(upgraded.verno, 2);
  assert.equal(upgraded.tables.length, 15);
  for (const store of idb.SchemaV1.storeNames) assert.deepEqual(await upgraded.table(store).toArray(), [records[store]]);
  assert.equal(await upgraded.table("journals").count(), 0);
  assert.equal(await upgraded.table("journalDocuments").count(), 0);
  upgraded.close();
  const reopened = context.createDatabase(); await reopened.open();
  for (const store of idb.SchemaV1.storeNames) assert.deepEqual(await reopened.table(store).toArray(), [records[store]]);
});

test("Production storage startup migrates legacy domains on current schema, registers Journal lazily and keeps native domain out of cutover", async (t) => {
  const context = runtime({ mentor_language: "sr", mentor_brainstorming_ideas: JSON.stringify([{ id: "idea-real", title: "Existing idea", research: {} }]) });
  t.after(() => { context.root.MentorData?.database?.close(); context.close(); });
  context.load("js/data/index.js");
  context.load("js/data/bootstrap/data-bootstrap.js");
  await context.root.MentorData.coreReadyPromise;
  const data = context.root.MentorData, idb = context.root.MentorIndexedDB;
  assert.equal(data.database.verno, 2);
  assert.equal(data.database.tables.length, 15);
  assert.equal(data.adapterSelection.journal, "indexeddb");
  assert.equal(data.repositories.journal.isReady(), false);
  assert.equal(await data.database.table("journals").count(), 0);
  await context.root.MentorFeatureHydration.initializeFeature("journal");
  assert.equal(data.repositories.journal.isReady(), true);
  await data.repositories.journal.ensureDefault({ title: "Dnevnik" });
  const cutover = await data.database.table("meta").get(idb.LegacyToIndexedDbService.constants.CUTOVER_KEYS.global);
  assert.equal(cutover.domains.journal, undefined);
  const backup = await idb.IndexedDbBackupService.createCompleteBackup(data.database, options);
  assert.equal(backup.manifest.database.structuralVersion, 2);
  assert.equal(backup.manifest.indexeddb.storeNames.length, 15);
  const again = await idb.LegacyToIndexedDbService.migrate({ database: data.database, storage: context.root.localStorage, legacyIndexedDB: context.root.indexedDB, ...options });
  assert.ok(again);
  assert.equal(await data.database.table("journals").count(), 1);
});

test("Default creation is idempotent across repositories and documents stay isolated after exact prototype roundtrip", async (t) => {
  const { root, database, repo, model } = await fixture(t);
  const otherRepo = root.MentorJournalData.createRepository(database); await otherRepo.initialize();
  const [first, concurrent] = await Promise.all([repo.ensureDefault({ title: "Moj dnevnik" }), otherRepo.ensureDefault({ title: "Other title" })]);
  assert.equal(first.journal.id, concurrent.journal.id);
  assert.equal(await database.table("journals").count(), 1);
  const second = await repo.createJournal({ title: "Drugi dnevnik" });
  const raw = { leftRaw: "  Прва\r\n\n✨ e\u0301\t  ", rightRaw: "\nDruga\n\n  bez trim-a <b>tekst</b>\n" };
  const prepared = model.withPrototypeText(first.document, raw);
  const saved = await repo.saveDocument(first.journal.id, prepared, { expectedRevision: 0 });
  assert.equal(saved.revision, 1);
  assert.deepEqual(clone(model.toPrototypeText(saved)), raw);
  const changed = model.withPrototypeText(saved, { leftRaw: raw.leftRaw + "novo", rightRaw: raw.rightRaw });
  assert.deepEqual(clone(changed.flow.map((node) => node.id)), clone(saved.flow.map((node) => node.id)));
  const freshRepo = root.MentorJournalData.createRepository(database); await freshRepo.initialize();
  const loaded = await freshRepo.loadJournal(first.journal.id);
  assert.deepEqual(clone(model.toPrototypeText(loaded.document)), raw);
  assert.deepEqual(clone((await freshRepo.loadJournal(second.journal.id)).document.flow), []);
  assert.equal((await freshRepo.ensureDefault({ title: "Renamed?" })).journal.title, first.journal.title);
  assert.equal((await database.table("journals").get(first.journal.id)).updatedAt, saved.updatedAt);
});

test("Stale revisions and foreign ownership reject without replacing any journal", async (t) => {
  const { root, database, repo, model } = await fixture(t);
  const first = await repo.ensureDefault({ title: "Dnevnik" });
  const second = await repo.createJournal({ title: "Other" });
  const staleRepo = root.MentorJournalData.createRepository(database); await staleRepo.initialize();
  const draft = model.withPrototypeText(first.document, { leftRaw: "durable", rightRaw: "" });
  await repo.saveDocument(first.journal.id, draft, { expectedRevision: 0 });
  await assert.rejects(staleRepo.saveDocument(first.journal.id, draft, { expectedRevision: 0 }), { code: "JOURNAL_REVISION_CONFLICT" });
  await assert.rejects(repo.saveDocument(second.journal.id, draft, { expectedRevision: 0 }), { code: "JOURNAL_OWNERSHIP_MISMATCH" });
  await assert.rejects(repo.saveDocument(first.journal.id, draft), { code: "JOURNAL_EXPECTED_REVISION_REQUIRED" });
  const forged = clone(draft); forged.journalId = second.journal.id;
  await assert.rejects(repo.saveDocument(second.journal.id, forged, { expectedRevision: 0 }), { code: "JOURNAL_OWNERSHIP_MISMATCH" });
  assert.equal(model.toPrototypeText((await repo.loadJournal(first.journal.id)).document).leftRaw, "durable");
  assert.deepEqual(clone((await repo.loadJournal(second.journal.id)).document.flow), []);
});

test("Failed metadata write rolls document and snapshot back, then retry saves both atomically", async (t) => {
  const { database, repo, model } = await fixture(t);
  const pair = await repo.ensureDefault({ title: "Dnevnik" });
  const original = repo.getSnapshot();
  const target = database.table("journals"), put = target.put;
  target.put = () => Promise.reject(Object.assign(new Error("Quota exceeded"), { name: "QuotaExceededError" }));
  const draft = model.withPrototypeText(pair.document, { leftRaw: "keep draft", rightRaw: "also keep" });
  await assert.rejects(repo.saveDocument(pair.journal.id, draft, { expectedRevision: 0 }), { name: "QuotaExceededError" });
  target.put = put;
  assert.deepEqual(clone(repo.getSnapshot()), clone(original));
  assert.deepEqual(await database.table("journalDocuments").get(pair.document.id), clone(pair.document));
  assert.equal(model.toPrototypeText(draft).leftRaw, "keep draft");
  const saved = await repo.saveDocument(pair.journal.id, draft, { expectedRevision: 0 });
  assert.equal(saved.revision, 1);
  assert.equal((await database.table("journals").get(pair.journal.id)).updatedAt, saved.updatedAt);
});

test("Invalid stored Journal enters recovery without creating a default or erasing the invalid source", async (t) => {
  const { root, database, repo } = await fixture(t);
  const pair = await repo.ensureDefault({ title: "Dnevnik" });
  const invalid = { ...pair.document, revision: -1 };
  await database.table("journalDocuments").put(invalid);
  const fresh = root.MentorJournalData.createRepository(database);
  await assert.rejects(fresh.initialize(), { code: "DATA_RECOVERY_REQUIRED" });
  assert.equal(fresh.getState(), "recoveryRequired");
  await assert.rejects(fresh.ensureDefault({ title: "replacement" }), { code: "REPOSITORY_NOT_READY" });
  assert.deepEqual(await database.table("journalDocuments").get(pair.document.id), clone(invalid));
  assert.equal(await database.table("journals").count(), 1);
});

test("Failed hydration cannot activate an empty Journal fallback and initialization can be retried", async (t) => {
  const { root, database } = await fixture(t);
  const table = database.table("journalDocuments"), original = table.toArray;
  table.toArray = () => Promise.reject(new Error("Storage read failed"));
  const fresh = root.MentorJournalData.createRepository(database);
  await assert.rejects(fresh.initialize(), /Storage read failed/);
  assert.equal(fresh.isReady(), false);
  await assert.rejects(fresh.ensureDefault({ title: "must not create" }), { code: "REPOSITORY_NOT_READY" });
  assert.throws(() => fresh.getSnapshot(), { code: "REPOSITORY_NOT_READY" });
  assert.equal(await database.table("journals").count(), 0);
  table.toArray = original;
  await fresh.initialize();
  const pair = await fresh.ensureDefault({ title: "successful retry" });
  assert.equal(pair.journal.title, "successful retry");
});

test("Prototype adapter refuses ambiguous canonical conversion and validates stable object anchors and ownership", async (t) => {
  const { repo, model } = await fixture(t);
  const pair = await repo.ensureDefault({ title: "Dnevnik" });
  const canonical = clone(pair.document);
  canonical.flow = [{ id: "paragraph-one", type: "paragraph", text: "existing", marks: ["bold"] }];
  assert.throws(() => model.withPrototypeText(canonical, { leftRaw: "replacement", rightRaw: "" }), { code: "JOURNAL_PROJECTION_UNAVAILABLE" });
  assert.throws(() => model.toPrototypeText(canonical), { code: "JOURNAL_PROJECTION_UNAVAILABLE" });
  const withObject = clone(canonical);
  withObject.positionedObjects = [{ id: "object-one", journalId: pair.journal.id, type: "image", mediaId: "media-one", anchor: { nodeId: "paragraph-one", offset: 2, affinity: "after" }, layoutMode: "free", rect: { x: 0.1, y: 0.1, width: 0.3, height: 0.3 }, zIndex: 1, locked: false, aspectRatioLocked: true }];
  assert.doesNotThrow(() => model.validateDocument(withObject));
  assert.throws(() => model.validateStores({ journals: [pair.journal], journalDocuments: [withObject], media: [{ id: "media-one", entityType: "journal", entityId: "foreign" }] }), { code: "JOURNAL_DATA_INVALID" });
  withObject.positionedObjects[0].anchor.nodeId = "deleted-node";
  assert.throws(() => model.validateDocument(withObject), { code: "JOURNAL_DATA_INVALID" });
  const captured = model.withPrototypeText(pair.document, { leftRaw: "existing", rightRaw: "" });
  captured.flow.push({ id: "additional", type: "paragraph", text: "must not disappear" });
  assert.throws(() => model.toPrototypeText(captured), { code: "JOURNAL_PROJECTION_UNAVAILABLE" });
  assert.throws(() => model.withPrototypeText(captured, { leftRaw: "edit", rightRaw: "" }), { code: "JOURNAL_PROJECTION_UNAVAILABLE" });
  const binary = clone(pair.document); binary.embeddedAsset = new Blob(["binary"]);
  await assert.rejects(repo.saveDocument(pair.journal.id, binary, { expectedRevision: 0 }), { code: "JOURNAL_DATA_INVALID" });
});

async function rewriteArchive(bytes, mutate) {
  const files = fflate.unzipSync(bytes);
  const manifest = JSON.parse(fflate.strFromU8(files["manifest.json"]));
  await mutate(manifest, files);
  files["manifest.json"] = fflate.strToU8(JSON.stringify(manifest));
  return fflate.zipSync(files);
}
test("v2 backup and coordinated restore preserve exact Journal text and Blob media, invalid schemas are rejected before writes", async (t) => {
  const { root, database, repo, model, idb } = await fixture(t);
  const pair = await repo.ensureDefault({ title: "Dnevnik" });
  const raw = { leftRaw: "  Čuvaj\r\n✨\n", rightRaw: "\n Drugi deo\t  " };
  await repo.saveDocument(pair.journal.id, model.withPrototypeText(pair.document, raw), { expectedRevision: 0 });
  const media = { id: "journal-media", entityType: "journal", entityId: pair.journal.id, blob: new Blob(["media bytes"], { type: "image/png" }) };
  await database.table("media").put(media);
  const artifact = await idb.IndexedDbBackupService.createCompleteBackup(database, options);
  const archive = await idb.IndexedDbBackupService.validateArchive(artifact.bytes, options);
  assert.equal(archive.manifest.database.structuralVersion, 2);
  assert.deepEqual(clone(model.toPrototypeText(archive.stores.journalDocuments[0])), raw);
  assert.equal(await archive.stores.media[0].blob.text(), "media bytes");
  const second = await repo.createJournal({ title: "Created later" });
  const restored = await idb.IndexedDbRestoreService.restore(database, artifact.bytes, options);
  assert.equal(restored.parity.valid, true);
  assert.ok(restored.preActionBackup.bytes.length);
  assert.equal(await database.table("journals").get(second.journal.id), undefined);
  assert.deepEqual(clone(model.toPrototypeText(await database.table("journalDocuments").get(pair.document.id))), raw);
  await assert.rejects(repo.saveDocument(pair.journal.id, pair.document, { expectedRevision: 1 }), { code: "INDEXEDDB_EPOCH_MISMATCH" });
  for (const mutate of [
    async (manifest) => { manifest.database.structuralVersion = 99; },
    async (manifest) => { manifest.database.dataVersion = 99; },
    async (manifest) => { manifest.indexeddb.storeNames = manifest.indexeddb.storeNames.filter((name) => name !== "journals"); },
    async (manifest, files) => { delete files["data/journalDocuments.json"]; },
    async (manifest, files) => { files["data/journals.json"] = fflate.strToU8("corrupted"); },
    async (manifest, files) => {
      const document = JSON.parse(fflate.strFromU8(files["data/journalDocuments.json"]));
      document.records[0].journalId = "foreign-journal";
      const bytes = fflate.strToU8(JSON.stringify(document));
      files["data/journalDocuments.json"] = bytes;
      const checksum = await root.MentorDataPhase0.BackupChecksumService.sha256(bytes, options.cryptoApi);
      const entry = manifest.entries.find((item) => item.path === "data/journalDocuments.json");
      entry.sha256 = checksum.hex; entry.byteSize = checksum.byteSize;
      manifest.domains.journalDocuments.checksum = checksum.hex;
      manifest.indexeddb.storeParity.journalDocuments.checksum = checksum.hex;
    }
  ]) {
    const before = await idb.IndexedDbBackupService.captureSnapshot(database);
    const invalid = await rewriteArchive(artifact.bytes, mutate);
    await assert.rejects(idb.IndexedDbRestoreService.restore(database, invalid, options));
    assert.equal((await idb.IndexedDbBackupService.compareStores(before, await idb.IndexedDbBackupService.captureSnapshot(database), options)).valid, true);
  }
});

test("Failure during full transactional replacement rolls Journal and all other domains back", async (t) => {
  const { database, repo, model, idb } = await fixture(t);
  const pair = await repo.ensureDefault({ title: "Dnevnik" });
  await repo.saveDocument(pair.journal.id, model.withPrototypeText(pair.document, { leftRaw: "must survive rollback", rightRaw: "" }), { expectedRevision: 0 });
  await database.table("ideas").put({ id: "idea-preserved", title: "also preserved" });
  const before = await idb.IndexedDbBackupService.captureSnapshot(database);
  const target = structuredClone(before);
  target.ideas = [];
  const table = database.table("journalDocuments"), original = table.bulkPut;
  table.bulkPut = () => Promise.reject(new Error("injected restore failure"));
  await assert.rejects(idb.IndexedDbRestoreService.transactionalReplace(database, target, options), /injected restore failure/);
  table.bulkPut = original;
  const after = await idb.IndexedDbBackupService.captureSnapshot(database);
  assert.equal((await idb.IndexedDbBackupService.compareStores(before, after, options)).valid, true);
});

test("Complete historical v1 backup validates first, normalizes empty Journal stores and retains pre-restore Journal backup", async (t) => {
  const context = runtime(); t.after(context.close);
  const idb = context.root.MentorIndexedDB;
  const legacy = context.createDatabase(idb.SchemaV1); await legacy.open();
  await legacy.table("ideas").put({ id: "historic-idea", title: "Keep historical data" });
  const oldBackup = await idb.IndexedDbBackupService.createCompleteBackup(legacy, options);
  assert.equal(oldBackup.manifest.database.structuralVersion, 1);
  assert.equal(oldBackup.manifest.indexeddb.storeNames.length, 13);
  legacy.close();
  const database = context.createDatabase(); await database.open();
  const repo = context.root.MentorJournalData.createRepository(database); await repo.initialize();
  const current = await repo.ensureDefault({ title: "New journal" });
  const oldArchive = await idb.IndexedDbBackupService.validateArchive(oldBackup.bytes, options);
  assert.deepEqual(clone(oldArchive.stores.journals), []);
  assert.deepEqual(clone(oldArchive.stores.journalDocuments), []);
  assert.equal(oldArchive.parity.sourceStructuralVersion, 1);
  const result = await idb.IndexedDbRestoreService.restore(database, oldBackup.bytes, options);
  assert.equal(await database.table("journals").count(), 0);
  assert.equal((await database.table("ideas").get("historic-idea")).title, "Keep historical data");
  const safety = await idb.IndexedDbBackupService.validateArchive(result.preActionBackup.bytes, options);
  assert.equal(safety.stores.journals[0].id, current.journal.id);
  const incompleteOld = await rewriteArchive(oldBackup.bytes, async (manifest, files) => { delete files["data/goals.json"]; });
  await assert.rejects(idb.IndexedDbBackupService.validateArchive(incompleteOld, options));
});

test("Journal mutation obeys freeze and reset clears native stores while keeping them in the mandatory safety backup", async (t) => {
  const { root, database, repo, model, idb } = await fixture(t);
  const pair = await repo.ensureDefault({ title: "Dnevnik" });
  const draft = model.withPrototypeText(pair.document, { leftRaw: "before reset", rightRaw: "saved" });
  await repo.saveDocument(pair.journal.id, draft, { expectedRevision: 0 });
  await idb.MutationFreezeService.withFreeze("test-backup", async () => {
    await assert.rejects(repo.saveDocument(pair.journal.id, draft, { expectedRevision: 1 }), { code: "INDEXEDDB_MUTATIONS_FROZEN" });
  });
  root.MentorData = { database, repositorySelectionPromise: Promise.resolve() };
  const result = await root.MentorIndexedDbAdmin.resetDatabase({ ...options, confirmationToken: "RESET_INDEXEDDB", explicitlyAllowDestructiveReset: true, confirmPreActionBackup: async () => true, reload: false });
  assert.equal(result.status, "reset");
  assert.equal(await database.table("journals").count(), 0);
  assert.equal(await database.table("journalDocuments").count(), 0);
  const safety = await idb.IndexedDbBackupService.validateArchive(result.preActionBackup.bytes, options);
  assert.equal(model.toPrototypeText(safety.stores.journalDocuments[0]).leftRaw, "before reset");
  await assert.rejects(repo.ensureDefault({ title: "stale" }), { code: "INDEXEDDB_EPOCH_MISMATCH" });
});
