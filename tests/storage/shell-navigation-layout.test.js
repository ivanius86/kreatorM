"use strict";
// Exercise the real navigation/lazy activation and explicit sidebar handlers.
// Geometry below models shell CSS targets; physical verification stays manual.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const ROOT = path.resolve(__dirname, "../..");
const source = fs.readFileSync(path.join(ROOT, "script.js"), "utf8");
function section(start, end) {
  return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
}
function fixture(initial = "dashboard", width = 1920) {
  const body = { dataset: { activeView: initial } }, root = { dataset: { sidebarState: "expanded" } };
  const events = [], activation = [], timers = new Map(), ready = new Set(), pending = new Map();
  let click, timerId = 0;
  const target = () => ({ width: root.dataset.sidebarState === "collapsed" || body.dataset.activeView === "brainstorming" ? width - 28 : Math.min(1540, width - 28),
    rail: root.dataset.sidebarState === "collapsed" ? 70 : body.dataset.activeView === "journal" && width <= 1440 ? 160 : 220 });
  const shell = { getBoundingClientRect() { const box = target(); events.push({ type: "measure", view: body.dataset.activeView, motion: root.dataset.sidebarMotion, ...box }); return { top: 14, ...box }; } };
  const node = () => ({ classList: { toggle(_class, hidden) { events.push({ type: "visibility", view: body.dataset.activeView, hidden }); } }, setAttribute() {} });
  const win = { clearTimeout(id) { timers.delete(id); }, setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; }, scrollBy() {},
    MentorLazy: { ensureView(name) { if (pending.has(name)) return pending.get(name).promise; ready.add(name); return Promise.resolve(); } },
    MentorJournalBookPrototype: { deactivate: async () => true }, CalendarPlanner: { deactivateCalendarPlanner: async () => true } };
  const context = vm.createContext({ window: win, document: { body, documentElement: root, querySelector: () => shell },
    sidebarCollapseToggle: { addEventListener(_type, callback) { click = callback; } }, SIDEBAR_STATE_KEY: "sidebar",
    localStorage: { setItem() {} }, updateSidebarToggleLabel() {}, syncResearchWorkspaceDuringSidebarTransition() {},
    appViews: Object.fromEntries(["dashboard", "journal", "brainstorming", "nutrition", "finance", "planner"].map((name) => [name, node()])),
    builderTab: node(), plannerTab: node(), sidebarItems: [], updateSidebarSymbolForView() {}, requestAnimationFrame() {},
    isViewModuleReady: (name) => ready.has(name), renderShellLanguage() {}, renderAppStaticLanguage() {},
    activateView(name) { activation.push({ name, box: shell.getBoundingClientRect() }); } });
  vm.runInContext(section("let sidebarMotionTimer =", "renderShellLanguage();"), context);
  vm.runInContext(section("function activateLazyView(", "function svgToMaskUrl("), context);
  return { context, root, body, events, activation, timers, click: () => click(), ready, pending, target, win };
}
test("wide Research and narrow Journal navigation commit final shell geometry before showing or lazily activating each destination", async () => {
  for (const [initial, viewport] of [["brainstorming",1920],["journal",1280]]) {
    const ui = fixture(initial, viewport);
    ui.root.dataset.sidebarMotion = "true";
    for (const destination of ["nutrition", "journal", "brainstorming", "finance", "dashboard"]) {
      ui.events.length = 0; await ui.context.setView(destination);
      const firstVisible = ui.events.findIndex((event) => event.type === "visibility");
      const committed = ui.events.findIndex((event) => event.type === "measure" && event.view === destination && !event.motion);
      assert.ok(committed >= 0 && committed < firstVisible);
      const firstActivation = ui.activation.at(-1);
      assert.equal(firstActivation.name, destination);
      assert.equal(firstActivation.box.width, ui.target().width); assert.equal(firstActivation.box.rail, ui.target().rail);
      assert.equal(ui.root.dataset.sidebarMotion, undefined);
    }
  }
});
test("only explicit collapse/expand opts into shell motion, supports reversal and navigation cancels it immediately", async () => {
  const ui = fixture();
  ui.click(); assert.equal(ui.root.dataset.sidebarMotion, "true"); assert.equal(ui.root.dataset.sidebarState, "collapsed");
  assert.equal(ui.events[0].rail, 220, "capture the starting box before changing state");
  ui.click(); assert.equal(ui.root.dataset.sidebarState, "expanded"); assert.equal(ui.timers.size, 1);
  const finish = [...ui.timers.values()][0]; finish(); assert.equal(ui.root.dataset.sidebarMotion, undefined);
  ui.click(); await ui.context.setView("nutrition");
  assert.equal(ui.root.dataset.sidebarMotion, undefined); assert.equal(ui.root.dataset.sidebarState, "collapsed");
});
test("failed or superseded Journal save guards cannot prematurely change shell state or show the destination", async () => {
  const ui = fixture("journal", 1280); ui.root.dataset.sidebarMotion = "true";
  ui.win.MentorJournalBookPrototype.deactivate = async () => false;
  assert.equal(await ui.context.setView("nutrition"), false);
  assert.equal(ui.body.dataset.activeView, "journal"); assert.equal(ui.root.dataset.sidebarMotion, "true"); assert.equal(ui.activation.length, 0);
  let release;
  ui.win.MentorJournalBookPrototype.deactivate = () => new Promise((resolve) => { release = resolve; });
  const obsolete = ui.context.setView("nutrition"); await ui.context.setView("journal"); release(true);
  assert.equal(await obsolete, false); assert.equal(ui.body.dataset.activeView, "journal");
  assert.deepEqual(ui.activation.map((value) => value.name), ["journal"]);
});
test("a delayed lazy module cannot measure or activate after a newer view wins navigation", async () => {
  const ui = fixture(); let resolve;
  ui.pending.set("brainstorming", { promise: new Promise((done) => { resolve = done; }) });
  const obsolete = ui.context.setView("brainstorming");
  await ui.context.setView("nutrition"); resolve(); await obsolete;
  assert.equal(ui.body.dataset.activeView, "nutrition"); assert.deepEqual(ui.activation.map((value) => value.name), ["nutrition"]);
});
test("shell transitions are opt-in under no-preference, while the actual saved sidebar state still controls geometry", () => {
  const css = fs.readFileSync(path.join(ROOT, "style.css"), "utf8");
  const shellCss = css.slice(css.indexOf("/* Compact left navigation;"), css.indexOf("/* Brainstorming controls as separate,"));
  assert.match(shellCss, /\.sidebar-shell\s*\{\s*transition: none;/);
  assert.match(shellCss, /\.app\s*\{\s*transition: none;/);
  assert.match(shellCss, /@media \(prefers-reduced-motion: no-preference\)[\s\S]*html\[data-sidebar-motion="true"\] \.sidebar-shell/);
  assert.match(shellCss, /@media \(min-width: 761px\) and \(prefers-reduced-motion: no-preference\)[\s\S]*html\[data-sidebar-motion="true"\] \.app/);
  assert.match(shellCss, /html\[data-sidebar-state="collapsed"\] \.app/);
});
