"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const { JSDOM } = require("jsdom");
const { create, responsiveLibrary, closedBookTarget } = require("../../js/journal/services/journal-background");
const tick = () => Promise.resolve();
function fixture(t, { reduced = false, autoLoad = true } = {}) {
  const dom = new JSDOM('<!doctype html><body><main id="book"><input value="unchanged"></main></body>', { pretendToBeVisual: true });
  t.after(() => dom.window.close());
  const win = dom.window, animations = [], atmospheres = [], listeners = new Set();
  const media = { matches: reduced, addEventListener(_type, fn) { listeners.add(fn); }, removeEventListener(_type, fn) { listeners.delete(fn); } };
  win.matchMedia = () => media;
  let image;
  win.Image = class { constructor() { image = this; } set src(value) { this.source = value; if (autoLoad) queueMicrotask(() => this.onload()); } };
  win.HTMLElement.prototype.animate = function (frames, options) {
    let finish, reject;
    const animation = { target: this, frames, options, cancelled: false,
      finished: new Promise((resolve, fail) => { finish = resolve; reject = fail; }),
      finish() { finish(); }, cancel() { this.cancelled = true; reject(new Error("cancelled")); } };
    (this.dataset.panel === "journal-background-scene" ? animations : atmospheres).push(animation); return animation;
  };
  const api = create(win), layer = win.document.querySelector('[data-panel="journal-background"]');
  t.after(() => api.destroy());
  return { win, api, layer, scene: layer.firstElementChild, animations, atmospheres, load: () => image.onload(), fail: () => image.onerror(),
    motion(value) { media.matches = value; listeners.forEach((fn) => fn()); } };
}
test("the entire image and its color wash use identical centered contain fitting without a pane crop", () => {
  const css = fs.readFileSync(path.resolve(__dirname, "../../js/journal/prototype/journal-background.css"), "utf8");
  assert.match(css, /background: var\(--journal-library-image\) center \/ contain no-repeat/);
  assert.match(css, /mask: var\(--journal-library-image\) center \/ contain no-repeat/);
  assert.match(css, /transform-origin: center/);
  assert.doesNotMatch(css, /clip-path|\/ cover/);
});

test("responsive library zoom covers the viewport and provides one semantic tabletop anchor", () => {
  for (const [width, height] of [[1440,900],[1280,720],[1100,900],[1024,768],[820,1180],[730,900],[390,844]]) {
    const geometry = responsiveLibrary(width, height), fit = Math.min(width / 1672, height / 941) * geometry.zoom;
    assert.ok(1672 * fit >= width - 1e-7); assert.ok(941 * fit >= height - 1e-7);
    assert.equal(geometry.tableX, width / 2 + 10);
    assert.equal(geometry.tableY, height / 2 + (620 - 941 / 2) * fit);
    const belowNavbar = responsiveLibrary(width, height, geometry.tableY + 100);
    assert.equal(belowNavbar.tableY, geometry.tableY + 100);
  }
});

