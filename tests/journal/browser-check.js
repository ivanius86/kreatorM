"use strict";

// Isolated, disposable browser profile. Never opens a user's existing profile.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");
const { createServer } = require("../../server.js");
const ROOT = path.resolve(__dirname, "../..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const server = createServer({ apiKey: undefined, fetchImpl: async () => { throw new Error("Prototype must not call a provider."); } });
let browser, socket, profile;
const requests = [], errors = [];

async function main() {
  const browserPath = process.env.MENTOR_BROWSER || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  await fs.access(browserPath);
  profile = await fs.mkdtemp(path.join(os.tmpdir(), "journal-prototype-browser-"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  browser = spawn(browserPath, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  let launchError;
  browser.on("error", (error) => { launchError = error; });
  let port;
  for (let index = 0; index < 150; index++) {
    if (launchError) throw launchError;
    try { port = (await fs.readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; break; }
    catch (_) { await sleep(100); }
  }
  assert.ok(port, "Chrome debugging port available");
  const pages = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const value = JSON.parse(event.data);
    if (value.method === "Runtime.exceptionThrown") errors.push(value.params.exceptionDetails.text);
    if (value.method === "Network.requestWillBeSent") requests.push(value.params.request);
    if (!value.id) return;
    const waiter = pending.get(value.id);
    if (!waiter) return;
    pending.delete(value.id);
    clearTimeout(waiter.timeout);
    if (value.error) waiter.reject(new Error(JSON.stringify(value.error)));
    else waiter.resolve(value.result);
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error("CDP timeout: " + method)); }, 20000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
  async function evaluate(expression) {
    const value = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (value.exceptionDetails) throw new Error(JSON.stringify(value.exceptionDetails));
    return value.result.value;
  }
  async function wait(expression) {
    for (let index = 0; index < 400; index++) {
      if (await evaluate(expression)) return;
      await sleep(50);
    }
    throw new Error("Timed out: " + expression);
  }
  const click = (selector) => evaluate("document.querySelector(" + JSON.stringify(selector) + ").click()");
  const action = (name) => click('[data-journal-action="' + name + '"]');
  const state = () => evaluate("MentorJournalBookPrototype.getSnapshot()");
  const ready = () => wait("window.MentorJournalBookPrototype?.getSnapshot()?.loading === false");
  const artifactPath = path.join(ROOT, ".tools");
  const downloadPath = path.join(artifactPath, "journal-downloads");
  await fs.mkdir(downloadPath, { recursive: true });
  const screenshot = async (name) => {
    const value = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await fs.writeFile(path.join(artifactPath, name), Buffer.from(value.data, "base64"));
  };
  await cdp("Runtime.enable");
  await cdp("Page.enable");
  await cdp("Network.enable");
  await cdp("Browser.setDownloadBehavior", { behavior: "allow", downloadPath });
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.navigate", { url: origin });
  await wait("Boolean(window.MentorAppReadyPromise)");
  await evaluate("MentorAppReadyPromise");
  await evaluate("MentorI18n.setLanguage('sr')");
  const durableSnapshot = "(async () => JSON.stringify(Object.fromEntries(await Promise.all(MentorData.database.tables.filter(t => !['meta','settings','journals','journalDocuments'].includes(t.name)).map(async t => [t.name,await t.toArray()])))))()";
  const beforeData = await evaluate(durableSnapshot);
  await evaluate("setView('journal')");
  await ready();
  assert.equal((await state()).state, "closed");
  for (let cycle = 0; cycle < 2; cycle++) {
    const drift = await evaluate(`(async () => {
      const book = document.querySelector('.journal-book-stage');
      const center = () => { const bounds = book.getBoundingClientRect(); return bounds.left + bounds.width / 2; };
      const initial = center(), started = performance.now(); let maximum = 0;
      document.getElementById('sidebarCollapseToggle').click();
      while (performance.now() - started < 550) {
        await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
        maximum = Math.max(maximum, Math.abs(center() - initial));
      }
      return maximum;
    })()`);
    assert.ok(drift < 1, "The closed book must keep its manual offset throughout sidebar animation");
  }
  const closedWidth = await evaluate("document.querySelector('.journal-book-stage').getBoundingClientRect().width");
  await action("open");
  await wait("MentorJournalBookPrototype.getSnapshot().state === 'open'");
  await sleep(150);
  assert.equal((await state()).mode, "reading");
  assert.equal(await evaluate("document.querySelector('.journal-rich-content').getAttribute('contenteditable')"), "false");
  const bounds = await evaluate("document.querySelector('.journal-book-stage').getBoundingClientRect().toJSON()");
  assert.ok(bounds.width > closedWidth);
  await action("edit");
  assert.deepEqual(await evaluate("document.querySelector('.journal-book-stage').getBoundingClientRect().toJSON()"), bounds);
  await sleep(750);
  const symbolSelector = '[data-journal-action="toolbar-pen"]';
  await evaluate("setView('nutrition')");
  await sleep(750);
  const restoredSymbolTransforms = await evaluate(`(async () => {
    await setView('journal');
    const transforms = [];
    for (let frame = 0; frame < 6; frame++) {
      await new Promise(requestAnimationFrame);
      transforms.push(getComputedStyle(document.querySelector('${symbolSelector}')).transform);
    }
    return transforms;
  })()`);
  assert.equal((await state()).mode, "reading");
  assert.equal(await evaluate(`document.querySelector('${symbolSelector}').dataset.expanded`), "false");
  assert.ok(restoredSymbolTransforms.every((transform) => transform === restoredSymbolTransforms[0]), "Returning to the open Journal must leave the editing symbol closed without replaying its motion");
  await action("edit");
  await evaluate("window.prototypeField = document.querySelector('.journal-rich-content'); prototypeField.focus()");
  await cdp("Input.insertText", { text: "Danas pišem. Čćžšđ 😀" });
  await wait("MentorJournalBookPrototype.getSnapshot().hasText && MentorJournalBookPrototype.getSnapshot().persistence.dirty");
  await evaluate("(() => { const r=document.createRange(); r.selectNodeContents(prototypeField); const s=getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange')); })()");
  await sleep(50);
  await click('[data-journal-rich-command="bold"]');
  await wait("Boolean(prototypeField.querySelector('strong'))");
  await evaluate("(() => { const c=document.querySelector('[data-journal-rich-value=fontFamily]'); c.value='Arial'; c.dispatchEvent(new Event('change',{bubbles:true})); })()");
  assert.equal(await evaluate("prototypeField.textContent.includes('Čćžšđ')"), true);
  const formatted = await evaluate("prototypeField.innerHTML");
  await action("done-editing");
  await wait("MentorJournalBookPrototype.getSnapshot().mode === 'reading'");
  assert.equal((await state()).persistence.status, "saved");
  await action("edit");
  assert.equal(await evaluate("prototypeField === document.querySelector('.journal-rich-content')"), true);
  await click('[data-journal-rich-command="undo"]');
  await click('[data-journal-rich-command="redo"]');
  assert.equal(await evaluate("prototypeField.innerHTML"), formatted);
  await click('[data-journal-shell-action="choose"]');
  await click('[data-panel="journal-tool-chooser"] [data-shell-tool="drawing"]');
  assert.equal(await evaluate("document.querySelector('[data-journal-shell-action=apply-tool]').disabled"), true);
  await click('[data-journal-shell-action="close-context"]');
  assert.equal((await state()).mode, "editor");
  await evaluate("MentorI18n.setLanguage('en')");
  assert.equal(await evaluate("document.querySelector('[data-journal-rich-command=bold]').getAttribute('aria-label')"), "Bold");
  await evaluate("prototypeField.focus(); getSelection().collapseToEnd()");
  await cdp("Input.insertText", { text: "\n" + Array.from({ length: 70 }, (_, i) => "Red " + (i + 1) + ": Čćžšđ 😀 long document.").join("\n") });
  await wait("MentorJournalBookPrototype.getSnapshot().pages.count > 1");
  await evaluate("MentorJournalBookPrototype.flushSave()");
  await action("done-editing"); await wait("MentorJournalBookPrototype.getSnapshot().mode === 'reading'");
  await action("previous");
  assert.equal(await evaluate("document.querySelector('.journal-rich-viewport').scrollLeft"), 0);
  assert.equal(await evaluate("document.querySelector('.journal-rich-viewport').scrollTop"), 0);
  assert.equal(await evaluate(durableSnapshot), beforeData, "Journal leaves other domains untouched");
  await action("download");
  let downloaded;
  for (let index = 0; index < 100; index++) {
    try { downloaded = await fs.readFile(path.join(downloadPath,"kreatorm-journal.txt"), "utf8"); break; }
    catch (_) { await sleep(50); }
  }
  assert.ok(downloaded?.includes("Danas pišem.") && downloaded.includes("Čćžšđ"));
  await action("toggle");
  await wait("MentorJournalBookPrototype.getSnapshot().state === 'closed'");
  assert.equal((await state()).state, "closed");
  assert.equal((await state()).animating, false);
  await action("open"); await wait("MentorJournalBookPrototype.getSnapshot().state === 'open'");
  assert.equal((await state()).mode, "reading");
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  for (const [width, height] of [[1280,720],[1920,1080],[3840,2160],[390,844]]) {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await sleep(100);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), true, "no horizontal overflow at " + width);
    const bookAspect = width <= 1100 ? 1280 / 1700 : 1280 / 850;
    assert.equal(await evaluate(`(() => {const r=document.querySelector('.journal-book-stage').getBoundingClientRect();return Math.abs(r.width/r.height-${bookAspect})<.01})()`), true);
  }
  await screenshot("journal-rich-mobile.png");
  await cdp("Network.setBlockedURLs", { urls: ["*assets/journal/book-prototype/knjigice/closed.png"] });
  await evaluate("window.__journalBeforeReload = true");
  await cdp("Page.reload", { ignoreCache: true });
  await wait("!window.__journalBeforeReload && document.readyState === 'complete' && Boolean(window.MentorAppReadyPromise)");
  await evaluate("MentorAppReadyPromise"); await evaluate("setView('journal')"); await ready();
  assert.equal((await state()).framesAvailable, false);
  assert.equal((await state()).hasText, true);
  await action("open");
  assert.equal((await state()).mode, "reading");
  assert.equal(await evaluate("Boolean(document.querySelector('.journal-rich-content strong'))"), true);
  await cdp("Network.setBlockedURLs", { urls: [] }); await action("retry"); await ready();
  assert.deepEqual(errors, []);
  assert.equal(requests.filter((request) => request.method === "POST" && request.url.includes("/api/mentor/")).length, 0);
  console.log("PASS: Journal rich writing/formatting/history/confirmed save/reload/soft close/SR+EN/derived pages/responsive/fallback/no provider requests.");
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: 999999, method: "Browser.close" }));
    socket.close();
  }
  if (browser && browser.exitCode === null) browser.kill();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  // Chromium may retain file locks. Leave the disposable OS-temp profile alone;
  // this check never deletes directories or uses a real browser profile.
});
