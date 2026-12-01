(function (root) {
  "use strict";
  const FRAME_URLS = ["closed.png", "open-leather-gold.png"].map((name) => "assets/journal/book-prototype/knjigice/" + name);
  const BOOK_DURATION = 200;
  const bookOpacity = (progress) => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, progress)))) / 2;
  const CONTENT_START = .7;
  const contentOpacity = (progress) => bookOpacity((progress - CONTENT_START) / (1 - CONTENT_START));
  const LAST_FRAME_INDEX = FRAME_URLS.length - 1;
  const COVER_ICONS = [
    ["image", "shellImage", "448 27 384 326"],
    ["audio", "shellAudio", "902 27 316 331"],
    ["video", "shellVideo", "1317 7 335 361"],
    ["symbols", "shellSymbols", "1734 25 401 340"],
    ["drawing", "shellDrawing", "473 381 358 332"],
    ["attachment", "shellAttachment", "898 384 344 330"],
    ["separator", "elementSeparator", "1336 449 785 188"]
  ];
  const coverIconsMarkup = () => '<div class="journal-cover-content" data-panel="journal-cover-content">' + COVER_ICONS.map(([id, key, box]) =>
    `<button type="button" class="journal-cover-content-icon" data-journal-content="${id}" data-journal-action="cover-tool" data-journal-tool="${id}" data-journal-label="${key}" aria-controls="${id === "image" ? "journalImageFiles" : "journalShellContext"}" aria-haspopup="dialog" aria-describedby="journalCoverTip-${id}" disabled><svg viewBox="${box}" aria-hidden="true" focusable="false"><image href="assets/journal/accessories/golden-vintage-icon-collection.png" width="2172" height="724"/></svg><span id="journalCoverTip-${id}" class="journal-cover-tooltip" role="tooltip" data-journal-copy="${key}"></span></button>`
  ).join("") + '</div>';
  const t = (key, params) => root.MentorI18n.t("journalBookPrototype." + key, params);
  const updateText = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  let mounted = false, host, stage, canvas, context, surface, cover, status, saveStatus;
  let toggle, stop, download, retry, retrySave, editButton, doneButton, staticImage, clasp, recoveryActions;
  let penAddon, penButton, penCover, toolbarPen, penExpanded = false, penIntent = 0;
  let animation, view, shell, richEditor, session, mediaQuery, recoveryView;
  let compactActions, compactEdit, compactClose;
  let frames = [], loading = true, loadPromise = null, abortLoad = null, exportedMessage = false, editorError = null;
  let persistence = { status: "loading", ready: false, dirty: false, conflict: false };
  const hasText = () => Boolean(richEditor?.text());

  function renderPen(snapshot = animation?.getSnapshot()) {
    if (!penAddon || !snapshot) return;
    const open = snapshot.state === "open";
    const direct = Boolean(shell?.direct);
    const editState = view?.getSnapshot();
    if (!open && !penAddon.hidden) penIntent++;
    if (!open) penExpanded = false;
    if (!open) delete penAddon.dataset.motion;
    else if (penAddon.dataset.expanded !== String(penExpanded)) penAddon.dataset.motion = penExpanded ? "opening" : "closing";
    penAddon.hidden = !open || direct;
    penAddon.dataset.expanded = String(penExpanded);
    penButton.disabled = loading || !persistence.ready || Boolean(persistence.recovering);
    penButton.setAttribute("aria-expanded", String(penExpanded));
    const canUseTools = open && penExpanded && Boolean(editState?.canWrite);
    penCover.inert = !canUseTools;
    penCover.setAttribute("aria-hidden", String(!penExpanded));
    penCover.querySelectorAll('button[data-journal-action="cover-tool"]').forEach((button) => { button.disabled = !canUseTools; });
    const label = t(penExpanded ? "closePenCover" : "openPenCover");
    penButton.setAttribute("aria-label", label); penButton.title = label;
    const toolsExpanded = penExpanded || Boolean(shell?.getSnapshot().active);
    toolbarPen.hidden = !open || direct;
    toolbarPen.disabled = penButton.disabled;
    toolbarPen.dataset.expanded = String(toolsExpanded);
    toolbarPen.setAttribute("aria-expanded", String(toolsExpanded));
    const toolbarLabel = t(toolsExpanded ? "toolbarEditClose" : "toolbarEditOpen");
    toolbarPen.setAttribute("aria-label", toolbarLabel); toolbarPen.title = toolbarLabel;
    compactActions.hidden = !open || !direct;
    compactClose.disabled = penButton.disabled;
    compactEdit.disabled = penButton.disabled || Boolean(editState?.pendingExit);
    compactEdit.setAttribute("aria-pressed", String(editState?.mode === "editor"));
    updateText(compactEdit, t(editState?.pendingExit ? "saving" : editState?.canWrite ? "doneAction" : "editAction"));
  }
  function closePenCover(restoreFocus = false, focusTarget = penButton) {
    penIntent++;
    penExpanded = false; renderPen();
    if (!restoreFocus) delete penAddon.dataset.motion;
    if (restoreFocus && !focusTarget.closest("[hidden]") && document.body.dataset.activeView === "journal") focusTarget.focus({ preventScroll: true });
  }
  function openPenCover() {
    if (!view.edit()) return;
    penIntent++; penExpanded = true; renderPen();
  }
  async function finishPenEditing(focusTarget = penButton) {
    closePenCover(true, focusTarget);
    const intent = penIntent;
    const exited = await view.exitEditor();
    // Keep the draft and its controls available if saving failed. A newer open,
    // close or module change owns the UI instead of this completed operation.
    if (!exited && intent === penIntent && view.getSnapshot().mode === "editor" &&
        animation.getSnapshot().state === "open" && document.body.dataset.activeView === "journal") {
      penExpanded = true; renderPen();
    }
  }

  function renderPager(page = richEditor?.page) {
    if (!page) return;
    const open = animation?.getSnapshot().state === "open";
    stage.dataset.mobilePage = page.startPage % 2 ? "left" : "right";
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
    const returnFocus = reason === "exit-complete" && (document.activeElement === doneButton || surface.contains(document.activeElement)) && document.body.dataset.activeView === "journal";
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
    if (snapshot.mode === "reading" && penExpanded) closePenCover();
    else renderPen();
    if (returnFocus) (shell.direct ? compactEdit : penButton).focus({ preventScroll: true });
  }
  function renderPersistence() {
    const key = editorError ? "richEditError" : persistence.status === "error"
      ? (persistence.conflict ? "saveConflict" : persistence.ready ? "saveError" : "loadError")
      : ({ loading: "loadJournal", dirty: "unsaved", saving: "saving", saved: "saved" })[persistence.status];
    updateText(saveStatus, t(key || "loadJournal"));
    saveStatus.dataset.saveState = editorError ? "error" : persistence.status;
    saveStatus.hidden = !editorError && persistence.status !== "error";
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
  function closeBook() {
    richEditor?.pausePlayback();
    richEditor?.closeMediaCaptions();
    view.close(); animation.close(); session?.flush().catch(() => {}); session?.flushReadingAnchor();
    if (document.body.dataset.activeView === "journal") (animation.getSnapshot().state === "closed" ? cover : stage).focus({ preventScroll: true });
  }
  function stopOpening() {
    animation.cancel();
    (animation.getSnapshot().state === "open" ? penButton : cover).focus({ preventScroll: true });
  }
  function selectPage(side) {
    richEditor?.selectPage(side); shell?.setPage(side);
  }
  function imageBounds(image, index) {
    const boxes = [
      { x: 260, y: 45, width: 760, height: 760 },
      { x: 0, y: 0, width: 1280, height: 850 }
    ];
    const box = boxes[index];
    const scale = Math.min(box.width / image.naturalWidth, box.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
  }

  function draw(index, progress = 0) {
    const mix = bookOpacity(progress);
    surface.style.opacity = String(contentOpacity(progress));
    const endpoint = index < FRAME_URLS.length / 2 ? 0 : LAST_FRAME_INDEX;
    const selected = frames[index] ? index : frames[endpoint] ? endpoint : frames[0] ? 0 : LAST_FRAME_INDEX;
    const image = frames[selected];
    if (stage.dataset.bookFrame !== String(selected)) stage.dataset.bookFrame = String(selected);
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
    if (!image) return;
    const paint = (frame, frameIndex, opacity) => {
      if (!frame || opacity <= 0) return;
      const bounds = imageBounds(frame, frameIndex);
      context.globalAlpha = opacity;
      context.drawImage(frame, bounds.x, bounds.y, bounds.width, bounds.height);
    };
    // Ease only the timing: no intermediate artwork, tilt or blur layer.
    try {
      if (frames[0] && frames[LAST_FRAME_INDEX]) {
        paint(frames[0], 0, 1 - mix);
        paint(frames[LAST_FRAME_INDEX], LAST_FRAME_INDEX, mix);
      } else paint(image, selected, 1);
    } finally { context.globalAlpha = 1; }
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
    if (snapshot.reducedMotion || !snapshot.framesAvailable) {
      stage.style.setProperty("--journal-book-transition-duration", "0ms");
      stage.style.setProperty("--journal-book-size-delay", "0ms");
    }
    else if (snapshot.animating && previous !== snapshot.state) {
      const remaining = Math.abs(snapshot.target - snapshot.progress) * BOOK_DURATION;
      // Finish opening geometry before showing text; on close, fade text before
      // resizing its columns. These timings follow progress, including reversal.
      const delay = snapshot.state === "closing" ? Math.max(0, snapshot.progress - CONTENT_START) * BOOK_DURATION : 0;
      const resize = snapshot.state === "opening" ? Math.min(remaining, BOOK_DURATION * .6) : remaining - delay;
      stage.style.setProperty("--journal-book-transition-duration", `${resize}ms`);
      stage.style.setProperty("--journal-book-size-delay", `${delay}ms`);
    }
    stage.dataset.bookState = snapshot.state;
    if (previous !== snapshot.state) shell?.refreshLayout();
    host.dataset.ready = String(!loading && persistence.ready);
    host.dataset.animationMode = snapshot.framesAvailable ? "frames" : "static";
    host.setAttribute("aria-busy", String(loading || persistence.status === "loading"));
    surface.hidden = snapshot.state === "closed";
    // Measure the now-visible columns before their content starts fading in.
    // CSS stage scaling is included by the editor's renderedScale conversion.
    if (["opening", "open"].includes(snapshot.state) && previous !== snapshot.state) richEditor?.measure(false);
    surface.inert = snapshot.state !== "open";
    surface.setAttribute("aria-hidden", String(snapshot.state !== "open"));
    surface.style.opacity = String(contentOpacity(snapshot.progress));
    cover.hidden = snapshot.state !== "closed";
    clasp.hidden = snapshot.state !== "open" || !frames[LAST_FRAME_INDEX] || shell?.direct;
    clasp.disabled = loading || !persistence.ready;
    cover.disabled = toggle.disabled = loading || !persistence.ready;
    updateText(toggle, t(snapshot.target === 1 ? "closeAction" : "openAction"));
    toggle.setAttribute("aria-expanded", String(snapshot.state === "open"));
    stop.hidden = !snapshot.animating; download.disabled = !hasText();
    retry.hidden = loading || snapshot.framesAvailable;
    recoveryActions.hidden = retry.hidden && retrySave.hidden;
    renderMode(); renderPager(); renderStatus(snapshot); renderPen(snapshot);
    if (["opening", "open"].includes(snapshot.state) && previous !== snapshot.state) richEditor?.schedule(false);
    if (previous !== snapshot.state && document.body.dataset.activeView === "journal" && document.activeElement === stage) {
      if (snapshot.state === "open") (shell.direct ? compactEdit : penButton).focus({ preventScroll: true });
      else if (snapshot.state === "closed") cover.focus({ preventScroll: true });
    }
  }
  function renderLanguage() {
    if (!mounted) return;
    host.querySelectorAll("[data-journal-copy]").forEach((node) => { updateText(node, t(node.dataset.journalCopy)); });
    cover.setAttribute("aria-label", t("openAction")); canvas.setAttribute("aria-label", t("artwork"));
    host.querySelectorAll('button[data-journal-label]').forEach((button) => {
      button.setAttribute("aria-label", t(button.dataset.journalLabel));
      if (!button.querySelector('[role="tooltip"]')) button.title = t(button.dataset.journalLabel);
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
      draw(animation.getSnapshot().frameIndex, animation.getSnapshot().progress);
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
      '<div class="journal-book-controls journal-direct-actions" data-panel="journal-direct-actions" hidden>',
      '<button type="button" data-journal-action="compact-edit" aria-controls="journalBookPages"></button>',
      '<button type="button" data-journal-action="compact-close" data-journal-copy="closeAction"></button></div>',
      '<div class="journal-book-stage" data-panel="journal-book-stage" data-book-state="closed" tabindex="-1">',
      '<div class="journal-book-artwork-frame"><div class="journal-book-artwork">',
      '<canvas class="journal-book-canvas" width="1280" height="850" role="img"></canvas>',
      '<img class="journal-book-static" alt="" hidden /></div></div>',
      '<button class="journal-book-cover" type="button" data-journal-action="open" aria-controls="journalBookPages" disabled></button>',
      '<button class="journal-book-clasp" type="button" data-panel="journal-book-clasp" data-journal-action="close" data-journal-label="closeAction" aria-controls="journalBookPages" aria-describedby="journalClaspTip" hidden disabled>',
      '<span id="journalClaspTip" class="journal-cover-tooltip" role="tooltip" data-journal-copy="closeAction"></span></button>',
      '<div class="journal-book-pen-addon" data-panel="journal-pen-addon" data-expanded="false" hidden>',
      '<div id="journalPenCover" class="journal-book-pen-cover" data-panel="journal-pen-cover" aria-hidden="true">',
      '<svg viewBox="116 50 655 1659" preserveAspectRatio="none" aria-hidden="true" focusable="false"><image href="assets/journal/accessories/extended-leather-cover-panel.png" width="887" height="1774"/></svg>',
      coverIconsMarkup(), '</div>',
      '<button class="journal-book-pen" type="button" data-journal-action="pen-cover" aria-controls="journalPenCover" aria-expanded="false" disabled>',
      '<svg viewBox="348 70 190 1414" aria-hidden="true" focusable="false"><image href="assets/journal/accessories/golden-lotus-fountain-pen.png" width="887" height="1774"/></svg>',
      '</button></div>',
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
      '<div class="journal-book-controls" data-panel="journal-legacy-controls" hidden inert>',
      '<button type="button" data-journal-action="toggle" aria-controls="journalBookPages" disabled></button>',
      '<button id="journalBookEdit" type="button" data-journal-action="edit" aria-controls="journalBookPages" hidden></button>',
      '<button id="journalBookDone" type="button" data-journal-action="done-editing" aria-controls="journalBookPages" hidden></button>',
      '<button type="button" data-journal-action="stop" data-journal-copy="stop" hidden></button>',
      '<button type="button" data-journal-action="download" data-journal-copy="download" disabled></button></div>',
      '<div class="journal-book-controls" data-panel="journal-recovery-actions" hidden>',
      '<button type="button" data-journal-action="retry" data-journal-copy="retry" hidden></button>',
      '<button type="button" data-journal-action="retry-save" data-journal-copy="retrySave" hidden></button></div>'
    ].join("");
    stage = host.querySelector(".journal-book-stage"); canvas = host.querySelector("canvas"); context = canvas.getContext("2d");
    surface = host.querySelector(".journal-book-editor"); cover = host.querySelector(".journal-book-cover");
    clasp = host.querySelector('[data-panel="journal-book-clasp"]');
    recoveryActions = host.querySelector('[data-panel="journal-recovery-actions"]');
    penAddon = host.querySelector('[data-panel="journal-pen-addon"]'); penButton = host.querySelector('[data-journal-action="pen-cover"]');
    penCover = host.querySelector('[data-panel="journal-pen-cover"]');
    toolbarPen = host.querySelector('[data-journal-action="toolbar-pen"]');
    compactActions = host.querySelector('[data-panel="journal-direct-actions"]');
    compactEdit = host.querySelector('[data-journal-action="compact-edit"]');
    compactClose = host.querySelector('[data-journal-action="compact-close"]');
    penCover.querySelectorAll('button[data-journal-action="cover-tool"]').forEach((button) => {
      const resetFeedback = () => { delete button.dataset.feedbackDismissed; };
      button.addEventListener("pointerenter", resetFeedback);
      button.addEventListener("pointerleave", resetFeedback);
      button.addEventListener("blur", resetFeedback);
    });
    staticImage = host.querySelector(".journal-book-static");
    status = host.querySelector(".journal-book-status"); saveStatus = host.querySelector(".journal-book-save-status");
    const button = (action) => host.querySelector('[data-journal-action="' + action + '"]');
    toggle = button("toggle"); stop = button("stop"); download = button("download"); retry = button("retry"); retrySave = button("retry-save");
    editButton = button("edit"); doneButton = button("done-editing");
    recoveryView = new root.MentorJournalRecoveryView({ host, translate: t, getSession: () => session,
      backup: () => root.MentorIndexedDbAdmin.exportBackup({ allowJournalDrafts: true }) });
    shell = new root.MentorJournalEditorShell({
      host, stage, workspace: host.querySelector('[data-panel="journal-book-workspace"]'), translate: t, selectPage,
      onTypographyChange: () => { richEditor?.cancelPlacement(); richEditor?.schedule(Boolean(view?.getSnapshot().canWrite)); },
      onPresentationChange: () => animation?.setReducedMotion(mediaQuery.matches || shell.direct),
      turnPage: (delta) => richEditor?.turn(delta), executeCommand: (name, value) => richEditor?.execute(name, value),
      captureInsertionContext: () => richEditor?.captureInsertionContext(), clearInsertionContext: () => richEditor?.clearInsertionContext(),
      insertElement: (type, options) => richEditor?.insertElement(type, options), elementAction: (action, reference) => richEditor?.elementAction(action, reference), clearElementSelection: (focus) => richEditor?.clearElementSelection(focus),
      placementAction: (action, reference) => richEditor?.placementAction(action, reference),
      setPosition: (reference, values) => richEditor?.setPosition(reference, values), selectElement: (id) => richEditor?.selectElement(id),
      importAttachment: (file) => richEditor?.importAttachment(file),
      captureMediaContext: () => richEditor?.avContext(),
      importImages: (files, frameKey, draft) => richEditor?.importImages(files, frameKey, draft), updateImageCaption: (reference, caption) => richEditor?.updateImageCaption(reference, caption),
      captureImageEdit: (reference) => richEditor?.captureImageEdit(reference),
      getImageReference: (mediaId) => richEditor?.imageReferenceForMedia(mediaId),
      replaceImage: (reference, file, options) => richEditor?.replaceImage(reference, file, options),
      importAV: (file, kind) => richEditor?.importAV(file, kind), startRecording: () => richEditor?.startRecording(), stopRecording: () => richEditor?.stopRecording(), cancelRecording: () => richEditor?.cancelRecording(), insertRecording: () => richEditor?.insertRecording(),
      goSpread: (index) => richEditor?.goSpread(index), setNavigationTitle: (value) => richEditor?.setNavigationTitle(value), retryPosition: () => session?.flushReadingAnchor()
    });
    richEditor = new root.MentorJournalRichEditor({
      getScale: () => (shell.scale || 1) * (shell.pageScale || 1),
      isSinglePage: () => shell.direct,
      isPhotoFormOpen: () => shell.isPhotoFormOpen(),
      stage, viewport: host.querySelector(".journal-rich-viewport"), mount: host.querySelector(".journal-rich-mount"),
      translate: t, model: root.MentorJournalData.Model,
      getMedia: (owner, id) => session.getMedia(owner, id), getMediaContext: () => session?.getMediaContext(), stageMedia: (records, owner) => session.stageMedia(records, owner),
      onChange(document) { session.queueDocumentContent(document); exportedMessage = false; download.disabled = !hasText(); },
      onState(state) { shell.setEditorState(state); },
      onRecordingState(state) { shell.setRecordingState(state); },
      onLayout(page) { shell.setLayout(page); renderPager(page); },
      onDirectImageTransform() { if (!shell.isPhotoFormOpen()) shell.closeContext(false, { preserveSelection: true }); },
      onActivePageChange() { if (!shell.isPhotoFormOpen()) shell.closeContext(false, { preserveSelection: true }); },
      onReplaceImage(reference) { return shell.openImagePicker(reference); },
      onAnchor(anchor) { if (anchor) session?.queueReadingAnchor(anchor); },
      onError(error) { editorError = error?.code || error?.name || null; renderPersistence(); }
    });
    mediaQuery = root.matchMedia("(prefers-reduced-motion: reduce)");
    view = new root.MentorJournalViewState({ flush: () => session?.flush() || Promise.resolve(), isReady: () => persistence.ready, onChange: renderMode });
    animation = new root.JournalBookAnimation({ frameCount: FRAME_URLS.length, duration: BOOK_DURATION, continuous: true,
      framesAvailable: false, reducedMotion: mediaQuery.matches || shell.direct, onFrame: draw, onStateChange: update });
    mediaQuery.addEventListener("change", (event) => animation.setReducedMotion(event.matches || shell.direct));
    host.addEventListener("pointerdown", (event) => {
      if (root.MentorUIEvents.isTextEditingEvent(event)) return;
      const control = event.target.closest('button[data-journal-action="cover-tool"], button[data-journal-action="toolbar-pen"]');
      if (control && host.contains(control) && !control.disabled) event.preventDefault();
    });
    host.addEventListener("click", (event) => {
      if (root.MentorUIEvents.isTextEditingEvent(event)) return;
      const control = event.target.closest("button[data-journal-action]");
      if (!control || !host.contains(control) || control.disabled) return;
      const action = control.dataset.journalAction;
      if (action === "open" || action === "toggle") {
        exportedMessage = false;
        if (action === "open") { stage.focus({ preventScroll: true }); animation.open(); }
        else if (animation.getSnapshot().target === 1) closeBook(); else animation.open();
      } else if (action === "close" || action === "compact-close") {
        if (animation.getSnapshot().state === "open") closeBook();
      } else if (action === "compact-edit") {
        if (view.getSnapshot().canWrite) finishPenEditing(control);
        else if (view.edit()) richEditor.focus();
      } else if (action === "pen-cover" || action === "toolbar-pen") {
        if (animation.getSnapshot().state !== "open" || penAddon.hidden) return;
        const expanded = penExpanded || (action === "toolbar-pen" && shell.getSnapshot().active);
        if (expanded) finishPenEditing(control); else openPenCover();
      } else if (action === "cover-tool") {
        if (penExpanded && animation.getSnapshot().state === "open" && view.getSnapshot().canWrite) shell.openTool(control.dataset.journalTool, control);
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
      if (penExpanded) { event.preventDefault(); event.stopPropagation(); finishPenEditing(shell.direct ? compactEdit : toolbarPen.contains(event.target) ? toolbarPen : penButton); }
      else if (animation.getSnapshot().animating) stopOpening();
      else if (view.getSnapshot().mode === "editor") view.exitEditor();
      else if (animation.getSnapshot().state === "open") closeBook();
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
    activate() {
      if (!mounted) { mount(); return; }
      const restoring = shell.suspended;
      if (restoring) host.dataset.journalRestoring = "true";
      try {
        shell.activate(view.getSnapshot()); renderLanguage(); richEditor.schedule(false);
        // Commit the restored tool state before enabling user-triggered motion.
        if (restoring) root.getComputedStyle(toolbarPen).transform;
      } finally {
        if (restoring) delete host.dataset.journalRestoring;
      }
    },
    async deactivate() {
      if (!mounted) return true;
      closePenCover();
      shell.deactivate(); view.cancelPendingExit();
      richEditor.closeMediaCaptions();
      richEditor.clearInsertionContext(); richEditor.pausePlayback();
      const snapshot = animation.getSnapshot();
      if (snapshot.animating) animation.cancel({ snapTo: snapshot.target === 1 ? "open" : "closed" });
      try {
        if (view.getSnapshot().mode === "editor") {
          if (!await view.exitEditor()) {
            if (document.body.dataset.activeView === "journal") shell.activate(view.getSnapshot());
            return false;
          }
        } else await session?.flush();
        await session?.flushReadingAnchor();
        return true;
      }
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