test("closed book follows its responsive tabletop through resize, navbar and scroll; desktop and open layout stay untouched", async (t) => {
  const ui = fixture(t), document = ui.win.document;
  const stage = document.createElement("div"), navbar = document.createElement("aside");
  stage.dataset.panel = "journal-book-stage"; stage.dataset.bookState = "closed";
  stage.style.setProperty("--journal-text-size", "17px"); navbar.id = "mentorSidebar";
  document.body.append(stage, navbar);
  let baseTop = 100, bookHeight = 350, navbarBottom = 340;
  stage.getBoundingClientRect = () => ({ top: baseTop + (parseFloat(stage.style.getPropertyValue("--journal-closed-desk-offset-y")) || 0), left: ui.win.innerWidth / 2 - 200 + 22, width: 400, height: bookHeight });
  navbar.getBoundingClientRect = () => ({ bottom: navbarBottom });
  ui.api.setView("journal"); await tick(); await tick(); ui.animations[0].finish(); await tick();
  for (const [width, height] of [[1440,900],[1280,720],[1100,900],[1024,768],[820,1180],[730,900],[390,844]]) {
    ui.win.innerWidth = width; ui.win.innerHeight = height; bookHeight = width <= 1100 ? 180 : 350; baseTop = width <= 760 ? 400 : 100;
    for (const navBottom of [340, 70, 340]) {
      navbarBottom = navBottom; ui.api.syncLayout();
      const gap = () => parseFloat(ui.layer.style.getPropertyValue("--journal-tabletop-y")) - (stage.getBoundingClientRect().top + bookHeight * 685 / 850);
      assert.ok(Math.abs(gap() - 11) < 1e-7);
      const offset = stage.style.getPropertyValue("--journal-closed-desk-offset-y");
      ui.api.syncLayout(); assert.equal(stage.style.getPropertyValue("--journal-closed-desk-offset-y"), offset, "anchor must not feed back its own translation");
      if (width <= 760) assert.ok(stage.getBoundingClientRect().top + bookHeight * 77 / 850 >= navbarBottom + 16 - 1e-7);
      baseTop -= 35; ui.win.dispatchEvent(new ui.win.Event("scroll"));
      await new Promise((resolve) => ui.win.requestAnimationFrame(resolve)); assert.ok(Math.abs(gap() - 11) < 1e-7);
    }
  }
  stage.dataset.bookState = "open"; ui.api.syncLayout();
  assert.equal(stage.style.getPropertyValue("--journal-closed-desk-offset-y"), "");
  assert.equal(stage.style.getPropertyValue("--journal-text-size"), "17px");
  stage.dataset.bookState = "closed"; ui.api.syncLayout();
  ui.win.innerWidth = 1920; ui.win.innerHeight = 1080; ui.api.syncLayout();
  assert.equal(stage.style.getPropertyValue("--journal-closed-desk-offset-y"), "");
  for (const name of ["--journal-library-responsive-zoom", "--journal-library-responsive-x", "--journal-library-responsive-y"]) assert.equal(ui.layer.style.getPropertyValue(name), "");
  assert.equal(document.querySelector('[data-panel="journal-book-stage"]'), stage);
});

