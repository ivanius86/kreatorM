"use strict";
// State, loading and paint verification only; physical animation stays with the user.
const test = require("node:test"), assert = require("node:assert/strict");
const { uiFixture } = require("./rich-ui-helpers");

test("book blends only closed/open images continuously and reverses with stable editor and safe closing", async (t) => {
  const loaded = [], paints = [];
  const context = { globalAlpha: 1,
    clearRect() { paints.push([]); },
    drawImage(frame) { paints.at(-1).push({ src: frame.src, alpha: this.globalAlpha }); }
  };
  const ui = await uiFixture(t, { reducedMotion: false, setupMedia(w) {
    const Image = w.Image;
    w.Image = class extends Image { set src(url) { loaded.push(url); super.src = url; } get src() { return super.src; } };
    w.HTMLCanvasElement.prototype.getContext = () => context;
  } });
  assert.deepEqual(loaded.map((url) => url.split("/").at(-1)), ["closed.png", "open-leather-gold.png"]);
  assert.equal(ui.q(".journal-book-motion"), null);
  const editor = ui.editor.dom, doc = ui.editor.state.doc, stage = ui.q(".journal-book-stage"), surface = ui.q(".journal-book-editor"), clasp = ui.q('[data-journal-action="close"]');
  assert.equal(clasp.hidden, true);
  const footer = ui.q('[data-panel="journal-legacy-controls"]');
  assert.equal(footer.hidden, true); assert.equal(footer.hasAttribute("inert"), true);
  assert.equal(ui.window.getComputedStyle(footer).display, "none");
  assert.equal(ui.q('[data-panel="journal-recovery-actions"]').hidden, true);
  assert.equal(surface.hidden, true);
  ui.action("open"); assert.equal(ui.api.getSnapshot().state, "opening");
  assert.equal(clasp.hidden, true);
  assert.equal(surface.hidden, false); assert.equal(surface.inert, true);
  assert.equal(surface.getAttribute("aria-hidden"), "true");
  await ui.until(() => paints.some((frame) => frame.length === 2));
  const mixed = paints.find((frame) => frame.length === 2);
  assert.ok(mixed.every((frame) => frame.alpha > 0 && frame.alpha < 1));
  assert.ok(Math.abs(mixed[0].alpha + mixed[1].alpha - 1) < 1e-10);
  assert.equal(context.globalAlpha, 1);
  assert.equal(Number(surface.style.opacity), 0, "text must stay invisible while its columns are still resizing");
  assert.equal(parseFloat(stage.style.getPropertyValue("--journal-book-transition-duration")), 120);
  await ui.until(() => Number(surface.style.opacity) > 0);
  assert.equal(ui.api.getSnapshot().state, "opening");
  assert.ok(Number(surface.style.opacity) < 1, "the complete content fades in before the short transition ends");
  assert.equal(ui.api.getSnapshot().mode, "closed"); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  assert.equal(ui.q(".journal-rich-content").getAttribute("contenteditable"), "false");
  ui.action("toggle"); assert.equal(ui.api.getSnapshot().state, "closing");
  assert.ok(parseFloat(stage.style.getPropertyValue("--journal-book-transition-duration")) < 200);
  await ui.until(() => ui.api.getSnapshot().state === "closed");
  assert.equal(ui.window.document.activeElement, ui.q(".journal-book-cover"));
  assert.equal(ui.editor.dom, editor); assert.equal(ui.editor.state.doc, doc);
  assert.equal(ui.api.getSnapshot().persistence.dirty, false);
  assert.equal(surface.hidden, true); assert.equal(Number(surface.style.opacity), 0);
  ui.action("open"); await ui.until(() => ui.api.getSnapshot().state === "open");
  assert.equal(clasp.hidden, false); assert.equal(clasp.disabled, false);
  assert.equal(footer.hidden, true); assert.equal(ui.window.document.activeElement, ui.q('[data-journal-action="pen-cover"]'));
  assert.equal(ui.q('[data-journal-shell-action="navigation"]').hidden, false);
  assert.equal(clasp.getAttribute("aria-label"), "Zatvori knjigu");
  assert.equal(ui.q("#journalClaspTip").textContent, "Zatvori knjigu");
  ui.language("en"); assert.equal(clasp.getAttribute("aria-label"), "Close book");
  assert.equal(ui.q("#journalClaspTip").textContent, "Close book");
  assert.equal(clasp.hasAttribute("title"), false);
  assert.equal(surface.inert, false); assert.equal(surface.getAttribute("aria-hidden"), "false"); assert.equal(Number(surface.style.opacity), 1);
  assert.equal(paints.at(-1).length, 1); assert.ok(paints.at(-1)[0].src.endsWith("open-leather-gold.png"));
  assert.equal(paints.at(-1)[0].alpha, 1);
  assert.ok(["", "none"].includes(ui.window.getComputedStyle(ui.q("canvas")).filter));
  ui.action("edit"); ui.input("A saved soft close"); ui.action("close");
  assert.equal(ui.api.getSnapshot().state, "closing"); assert.equal(ui.api.getSnapshot().mode, "closed");
  assert.equal(clasp.hidden, true);
  assert.equal(surface.hidden, false); assert.equal(surface.inert, true);
  assert.equal(Number(surface.style.opacity), 1, "content must start closing alongside the page instead of vanishing first");
  assert.ok(parseFloat(stage.style.getPropertyValue("--journal-book-size-delay")) > 0, "closing must fade content before narrowing its columns");
  await ui.until(() => ui.api.getSnapshot().state === "closed" && ui.api.getSnapshot().persistence.status === "saved");
  assert.equal(paints.at(-1).length, 1); assert.ok(paints.at(-1)[0].src.endsWith("closed.png"));
  assert.equal(paints.at(-1)[0].alpha, 1); assert.equal(context.globalAlpha, 1);
  assert.equal(surface.hidden, true); assert.equal(Number(surface.style.opacity), 0);
  assert.equal((await ui.stored()).document.flow[0].content[0].text, "A saved soft close");
  assert.equal(ui.editor.dom, editor);
});

