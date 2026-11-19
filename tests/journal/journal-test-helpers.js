"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const Dexie = require("dexie");
const fflate = require("fflate");
const { IDBFactory, IDBKeyRange } = require("fake-indexeddb");
const ROOT = path.resolve(__dirname, "../..");
const clone = (value) => JSON.parse(JSON.stringify(value));
const options = { fflate, cryptoApi: webcrypto };

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}
function locks() {
  let tail = Promise.resolve();
  return { request(name, config, callback) {
    const task = tail.then(() => callback({ name, mode: config.mode }));
    tail = task.catch(() => {});
    return task;
  } };
}
function runtime(initialStorage = {}) {
  const indexedDB = new IDBFactory();
  const root = vm.createContext({
    console, Dexie, fflate, indexedDB, IDBKeyRange, crypto: webcrypto,
    TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Blob, Date, Map, Set, RegExp,
    structuredClone, setTimeout, clearTimeout, CustomEvent,
    navigator: { locks: locks() }, localStorage: memoryStorage(initialStorage),
    dispatchEvent() {}, addEventListener() {}, BroadcastChannel: undefined
  });
  root.window = root;
  const load = (relative) => vm.runInContext(fs.readFileSync(path.join(ROOT, relative), "utf8"), root, { filename: relative });
  const scripts = [...fs.readFileSync(path.join(ROOT, "index.html"), "utf8").matchAll(/<script src="([^"?]+)(?:\?[^"]*)?"/g)]
    .map((match) => match[1])
    .filter((script) => script.startsWith("js/data/") || script.startsWith("js/journal/data/"))
    .filter((script) => !["js/data/index.js", "js/data/bootstrap/data-bootstrap.js", "js/data/compatibility/mentor-storage.facade.js"].includes(script));
  scripts.forEach(load);
  const databases = [];
  const createDatabase = (schema) => {
    const database = root.MentorIndexedDB.createDatabase({ Dexie, indexedDB, IDBKeyRange, ...(schema ? { schema } : {}) });
    databases.push(database);
    return database;
  };
  return { root, load, createDatabase, close: () => databases.forEach((database) => database.close()) };
}
async function fixture(t) {
  const value = runtime(); t?.after(value.close);
  const database = value.createDatabase(); await database.open();
  const repo = value.root.MentorJournalData.createRepository(database);
  await repo.initialize();
  return { ...value, database, repo, model: value.root.MentorJournalData.Model, idb: value.root.MentorIndexedDB };
}
module.exports = { runtime, fixture, options, clone };