test("closing targets the final desk-aligned box before animation, without following transient rectangles or snapping at closed", async (t) => {
  const ui = fixture(t), document = ui.win.document;
  const workspace = document.createElement("div"), stage = document.createElement("div");
  workspace.dataset.panel = "journal-book-workspace"; workspace.dataset.journalLayout = "book";
  workspace.style.setProperty("--journal-workspace-width", "1400px"); workspace.style.setProperty("--journal-workspace-scale", ".7");
  workspace.style.paddingTop = "108px"; workspace.getBoundingClientRect = () => ({ top: 20 });
  stage.dataset.panel = "journal-book-stage"; stage.dataset.bookState = "closing";
  stage.style.setProperty("--journal-book-closed-width", "1100px"); stage.style.setProperty("--journal-book-height-limit", "1000px");
  workspace.append(stage); document.body.append(workspace);
  let actual = { top: 400, width: 1400, height: 900 }, running = true;
  stage.getBoundingClientRect = () => actual;
  stage.getAnimations = () => running ? [{ playState: "running", transitionProperty: "width" }] : [];
  ui.api.setView("journal"); await tick(); await tick();
  const targetOffset = stage.style.getPropertyValue("--journal-closed-desk-offset-y");
  assert.notEqual(targetOffset, "");
  for (const top of [350, 300, 240, 190, 160]) {
    actual = { top, width: top * 2, height: top * 3 }; ui.api.syncLayout();
    assert.equal(stage.style.getPropertyValue("--journal-closed-desk-offset-y"), targetOffset);
  }
  stage.dataset.bookState = "closed"; ui.api.syncLayout();
  assert.equal(stage.style.getPropertyValue("--journal-closed-desk-offset-y"), targetOffset);
  const final = closedBookTarget({ width: 1400, top: 20, scale: .7, direct: false, closedWidth: 1100, heightLimit: 1000, slotTop: 108 });
  actual = { ...final, top: final.top + parseFloat(targetOffset) }; running = false; ui.api.syncLayout();
  assert.equal(stage.style.getPropertyValue("--journal-closed-desk-offset-y"), targetOffset);
  const tableY = parseFloat(ui.layer.style.getPropertyValue("--journal-tabletop-y"));
  assert.ok(Math.abs(tableY - actual.top - actual.height * 685 / 850 - 11) < 1e-7);
  const direct = closedBookTarget({ width: 400, top: 350, scale: 1, direct: true, closedWidth: 1100, heightLimit: 1000, slotTop: 0 });
  assert.equal(direct.width, 400 * .85 * .8);
  assert.equal(direct.height, 400 * .85 * 850 / 1280 * .8);
});
test("fast window transitions reverse their zoom with a subtle blur that clears at both endpoints", async (t) => {
  const ui = fixture(t), book = ui.win.document.querySelector("#book"), input = book.firstElementChild;
  ui.api.setView("journal"); await tick(); await tick();
  assert.equal(ui.api.getSnapshot().phase, "entering");
  const enter = ui.animations[0];
  assert.equal(enter.target, ui.scene); assert.equal(enter.frames[0].transform, "scale(1.32)");
  assert.equal(ui.layer.getAttribute("aria-hidden"), "true"); assert.equal(ui.layer.inert, true);
  ui.api.setView("journal"); assert.equal(ui.animations.length, 1);
  enter.finish(); await tick(); assert.equal(ui.api.getSnapshot().phase, "visible");
  ui.api.setView("dashboard");
  const exit = ui.animations[1];
  assert.deepEqual(exit.frames, [...enter.frames].reverse());
  for (const frames of [enter.frames, exit.frames]) assert.ok(frames.every((frame) => Object.keys(frame).join() === "transform"));
  assert.equal(ui.atmospheres[0].frames[1].opacity, "1");
  assert.equal(ui.atmospheres[1].frames[1].opacity, ".35");
  for (const effect of ui.atmospheres) {
    const frames = effect.frames;
    assert.equal(effect.target, ui.layer);
    assert.equal(frames[0].filter, "blur(0px)");
    assert.equal(frames[1].filter, effect === ui.atmospheres[0] ? "blur(3px)" : "blur(2px)");
    assert.equal(frames.at(-1).filter, "blur(0px)");
    assert.ok(frames.every((frame) => !frame.transform));
  }
  assert.ok(enter.options.duration <= 600); assert.ok(exit.options.duration <= 250);
  assert.ok(exit.options.duration < enter.options.duration);
  exit.finish(); await tick(); assert.equal(ui.layer.hidden, true); assert.equal(ui.layer.style.filter, "none");
  assert.equal(ui.win.document.querySelector("#book"), book); assert.equal(book.firstElementChild, input); assert.equal(input.value, "unchanged");
});
test("reversing or resizing an in-flight transition resumes its current visual scale without a snap", async (t) => {
  const ui = fixture(t);
  ui.api.setView("journal"); await tick(); await tick();
  ui.scene.style.transform = "matrix(1.05, 0, 0, 1.05, 0, 0)";
  ui.layer.style.opacity = ".6"; ui.layer.style.filter = "blur(2px)";
  ui.api.setView("dashboard");
  assert.equal(ui.animations.at(-1).frames[0].transform, "matrix(1.05, 0, 0, 1.05, 0, 0)");
  assert.equal(ui.atmospheres.at(-1).frames[0].opacity, "0.6");
  assert.equal(ui.atmospheres.at(-1).frames[0].filter, "blur(2px)");
  ui.scene.style.transform = "matrix(1.08, 0, 0, 1.08, 0, 0)";
  ui.api.setView("journal");
  assert.equal(ui.animations.at(-1).frames[0].transform, "matrix(1.08, 0, 0, 1.08, 0, 0)");
  ui.win.dispatchEvent(new ui.win.Event("resize"));
  assert.equal(ui.animations.at(-1).frames[0].transform, "matrix(1.08, 0, 0, 1.08, 0, 0)");
  assert.equal(ui.animations.at(-1).frames.at(-1).transform, "scale(1)");
  ui.animations.at(-1).finish(); await tick(); assert.equal(ui.api.getSnapshot().phase, "visible");
});

