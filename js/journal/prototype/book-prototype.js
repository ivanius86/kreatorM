(function (root) {
  "use strict";
  const FRAME_URLS = ["closed.png", "half-open.png", "open-leather-gold.png"].map((name) => "assets/journal/book-prototype/knjigice/" + name);
  const LAST_FRAME_INDEX = FRAME_URLS.length - 1;
  const t = (key, params) => root.MentorI18n.t("journalBookPrototype." + key, params);
  const updateText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  let mounted = false, host, stage, canvas, context, surface, cover, status, saveStatus;
  let toggle, stop, download, retry, retrySave, editButton, doneButton, staticImage, motionImage;
  let animation, view, shell, richEditor, session, mediaQuery, recoveryView;
  let frames = [], loading = true, loadPromise = null, abortLoad = null, exportedMessage = false, editorError = null;
  let persistence = { status: "loading", ready: false, dirty: false, conflict: false };
  const hasText = () => Boolean(richEditor?.text());

  function renderPager(page = richEditor?.page) {
    if (!page) return;
    const open = animation?.getSnapshot().state === "open";
    host.querySelectorAll('[data-journal-action="previous"], [data-journal-action="next"]').forEach((button) => {
      button.hidden = !open;
      button.disabled = button.dataset.journalAction === "previous" ? page.index === 0 : page.index >= page.count - 1;
    });
    host.querySelectorAll('[data-panel="journal-page-turn"]').forEach((node) => {
      node.hidden = !open;
    });
    host.querySelectorAll('[data-panel="journal-page-number"]').forEach((number) => {
      const right = number.dataset.journalSide === "right";
      number.hidden = !open || (right && page.endPage === page.startPage);
      updateText(number, String(right ? page.startPage + 1 : page.startPage));
    });
    const label = host.querySelector(".journal-book-pagination");
    label.hidden = !open;
    updateText(label, t(page.startPage === page.endPage ? "richPage" : "richPages", { from: page.startPage, to: page.endPage }));
  }
  function renderMode(snapshot = view?.getSnapshot(), reason) {
    if (!snapshot) return;
    const returnFocus = reason === "exit-complete" && document.activeElement === doneButton && document.body.dataset.activeView === "journal";
    host.dataset.journalMode = stage.dataset.journalMode = snapshot.mode;
    host.dataset.pendingModeExit = String(snapshot.pendingExit);
    richEditor?.setEditable(snapshot.canWrite);
    editButton.hidden = snapshot.mode !== "reading";
    editButton.disabled = !persistence.ready || persistence.recovering;
    updateText(editButton, t("editAction"));
    doneButton.hidden = snapshot.mode !== "editor";
    doneButton.disabled = !persistence.ready;
    doneButton.setAttribute("aria-disabled", String(snapshot.pendingExit || !persistence.ready));
    doneButton.setAttribute("aria-busy", String(snapshot.pendingExit));
    updateText(doneButton, t(snapshot.pendingExit ? "saving" : "doneAction"));
    surface.setAttribute("aria-label", t(snapshot.mode === "editor" ? "editorMode" : "readingMode"));
    shell?.update(snapshot);
    if (returnFocus) editButton.focus({ preventScroll: true });
  }
  function renderPersistence() {
    const key = editorError ? "richEditError" : persistence.status === "error"
      ? (persistence.conflict ? "saveConflict" : persistence.ready ? "saveError" : "loadError")
      : ({ loading: "loadJournal", dirty: "unsaved", saving: "saving", saved: "saved" })[persistence.status];
    updateText(saveStatus, t(key || "loadJournal"));
    saveStatus.dataset.saveState = editorError ? "error" : persistence.status;
    retrySave.hidden = persistence.status !== "error";
    shell?.setReadingError(persistence.readingError);
    recoveryView?.update(persistence);
    update();
  }
  function startSession() {
    try {
      session = new root.MentorJournalSession({
        repository: root.MentorData?.repositories?.journal, model: root.MentorJournalData.Model,
        richText: root.MentorJournalRichText, defaultTitle: () => t("defaultTitle"),
        draftRepository: root.MentorData?.database ? root.MentorJournalData.createDraftRepository(root.MentorData.database) : null,
        onHydrateDocument(document) { shell.closeContext(); richEditor.hydrate(document, session.getReadingAnchor()); },
        onChange(snapshot) { persistence = snapshot; renderPersistence(); }
      });
      session.initialize().catch(() => {});
    } catch (error) {
      persistence = { ...persistence, status: "error", ready: false, errorCode: error?.code || "JOURNAL_RUNTIME_UNAVAILABLE" };
      renderPersistence();
    }
  }
  function closeInstantly() {
    richEditor?.pausePlayback();
    richEditor?.closeMediaCaptions();
    view.close(); animation.cancel({ snapTo: "closed" }); session?.flush().catch(() => {}); session?.flushReadingAnchor();
    if (document.body.dataset.activeView === "journal") cover.focus({ preventScroll: true });
  }
  function stopOpening() {
    animation.cancel();
    (animation.getSnapshot().state === "open" ? editButton : cover).focus({ preventScroll: true });
  }
  function selectPage(side) {
    stage.dataset.mobilePage = side; richEditor?.selectPage(side); shell?.setPage(side);
  }
  function imageBounds(image, index) {
    const boxes = [
      { x: 260, y: 45, width: 760, height: 760 },
      { x: 80, y: 25, width: 1120, height: 800 },
      { x: 0, y: 0, width: 1280, height: 850 }
    ];
    const box = boxes[index];
    const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
  }

  function draw(index) {
    const endpoint = index < FRAME_URLS.length / 2 ? 0 : LAST_FRAME_INDEX;
    const selected = frames[index] ? index : frames[endpoint] ? endpoint : frames[0] ? 0 : LAST_FRAME_INDEX;
    const image = frames[selected];
    stage.dataset.bookFrame = String(selected);
    if (!context) {
      staticImage.hidden = !image;
      if (image) {
        const bounds = imageBounds(image, selected);
        staticImage.src = image.src;
        Object.assign(staticImage.style, {
          inset: "auto", left: `${bounds.x / 1280 * 100}%`, top: `${bounds.y / 850 * 100}%`,
          width: `${bounds.width / 1280 * 100}%`, height: `${bounds.height / 850 * 100}%`
        });
      }
      return;
    }
    context.clearRect(0, 0, 1280, 850);
    motionImage.hidden = !image;
    if (!image) return;
    const bounds = imageBounds(image, selected);
    context.drawImage(image, bounds.x, bounds.y, bounds.width, bounds.height);
    if (motionImage.getAttribute("src") !== image.src) motionImage.src = image.src;
    Object.assign(motionImage.style, {
      left: `${bounds.x / 1280 * 100}%`, top: `${bounds.y / 850 * 100}%`,
      width: `${bounds.width / 1280 * 100}%`, height: `${bounds.height / 850 * 100}%`
    });
  }

  function statusKey(snapshot) {
    if (loading) return "loading";
    if (snapshot.animating) return snapshot.state;
    if (exportedMessage) return "downloadDone";
    if (!frames.some(Boolean)) return "unavailable";
    if (!snapshot.framesAvailable) return "fallback";
    if (snapshot.reducedMotion) return "reduced";
    return snapshot.state;
  }

  function renderStatus(snapshot) {
    const key = statusKey(snapshot);
    updateText(status, t(key));
    status.hidden = !["loading", "fallback", "unavailable", "downloadDone"].includes(key);
  }


  function update(snapshot = animation?.getSnapshot()) {
    if (!snapshot) return;
    const previous = stage.dataset.bookState;
    view?.syncAnimation(snapshot);
    stage.dataset.bookState = snapshot.state;
    stage.style.setProperty("--journal-motion-shift", snapshot.state === "closing" ? "-10px" : "10px");
    host.dataset.ready = String(!loading && persistence.ready);
    host.dataset.animationMode = snapshot.framesAvailable ? "frames" : "static";
    host.setAttribute("aria-busy", String(loading || persistence.status === "loading"));
    surface.hidden = snapshot.state !== "open"; cover.hidden = snapshot.state !== "closed";
    cover.disabled = toggle.disabled = loading || !persistence.ready;
    updateText(toggle, t(snapshot.target === 1 ? "closeAction" : "openAction"));
    toggle.setAttribute("aria-expanded", String(snapshot.state === "open"));
    stop.hidden = !snapshot.animating; download.disabled = !hasText();
    retry.hidden = loading || snapshot.framesAvailable;
    renderMode(); renderPager(); renderStatus(snapshot);
    if (snapshot.state === "open" && previous !== "open") richEditor?.schedule(false);
  }
  function renderLanguage() {
    if (!mounted) return;
    host.querySelectorAll("[data-journal-copy]").forEach((node) => { updateText(node, t(node.dataset.journalCopy)); });
    cover.setAttribute("aria-label", t("openAction")); canvas.setAttribute("aria-label", t("artwork"));
    host.querySelectorAll('button[data-journal-label]').forEach((button) => {
      button.setAttribute("aria-label", t(button.dataset.journalLabel));
      button.title = t(button.dataset.journalLabel);
    });
    staticImage.alt = t("artwork");
    shell?.renderLanguage(); richEditor?.renderLanguage(); renderPersistence();
  }
  function loadAssets() {
    if (loadPromise) return loadPromise;
    loading = true;
    update();
    abortLoad = new AbortController();
    const timeout = root.setTimeout(() => abortLoad.abort(), 15000);
    const options = { signal: abortLoad.signal };
    loadPromise = root.JournalBookAnimation.loadFrames(FRAME_URLS, options).then((sequence) => {
      frames = sequence.frames;
      loading = false;
      animation.setFramesAvailable(sequence.complete && Boolean(context));
      draw(animation.getSnapshot().frameIndex);
      update();
    }).catch(() => {
      loading = false;
      animation.setFramesAvailable(false);
      update();
    }).finally(() => { root.clearTimeout(timeout); loadPromise = null; });
    return loadPromise;
  }


  function exportText() {
    if (!hasText()) return;
    const text = [t("fileTitle"), "", richEditor.text()].join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "kreatorm-journal.txt";
    document.body.append(link); link.click(); link.remove();
    root.setTimeout(() => URL.revokeObjectURL(url), 10000);
    exportedMessage = true; update();
  }
  function mount() {
    host = document.getElementById("journalBookPrototype");
    if (!host) return;
    host.innerHTML = [
      '<div class="journal-book-workspace" data-panel="journal-book-workspace">',
      '<div class="journal-book-stage" data-panel="journal-book-stage" data-book-state="closed">',
      '<canvas class="journal-book-canvas" width="1280" height="850" role="img"></canvas>',
      '<img class="journal-book-static" alt="" hidden /><img class="journal-book-motion" alt="" aria-hidden="true" hidden />',
      '<button class="journal-book-cover" type="button" data-journal-action="open" aria-controls="journalBookPages" disabled></button>',
      '<div id="journalBookPages" class="journal-book-editor" data-panel="journal-book-pages" role="group" hidden>',
      '<div class="journal-rich-viewport" data-panel="journal-rich-viewport"><div class="journal-rich-mount"></div></div>',
      '<div class="journal-page-turn" data-panel="journal-page-turn" data-journal-side="left" hidden>',
      '<button class="journal-page-turn-button" type="button" data-journal-action="previous" data-journal-label="shellPrevious" aria-controls="journalBookPages" hidden>',
      '<svg viewBox="0 0 40 32" aria-hidden="true" focusable="false"><path d="M22 7C20 11 16 14 11 16C16 17 20 20 22 25M11 16C18 12 25 21 31 15"/><path class="journal-page-turn-flourish" d="M27 10C34 8 36 17 29 21"/></svg></button></div>',
      '<div class="journal-page-turn" data-panel="journal-page-turn" data-journal-side="right" hidden>',
      '<button class="journal-page-turn-button" type="button" data-journal-action="next" data-journal-label="shellNext" aria-controls="journalBookPages" hidden>',
      '<svg viewBox="0 0 40 32" aria-hidden="true" focusable="false"><path d="M18 7C20 11 24 14 29 16C24 17 20 20 18 25M29 16C22 12 15 21 9 15"/><path class="journal-page-turn-flourish" d="M13 10C6 8 4 17 11 21"/></svg></button></div>',
      '<span class="journal-page-number" data-panel="journal-page-number" data-journal-side="left" aria-hidden="true" hidden></span>',
      '<span class="journal-page-number" data-panel="journal-page-number" data-journal-side="right" aria-hidden="true" hidden></span>',
      '<span class="journal-book-pagination journal-book-page-label" role="status" aria-live="polite" hidden></span>',
      '</div></div>', root.MentorJournalEditorShell.markup(), '</div>',
      '<p class="journal-book-status" role="status" aria-live="polite"></p>',
      '<p class="journal-book-save-status journal-book-status" role="status" aria-live="polite"></p>',
      root.MentorJournalRecoveryView.markup(),
      '<div class="journal-book-controls">',
      '<button type="button" data-journal-action="toggle" aria-controls="journalBookPages" disabled></button>',
      '<button id="journalBookEdit" type="button" data-journal-action="edit" aria-controls="journalBookPages" hidden></button>',
      '<button id="journalBookDone" type="button" data-journal-action="done-editing" aria-controls="journalBookPages" hidden></button>',
      '<button type="button" data-journal-action="stop" data-journal-copy="stop" hidden></button>',
      '<button type="button" data-journal-action="download" data-journal-copy="download" disabled></button>',
      '<button type="button" data-journal-action="retry" data-journal-copy="retry" hidden></button>',
      '<button type="button" data-journal-action="retry-save" data-journal-copy="retrySave" hidden></button></div>'
    ].join("");
    stage = host.querySelector(".journal-book-stage"); canvas = host.querySelector("canvas"); context = canvas.getContext("2d");
    surface = host.querySelector(".journal-book-editor"); cover = host.querySelector(".journal-book-cover");
    staticImage = host.querySelector(".journal-book-static"); motionImage = host.querySelector(".journal-book-motion");
    status = host.querySelector(".journal-book-status"); saveStatus = host.querySelector(".journal-book-save-status");
    const button = (action) => host.querySelector('[data-journal-action="' + action + '"]');
    toggle = button("toggle"); stop = button("stop"); download = button("download"); retry = button("retry"); retrySave = button("retry-save");
    editButton = button("edit"); doneButton = button("done-editing");
    recoveryView = new root.MentorJournalRecoveryView({ host, translate: t, getSession: () => session,
      backup: () => root.MentorIndexedDbAdmin.exportBackup({ allowJournalDrafts: true }) });
    shell = new root.MentorJournalEditorShell({
      host, stage, workspace: host.querySelector('[data-panel="journal-book-workspace"]'), translate: t, selectPage,
      turnPage: (delta) => richEditor?.turn(delta), executeCommand: (name, value) => richEditor?.execute(name, value),
      captureInsertionContext: () => richEditor?.captureInsertionContext(), clearInsertionContext: () => richEditor?.clearInsertionContext(),
      insertElement: (type, options) => richEditor?.insertElement(type, options), elementAction: (action, reference) => richEditor?.elementAction(action, reference), clearElementSelection: (focus) => richEditor?.clearElementSelection(focus),
      placementAction: (action, reference) => richEditor?.placementAction(action, reference),
      setPosition: (reference, values) => richEditor?.setPosition(reference, values), selectElement: (id) => richEditor?.selectElement(id),
      importAttachment: (file) => richEditor?.importAttachment(file),
      captureMediaContext: () => richEditor?.avContext(),
      importImages: (files) => richEditor?.importImages(files), updateImageCaption: (reference, caption) => richEditor?.updateImageCaption(reference, caption),
      replaceImage: (reference, file) => richEditor?.replaceImage(reference, file),
      importAV: (file, kind) => richEditor?.importAV(file, kind), startRecording: () => richEditor?.startRecording(), stopRecording: () => richEditor?.stopRecording(), cancelRecording: () => richEditor?.cancelRecording(), insertRecording: () => richEditor?.insertRecording(),
      goSpread: (index) => richEditor?.goSpread(index), setNavigationTitle: (value) => richEditor?.setNavigationTitle(value), retryPosition: () => session?.flushReadingAnchor()
    });
    richEditor = new root.MentorJournalRichEditor({
      stage, viewport: host.querySelector(".journal-rich-viewport"), mount: host.querySelector(".journal-rich-mount"),
      translate: t, model: root.MentorJournalData.Model,
      getMedia: (owner, id) => session.getMedia(owner, id), getMediaContext: () => session?.getMediaContext(), stageMedia: (records, owner) => session.stageMedia(records, owner),
      onChange(document) { session.queueDocumentContent(document); exportedMessage = false; download.disabled = !hasText(); },
      onState(state) { shell.setEditorState(state); },
      onRecordingState(state) { shell.setRecordingState(state); },
      onLayout(page) { shell.setLayout(page); renderPager(page); },
      onDirectImageTransform() { shell.closeContext(false, { preserveSelection: true }); },
      onReplaceImage(reference) { return shell.openImagePicker(reference); },
      onAnchor(anchor) { if (anchor) session?.queueReadingAnchor(anchor); },
      onError(error) { editorError = error?.code || error?.name || null; renderPersistence(); }
    });
    mediaQuery = root.matchMedia("(prefers-reduced-motion: reduce)");
    view = new root.MentorJournalViewState({ flush: () => session?.flush() || Promise.resolve(), isReady: () => persistence.ready, onChange: renderMode });
    animation = new root.JournalBookAnimation({ frameCount: FRAME_URLS.length, duration: 240, frameThresholds: [.42, .58],
      framesAvailable: false, reducedMotion: mediaQuery.matches, onFrame: draw, onStateChange: update });
    mediaQuery.addEventListener("change", (event) => animation.setReducedMotion(event.matches));
    host.addEventListener("click", (event) => {
      if (root.MentorUIEvents.isTextEditingEvent(event)) return;
      const control = event.target.closest("button[data-journal-action]");
      if (!control || !host.contains(control) || control.disabled) return;
      const action = control.dataset.journalAction;
      if (action === "open" || action === "toggle") {
        exportedMessage = false;
        if (action === "open") { toggle.focus({ preventScroll: true }); animation.open(); }
        else if (animation.getSnapshot().target === 1) closeInstantly(); else animation.open();
      } else if (action === "edit") { if (view.edit()) richEditor.focus(); }
      else if (action === "done-editing") view.exitEditor();
      else if (action === "stop") stopOpening();
      else if (action === "previous" || action === "next") richEditor.turn(action === "next" ? 1 : -1);
      else if (action === "download") exportText();
      else if (action === "retry") loadAssets();
      else if (action === "retry-save") { if (session) session.retry().catch(() => {}); else startSession(); }
    });
    host.addEventListener("keydown", (event) => {
      if (root.MentorJournalAVViews.isControlEvent(event)) return;
      if (root.MentorUIEvents.isTextEditingEvent(event) || event.target.closest("input, select, [contenteditable]") || event.key !== "Escape") return;
      if (animation.getSnapshot().animating) stopOpening();
      else if (view.getSnapshot().mode === "editor") view.exitEditor();
      else if (animation.getSnapshot().state === "open") closeInstantly();
    });
    root.addEventListener("beforeunload", (event) => {
      richEditor.clearInsertionContext(); richEditor.pausePlayback();
      session?.flushReadingAnchor();
      if (!session?.hasUnsavedChanges()) return;
      session.flush().catch(() => {}); event.preventDefault(); event.returnValue = "";
    });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { richEditor.clearInsertionContext(); richEditor.pausePlayback(); session?.flush().catch(() => {}); session?.flushReadingAnchor(); } });
    mounted = true; renderLanguage(); loadAssets(); startSession();
  }
  root.MentorJournalBookPrototype = Object.freeze({
    activate() { if (!mounted) mount(); else { shell.activate(view.getSnapshot()); renderLanguage(); richEditor.schedule(false); } },
    async deactivate() {
      if (!mounted) return true;
      shell.deactivate(); view.cancelPendingExit();
      richEditor.closeMediaCaptions();
      richEditor.clearInsertionContext(); richEditor.pausePlayback();
      const snapshot = animation.getSnapshot();
      if (snapshot.animating) animation.cancel({ snapTo: snapshot.target === 1 ? "open" : "closed" });
      try { await session?.flush(); await session?.flushReadingAnchor(); return true; }
      catch (_) { if (document.body.dataset.activeView === "journal") shell.activate(view.getSnapshot()); return false; }
    },
    flushSave: () => session?.flush() || Promise.resolve(), flushReadingAnchor: () => session?.flushReadingAnchor() || Promise.resolve(), renderLanguage,
    flushRecovery: () => session?.checkpointDraft() || Promise.resolve(),
    async prepareBackup(options = {}) {
      if (!session?.ready) return null;
      try {
        await session.flush(); await session.flushReadingAnchor();
        return { canonicalSaved: true, recoveryIncluded: false };
      } catch (error) {
        await session.checkpointDraft();
        if (!options.allowDrafts || !await session.verifyCurrentCheckpoint()) throw error;
        return { canonicalSaved: false, recoveryIncluded: true };
      }
    },
    getSnapshot() {
      return mounted ? { ...animation.getSnapshot(), ...view.getSnapshot(), loading: loading || persistence.status === "loading",
        hasText: hasText(), persistence: { ...persistence }, shell: shell.getSnapshot(), pages: { ...richEditor.page }, editorError } : null;
    }
  });
})(window);