test("missing endpoint stays fully opaque and uses immediate fallback without changing the document", async (t) => {
  const alphas = [];
  const ui = await uiFixture(t, { reducedMotion: false, setupMedia(w) {
    w.Image = class {
      constructor() { this.naturalWidth = 1536; this.naturalHeight = 1024; }
      set src(url) { this.url = url; queueMicrotask(() => url.endsWith("open-leather-gold.png") ? this.onerror?.() : this.onload?.()); }
      get src() { return this.url; }
      async decode() {}
    };
    w.HTMLCanvasElement.prototype.getContext = () => ({ globalAlpha: 1, clearRect() {}, drawImage() { alphas.push(this.globalAlpha); } });
  } });
  const doc = ui.editor.state.doc;
  assert.equal(ui.api.getSnapshot().framesAvailable, false);
  ui.action("open"); assert.equal(ui.api.getSnapshot().state, "open");
  ui.action("toggle"); assert.equal(ui.api.getSnapshot().state, "closed");
  assert.ok(alphas.length > 0); assert.ok(alphas.every((alpha) => alpha === 1));
  assert.equal(ui.editor.state.doc, doc); assert.equal(ui.api.getSnapshot().persistence.dirty, false);
});

test("canvas-free fallback still renders the correct endpoint without animation", async (t) => {
  const ui = await uiFixture(t, { reducedMotion: false, setupMedia(w) { w.HTMLCanvasElement.prototype.getContext = () => null; } });
  const image = ui.q(".journal-book-static");
  assert.equal(image.hidden, false); assert.ok(image.src.endsWith("closed.png"));
  ui.action("open"); assert.equal(ui.api.getSnapshot().state, "open");
  assert.ok(image.src.endsWith("open-leather-gold.png"));
  ui.action("toggle"); assert.equal(ui.api.getSnapshot().state, "closed"); assert.ok(image.src.endsWith("closed.png"));
});