test("late image load, cancelled entry and obsolete exit cannot overwrite the newest navigation", async (t) => {
  const ui = fixture(t, { autoLoad: false });
  ui.api.setView("journal"); ui.api.setView("finance"); ui.load(); await tick(); await tick();
  assert.equal(ui.animations.length, 0); assert.equal(ui.layer.hidden, true);
  ui.api.setView("journal"); const first = ui.animations.at(-1);
  ui.api.setView("dashboard"); const exit = ui.animations.at(-1);
  ui.api.setView("journal"); const newest = ui.animations.at(-1);
  assert.equal(first.cancelled, true); assert.equal(exit.cancelled, true);
  first.finish(); exit.finish(); await tick();
  assert.equal(ui.api.getSnapshot().phase, "entering"); assert.equal(ui.layer.hidden, false);
  newest.finish(); await tick(); assert.equal(ui.api.getSnapshot().phase, "visible");
});
test("reduced motion settles immediately, including a preference change during image loading or playback", async (t) => {
  const ui = fixture(t, { autoLoad: false });
  ui.api.setView("journal"); ui.motion(true); ui.load(); await tick(); await tick();
  assert.equal(ui.api.getSnapshot().phase, "visible"); assert.equal(ui.animations.length, 0);
  ui.api.setView("dashboard"); assert.equal(ui.layer.hidden, true);
  ui.motion(false); ui.api.setView("journal"); assert.equal(ui.api.getSnapshot().phase, "entering");
  ui.motion(true); assert.equal(ui.api.getSnapshot().phase, "visible"); assert.equal(ui.animations[0].cancelled, true);
  ui.api.setView("research"); assert.equal(ui.layer.hidden, true);
});
test("a failed background load leaves the normal background and navigation available", async (t) => {
  const ui = fixture(t, { autoLoad: false });
  ui.api.setView("journal"); ui.fail(); await tick(); await tick();
  assert.equal(ui.layer.hidden, true); assert.equal(ui.api.getSnapshot().phase, "hidden");
  ui.api.setView("dashboard"); assert.equal(ui.api.getSnapshot().active, false);
});
test("setView changes the background only after successful latest Journal exit authorization", async () => {
  const calls = [], node = () => ({ classList: { toggle() {} }, setAttribute() {} });
  const body = { dataset: { activeView: "journal" } };
  let complete;
  const win = { MentorJournalBackground: { setView: (name) => calls.push(name) }, MentorJournalBookPrototype: { deactivate: async () => false } };
  const context = vm.createContext({ window: win, document: { body, querySelector: () => null }, appViews: { journal: node(), dashboard: node() },
    builderTab: node(), plannerTab: node(), sidebarItems: [], updateSidebarSymbolForView() {}, activateLazyView: () => Promise.resolve(), requestAnimationFrame() {} });
  const source = fs.readFileSync(path.resolve(__dirname, "../../script.js"), "utf8");
  vm.runInContext(source.slice(source.indexOf("async function setView("), source.indexOf("function svgToMaskUrl(")), context);
  assert.equal(await context.setView("dashboard"), false); assert.deepEqual(calls, []); assert.equal(body.dataset.activeView, "journal");
  win.MentorJournalBookPrototype.deactivate = () => new Promise((resolve) => { complete = resolve; });
  const old = context.setView("dashboard");
  await context.setView("journal"); complete(true); assert.equal(await old, false);
  assert.deepEqual(calls, ["journal"]); assert.equal(body.dataset.activeView, "journal");
  win.MentorJournalBookPrototype.deactivate = async () => true;
  await context.setView("dashboard"); assert.deepEqual(calls, ["journal", "dashboard"]);
  assert.equal(body.dataset.activeView, "dashboard");
});
