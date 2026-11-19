"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { webcrypto } = require("node:crypto");
const { fixture } = require("./journal-test-helpers");
const ROOT = path.resolve(__dirname, "../..");
async function until(predicate) {
  for (let i = 0; i < 300; i++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error("Expected Journal DOM state was not reached.");
}
async function uiFixture(t, options = {}) {
  const context = await fixture(t);
  if (options.seed) await options.seed(context);
  const dom = new JSDOM('<!doctype html><html><body data-active-view="journal"><div id="journalBookPrototype"></div></body></html>', {
    url: "http://localhost/", runScripts: "outside-only", pretendToBeVisual: true
  });
  t.after(() => dom.window.close());
  const w = dom.window, resources = {};
  Object.defineProperty(w.crypto, "subtle", { value: webcrypto.subtle });
  let language = "sr";
  w.MentorJournalData = context.root.MentorJournalData;
  w.MentorData = { repositories: { journal: options.repository ? options.repository(context.repo) : context.repo } };
  if (options.enableRecovery) w.MentorData.database = context.database;
  w.MentorI18n = {
    registerResources(locale, _, value) { resources[locale] = value; },
    t(key, params = {}) { return (resources[language]?.[key.split(".").at(-1)] || key).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name) => String(params[name] ?? "")); }
  };
  w.MentorUIEvents = { isTextEditingEvent: (event) => Boolean(event.target.closest?.("input,textarea,select,[contenteditable]")) };
  w.matchMedia = (query) => ({ matches: query.includes("reduced-motion") ? options.reducedMotion !== false : Boolean(options.mobile), addEventListener() {}, removeEventListener() {} });
  w.__journalResizeCallbacks = [];
  w.ResizeObserver = class { constructor(callback) { w.__journalResizeCallbacks.push(callback); } observe() {} disconnect() {} };
  w.HTMLCanvasElement.prototype.getContext = () => ({ clearRect() {}, drawImage() {} });
  w.HTMLElement.prototype.scrollIntoView = function () { this.__scrollCalls = (this.__scrollCalls || 0) + 1; };
  const rectangle = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 };
  w.Range.prototype.getBoundingClientRect = () => rectangle;
  w.Range.prototype.getClientRects = () => [];
  w.Image = class {
    constructor() { this.naturalWidth = 1536; this.naturalHeight = 1024; }
    set src(value) { this.url = value; queueMicrotask(() => this.onload?.()); }
    get src() { return this.url; }
    async decode() {}
  };
  let objectUrlIndex = 0;
  w.URL.createObjectURL = (blob) => { const url = `blob:journal-test-${++objectUrlIndex}`; options.urls?.created.push({ url, blob }); return url; };
  w.URL.revokeObjectURL = (url) => { options.urls?.revoked.push(url); };
  if (options.decodeImage) w.createImageBitmap = options.decodeImage;
  options.setupMedia?.(w);
  const css = ["book-prototype.css", "editor-shell.css", "rich-editor.css"].map((name) => fs.readFileSync(path.join(ROOT, "js/journal/prototype", name), "utf8")).join("\n");
  const style = w.document.createElement("style"); style.textContent = css; w.document.head.append(style);
  const scriptSource = fs.readFileSync(path.join(ROOT, "lazyLoader.js"), "utf8");
  const section = scriptSource.slice(scriptSource.indexOf("journal: {"), scriptSource.indexOf("calendar: {"));
  const files = [...section.matchAll(/"(js\/[^"]+\.js)"/g)].map((match) => match[1]);
  files.forEach((file) => {
    const exposeBundle = file.endsWith("journal-richtext.bundle.js") ? "\nwindow.MentorJournalRichText = MentorJournalRichText;" : "";
    w.eval(fs.readFileSync(path.join(ROOT, file), "utf8") + exposeBundle + "\n//# sourceURL=" + file);
    if (file.endsWith("journal-richtext.bundle.js")) {
      const NativeView = w.MentorJournalRichText.EditorView;
      w.MentorJournalRichText.EditorView = class extends NativeView {
        constructor(...args) { super(...args); w.__journalTestView = this; }
      };
    }
    if (file.endsWith("journal-rich-editor.js")) {
      const NativeEditor = w.MentorJournalRichEditor;
      w.MentorJournalRichEditor = class extends NativeEditor {
        constructor(...args) { super(...args); w.__journalTestRichEditor = this; }
      };
    }
  });
  const api = w.MentorJournalBookPrototype;
  api.activate(); await until(() => api.getSnapshot().loading === false);
  const q = (selector) => w.document.querySelector(selector);
  const action = (name) => { const button = q('[data-journal-action="' + name + '"]'); button.focus(); button.click(); };
  function select(from, to = from) {
    const editor = w.__journalTestView;
    editor.dispatch(editor.state.tr.setSelection(w.MentorJournalRichText.TextSelection.create(editor.state.doc, from + 1, to + 1)));
    editor.focus();
  }
  async function type(text) {
    const content = q(".journal-rich-content"); content.focus();
    const p = content.querySelector("p") || content.firstElementChild;
    p.textContent = text;
    const range = w.document.createRange(); range.selectNodeContents(p); range.collapse(false);
    w.getSelection().removeAllRanges(); w.getSelection().addRange(range);
    content.dispatchEvent(new w.InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    await until(() => api.getSnapshot().persistence.dirty);
  }
  return { ...context, window: w, dom, api, q, action, type, select, until, editor: w.__journalTestView, richEditor: w.__journalTestRichEditor,
    input(text) {
      const editor = w.__journalTestView;
      editor.focus(); editor.dispatch(editor.state.tr.insertText(text));
    },
    language(value) { language = value; api.renderLanguage(); },
    async openEditor() { action("open"); await until(() => api.getSnapshot().mode === "reading"); action("edit"); },
    async stored() { return context.repo.loadJournal(api.getSnapshot().persistence.journalId); }
  };
}
module.exports = { uiFixture, until, ROOT };
