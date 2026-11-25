(function (root) {
  "use strict";
  const tools = [
    ["heading", "shellHeading", "M5 4v16M19 4v16M5 12h14"],
    ["image", "shellImage", "M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M8 7h.01"],
    ["audio", "shellAudio", "M9 18V5l11-2v13M9 7l11-2M9 18c0 4-6 4-6 1s6-4 6-1M20 16c0 4-6 4-6 1s6-4 6-1"],
    ["video", "shellVideo", "M3 5h12v14H3zM15 10l6-4v12l-6-4"],
    ["symbols", "shellSymbols", "m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z"],
    ["quote", "shellQuote", "M4 6h6v7H4zM14 6h6v7h-6zM10 13c0 4-2 5-5 5M20 13c0 4-2 5-5 5"],
    ["drawing", "shellDrawing", "m4 16 12-12 4 4L8 20H4zM13 7l4 4"],
    ["attachment", "shellAttachment", "m8 12 6-6c4-4 9 1 5 5L9 21c-6 5-12-2-7-7l10-10M8 12l-3 3c-2 2 1 5 3 3l8-8"],
    ["separator", "elementSeparator", "M3 12h18"]
  ];
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
  const toolButton = ([id, key, path]) => `<button type="button" data-journal-shell-action="tool" data-shell-tool="${id}" data-shell-label="${key}" ${id === "image" ? 'aria-controls="journalImageFiles"' : 'aria-haspopup="dialog" aria-controls="journalShellContext"'}>${icon(path)}</button>`;
  const commandButton = (command, key, label, arg = "") => `<button type="button" data-journal-rich-command="${command}" data-rich-arg="${arg}" data-shell-label="${key}">${label}</button>`;

  class JournalEditorShell {
    static markup() {
      return `<div class="journal-editor-shell" data-panel="journal-editor-shell" data-shell-layout="compact" hidden>
        <div class="journal-shell-top-tools" data-panel="journal-top-tools" hidden>
        <div class="journal-shell-creation" data-panel="journal-creation-tools" role="toolbar" data-shell-label="shellCreation">
          <button type="button" data-journal-shell-action="choose" data-shell-label="shellChoose" aria-haspopup="dialog" aria-controls="journalShellContext">${icon("M12 5v14M5 12h14")}</button>
          ${tools.map(toolButton).join("")}
        </div>
        <div class="journal-shell-format" data-panel="journal-format-tools" role="toolbar" data-shell-label="shellFormatting" aria-describedby="journalShellFormatNote">
          <select data-shell-label="richBlock" data-journal-rich-value="block"><option value="paragraph" data-shell-copy="richParagraph"></option>${[1,2,3,4,5,6].map((n) => `<option value="h${n}" data-shell-copy="richHeading${n}"></option>`).join("")}</select>
          <select data-shell-label="shellFont" data-journal-rich-value="fontFamily"><option value="" data-shell-copy="shellFontValue"></option>${root.MentorJournalRichText.fonts.map((font) => `<option value="${font}" data-shell-copy="richFont${font.replace(/ /g, "")}"></option>`).join("")}</select>
          <select data-shell-label="shellSize" data-journal-rich-value="fontSize"><option value="" data-shell-copy="shellSizeValue"></option>${[12,14,16,18,20,24,28,32,36].map((n) => `<option value="${n}">${n}</option>`).join("")}</select>
          ${commandButton("bold", "shellBold", "<b>B</b>")}${commandButton("italic", "shellItalic", "<i>I</i>")}${commandButton("underline", "shellUnderline", "<u>U</u>")}
          ${commandButton("alignment", "shellAlignLeft", icon("M4 5h16M4 10h10M4 15h16M4 20h10"), "left")}${commandButton("alignment", "shellAlignCenter", icon("M4 5h16M7 10h10M4 15h16M7 20h10"), "center")}
          ${commandButton("alignment", "shellAlignRight", icon("M4 5h16M10 10h10M4 15h16M10 20h10"), "right")}${commandButton("alignment", "shellJustify", icon("M4 5h16M4 10h16M4 15h16M4 20h16"), "justify")}
          ${commandButton("bulletList", "shellBullets", icon("M9 5h12M9 12h12M9 19h12M3 5h.01M3 12h.01M3 19h.01"))}${commandButton("orderedList", "shellNumbered", icon("M10 5h11M10 12h11M10 19h11M3 4h2v5M3 14h3l-3 6h3"))}
          ${commandButton("quote", "shellQuote", icon(tools[5][2]))}<input type="color" value="#4a2c16" data-shell-label="shellColor" data-journal-rich-value="color" />
          ${commandButton("undo", "shellUndo", icon("M8 4 3 9l5 5M3 9h12c8 0 8 11 0 11"))}${commandButton("redo", "shellRedo", icon("m16 4 5 5-5 5M21 9H9c-8 0-8 11 0 11"))}
          ${commandButton("pageBreak", "richPageBreak", icon("M5 3v6M19 3v6M3 12h4m3 0h4m3 0h4M5 15v6M19 15v6"))}
          <span id="journalShellFormatNote" class="journal-shell-sr" data-shell-copy="shellFormatFuture"></span>
        </div>
        </div>
        <button type="button" class="journal-shell-nav-toggle" data-journal-shell-action="navigation" data-shell-label="shellNavigation" aria-controls="journalShellNavigation">${icon("M4 4h16v16H4zM9 4v16M13 9h4M13 13h4")}<span data-shell-copy="shellNavigation"></span></button>
        <nav id="journalShellNavigation" class="journal-shell-navigation" data-panel="journal-navigation" data-shell-label="shellNavigation" hidden>
          <small data-panel="journal-current-spread"></small>
          <div class="journal-shell-spreads" data-panel="journal-spreads"></div>
          <div class="journal-shell-page-choice" role="group" data-shell-label="shellPageChoice">
            <button type="button" data-journal-shell-action="page-left" data-shell-copy="leftPage"></button>
            <button type="button" data-journal-shell-action="page-right" data-shell-copy="rightPage"></button>
          </div>
          <p data-panel="journal-page-count"></p>
          <div class="journal-shell-nav-arrows"><button type="button" data-journal-shell-action="previous" data-shell-label="shellPrevious">←</button><button type="button" data-journal-shell-action="next" data-shell-label="shellNext">→</button></div>
          <div data-panel="journal-section-title" class="journal-shell-section-title">
            <label for="journalSectionTitle" data-shell-copy="richSectionTitle"></label>
            <input id="journalSectionTitle" type="text" maxlength="120" autocomplete="off" data-shell-label="richSectionTitle" />
            <button type="button" data-journal-shell-action="title" data-shell-copy="richSaveTitle"></button>
            <small data-shell-copy="richSectionHint"></small>
          </div>
          <small data-panel="journal-reading-error" role="status" hidden data-shell-copy="richReadingError"></small>
          <button type="button" data-journal-shell-action="retry-position" data-shell-copy="richRetryPosition" hidden></button>
          <button type="button" data-shell-copy="shellSearch" disabled></button>
          <button type="button" data-shell-copy="shellDates" disabled></button>
          <button type="button" data-shell-copy="shellTags" disabled></button>
          <small data-shell-copy="shellUnavailable"></small>
        </nav>
        <section id="journalShellContext" class="journal-shell-context" data-panel="journal-tool-context" role="dialog" aria-labelledby="journalShellContextTitle" aria-describedby="journalShellContextNote" hidden>
          <div class="journal-shell-context-heading"><strong id="journalShellContextTitle"></strong><button type="button" data-journal-shell-action="close-context" data-shell-label="shellClose">×</button></div>
          <div class="journal-shell-chooser" data-panel="journal-tool-chooser">${tools.map(toolButton).join("")}</div>
          <p id="journalShellContextNote" data-shell-copy="shellToolFuture"></p>
          <div data-panel="journal-layer-picker" class="journal-shell-placement" hidden>
            <label for="journalLayerPick" data-shell-copy="layerPick"></label>
            <select id="journalLayerPick" data-shell-label="layerPick"></select>
            <button type="button" data-journal-shell-action="layer-select" data-shell-copy="placementSelect"></button>
          </div>
          <div data-panel="journal-attachment-upload" class="journal-shell-image-upload" hidden>
            <label for="journalAttachmentFile" data-shell-copy="attachmentChoose"></label>
            <input id="journalAttachmentFile" type="file" accept=".pdf,.txt,application/pdf,text/plain" data-shell-label="attachmentChoose" />
            <small data-shell-copy="attachmentLimits"></small>
            <span data-panel="journal-attachment-status" role="status"></span>
          </div>
          <div data-panel="journal-drawing-composer" class="journal-shell-drawing" hidden>
            <div class="journal-drawing-tools">
              <label for="journalDrawingColor" data-shell-copy="drawingColor"></label><input id="journalDrawingColor" type="color" value="#4a2c16" data-shell-label="drawingColor" />
              <label for="journalDrawingWidth" data-shell-copy="drawingWidth"></label><select id="journalDrawingWidth" data-shell-label="drawingWidth">${[1,3,6,12].map((width) => `<option value="${width}">${width}</option>`).join("")}</select>
            </div>
            <canvas width="1000" height="700" tabindex="0" data-panel="journal-drawing-canvas" data-shell-label="drawingCanvas"></canvas>
            <div class="journal-drawing-tools">
              <button type="button" data-journal-shell-action="drawing-undo" data-shell-copy="shellUndo"></button>
              <button type="button" data-journal-shell-action="drawing-clear" data-shell-copy="drawingClear"></button>
              <button type="button" data-journal-shell-action="drawing-insert" data-shell-copy="elementInsert"></button>
              <button type="button" data-journal-shell-action="drawing-cancel" data-shell-copy="shellClose"></button>
            </div>
            <small data-shell-copy="drawingHint"></small><span data-panel="journal-drawing-status" role="status"></span>
          </div>
          <div data-panel="journal-symbol-picker" class="journal-shell-symbol-picker" role="group" data-shell-label="symbolChoose" hidden>
            ${Object.entries(root.MentorJournalData.MediaPolicy.SYMBOLS).map(([key, glyph]) => `<button type="button" data-journal-shell-action="insert-symbol" data-symbol-key="${key}" data-shell-label="symbol${key}">${glyph}</button>`).join("")}
          </div>
          <div data-panel="journal-av-upload" class="journal-shell-image-upload" hidden>
            <label for="journalAVFile" data-shell-copy="avChoose"></label>
            <input id="journalAVFile" type="file" data-shell-label="avChoose" />
            <small data-panel="journal-av-limits"></small>
            <p data-panel="journal-av-status" role="status" hidden></p>
          </div>
          <div data-panel="journal-audio-recording" class="journal-shell-image-upload" hidden>
            <button type="button" data-journal-shell-action="record-start" data-shell-copy="recordStart"></button>
            <button type="button" data-journal-shell-action="record-stop" data-shell-copy="recordStop" hidden></button>
            <audio controls preload="metadata" data-panel="journal-recording-preview" hidden></audio>
            <button type="button" data-journal-shell-action="record-insert" data-shell-copy="recordInsert" hidden></button>
            <button type="button" data-journal-shell-action="record-cancel" data-shell-copy="recordCancel" hidden></button>
            <small data-panel="journal-recording-status" role="status"></small>
          </div>
          <button type="button" class="journal-shell-insert" data-journal-shell-action="apply-tool" data-shell-copy="shellInsert" disabled></button>
          <div class="journal-shell-element-actions" data-panel="journal-element-actions" role="toolbar" data-shell-label="elementActions" hidden>
            <button type="button" data-journal-shell-action="duplicate-element" data-shell-copy="elementDuplicate"></button>
            <button type="button" data-journal-shell-action="delete-element" data-shell-copy="elementDelete"></button>
          </div>
          <div data-panel="journal-placement-options" class="journal-shell-placement" hidden>
            <button type="button" data-journal-shell-action="placement-free" data-shell-copy="placementFree"></button>
            <button type="button" data-journal-shell-action="placement-flow" data-shell-copy="placementFlow"></button>
            <button type="button" data-journal-shell-action="placement-ratio" data-shell-copy="placementRatio" aria-pressed="false"></button>
            <button type="button" data-journal-shell-action="placement-lock" data-shell-copy="placementLock" aria-pressed="false"></button>
            <button type="button" data-journal-shell-action="placement-layer-up" data-shell-copy="layerUp"></button>
            <button type="button" data-journal-shell-action="placement-layer-down" data-shell-copy="layerDown"></button>
            <div class="journal-position-fields" data-panel="journal-position-fields">
              ${["x", "y", "width", "height", "zIndex"].map((name) => `<label><span data-shell-copy="position${name}"></span><input type="number" min="0" max="${name === "zIndex" ? "1000" : "100"}" step="${name === "zIndex" ? "1" : "0.1"}" data-journal-position="${name}" data-shell-label="position${name}" /></label>`).join("")}
              <button type="button" data-journal-shell-action="placement-apply" data-shell-copy="richApply"></button>
            </div>
            <div class="journal-position-align" data-panel="journal-position-align">
              ${["left", "center", "right", "top", "middle", "bottom"].map((name) => `<button type="button" data-journal-shell-action="placement-align-${name}" data-shell-copy="align${name}"></button>`).join("")}
            </div>
            <small data-shell-copy="placementLockHint"></small>
            <span data-panel="journal-position-error" role="status" hidden data-shell-copy="positionInvalid"></span>
            <small data-shell-copy="placementHint"></small>
          </div>
          <div data-panel="journal-image-caption-editor" class="journal-shell-caption-editor" hidden>
            <label for="journalImageCaption" data-shell-copy="imageCaption"></label>
            <textarea id="journalImageCaption" maxlength="${root.MentorJournalData.MediaPolicy.LIMITS.maxCaptionLength}" rows="3" data-shell-label="imageCaption"></textarea>
            <button type="button" data-journal-shell-action="save-caption" data-shell-copy="imageCaptionSave"></button>
          </div>
        </section>
        <input id="journalImageFiles" type="file" multiple accept="${root.MentorJournalData.MediaPolicy.MIME_TYPES.join(",")}" data-shell-label="imageChoose" hidden />
        <p class="journal-photo-status" data-panel="journal-image-upload-status" role="status" hidden></p>
      </div>`;
    }
    constructor(options) {
      this.host = options.host;
      this.workspace = options.workspace;
      this.stage = options.stage;
      this.translate = options.translate;
      this.selectPage = options.selectPage;
      this.turnPage = options.turnPage || (() => {});
      this.executeCommand = options.executeCommand || (() => false);
      this.captureInsertionContext = options.captureInsertionContext || (() => false);
      this.clearInsertionContext = options.clearInsertionContext || (() => {});
      this.insertElement = options.insertElement || (() => false);
      this.elementAction = options.elementAction || (() => false);
      this.placementAction = options.placementAction || (() => false);
      this.setPosition = options.setPosition || (() => false); this.selectElement = options.selectElement || (() => false);
      this.importAttachment = options.importAttachment || (() => Promise.resolve(false));
      this.captureMediaContext = options.captureMediaContext || (() => ({ isCurrent: () => false }));
      this.positionDrafts = new Map(); this.positionError = false;
      this.clearElementSelection = options.clearElementSelection || (() => {});
      this.importImages = options.importImages || (() => Promise.resolve(false));
      this.replaceImage = options.replaceImage || (() => Promise.resolve(false));
      this.updateImageCaption = options.updateImageCaption || (() => false);
      this.importAV = options.importAV || (() => Promise.resolve(false));
      this.startRecording = options.startRecording || (() => {}); this.stopRecording = options.stopRecording || (() => {});
      this.cancelRecording = options.cancelRecording || (() => {}); this.insertRecording = options.insertRecording || (() => Promise.resolve(false));
      this.recording = { status: "idle" };
      this.captionDrafts = new Map(); this.uploadIntent = 0; this.uploadBusy = false; this.uploadError = null;
      this.goSpread = options.goSpread || (() => {});
      this.setNavigationTitle = options.setNavigationTitle || (() => false);
      this.retryPosition = options.retryPosition || (() => {});
      this.titleDrafts = new Map(); this.browsing = false;
      this.editorState = { enabled: false };
      this.pagination = { index: 0, count: 1, startPage: 1, endPage: 2, columns: 2 };
      this.document = options.document || root.document;
      this.shell = this.host.querySelector('[data-panel="journal-editor-shell"]');
      this.context = this.shell.querySelector('[data-panel="journal-tool-context"]');
      this.navigation = this.shell.querySelector('[data-panel="journal-navigation"]');
      this.chooser = this.shell.querySelector('[data-panel="journal-tool-chooser"]');
      this.contextTitle = this.shell.querySelector("#journalShellContextTitle");
      this.closeButton = this.shell.querySelector('[data-journal-shell-action="close-context"]');
      this.navButton = this.shell.querySelector('[data-journal-shell-action="navigation"]');
      this.titleInput = this.shell.querySelector("#journalSectionTitle");
      this.imageInput = this.shell.querySelector("#journalImageFiles");
      this.imageInput.addEventListener("cancel", () => { this.cancelUpload(); this.clearInsertionContext(); this.render(); });
      this.avInput = this.shell.querySelector("#journalAVFile");
      this.recordPreview = this.shell.querySelector('[data-panel="journal-recording-preview"]');
      this.captionInput = this.shell.querySelector("#journalImageCaption");
      this.attachmentInput = this.shell.querySelector("#journalAttachmentFile");
      this.layerPick = this.shell.querySelector("#journalLayerPick");
      this.input = (event) => {
        if (event.target === this.titleInput && this.pagination.titleNodeId) this.titleDrafts.set(this.pagination.titleNodeId, this.titleInput.value);
        if (event.target === this.captionInput && this.editorState.selectedElement) this.captionDrafts.set(this.captionKey(), this.captionInput.value);
        if (event.target.matches?.("input[data-journal-position]") && this.editorState.selectedElement) {
          this.positionDrafts.set(this.captionKey(), Object.fromEntries([...this.shell.querySelectorAll("input[data-journal-position]")].map((input) => [input.dataset.journalPosition, input.value])));
        }
      };
      this.host.addEventListener("input", this.input);
      this.active = false;
      this.wide = false;
      this.navigationOpen = false;
      this.popover = null;
      this.trigger = null;
      this.mode = "closed";
      this.page = "left";
      this.listening = false;
      this.destroyed = false;
      this.suspended = false;
      this.click = this.handleClick.bind(this);
      this.keydown = this.handleKeydown.bind(this);
      this.outside = this.handleOutside.bind(this);
      this.host.addEventListener("click", this.click);
      this.host.addEventListener("keydown", this.keydown, true);
      this.pointer = (event) => {
        const button = event.target.closest?.("button[data-journal-rich-command]");
        if (this.active && button && this.shell.contains(button) && !button.disabled) event.preventDefault();
      };
      this.change = (event) => this.handleChange(event);
      this.host.addEventListener("pointerdown", this.pointer);
      this.host.addEventListener("change", this.change);
      this.observer = typeof root.ResizeObserver === "function" ? new root.ResizeObserver(() => this.refreshLayout()) : null;
      this.observer?.observe(this.workspace);
      this.observer?.observe(this.stage);
      const sidebar = this.document.getElementById("mentorSidebar");
      if (sidebar) this.observer?.observe(sidebar);
      this.refreshLayout();
      this.renderLanguage();
    }
    getSnapshot() {
      return { active: this.active, layout: this.wide ? "wide" : "compact", popover: this.popover, navigationOpen: this.navigationOpen, page: this.page, spread: this.pagination.startPage + "-" + this.pagination.endPage };
    }
    refreshLayout() {
      if (this.destroyed) return;
      const width = this.workspace.clientWidth, bookWidth = this.stage.clientWidth;
      const sidebar = this.document.getElementById("mentorSidebar")?.getBoundingClientRect();
      const viewportWidth = this.document.documentElement.clientWidth || root.innerWidth;
      const previousOffset = parseFloat(this.workspace.style.getPropertyValue("--journal-center-offset")) || 0;
      const workspaceLeft = this.workspace.getBoundingClientRect().left - previousOffset;
      const centerOffset = width > 0 && root.innerWidth > 760 && sidebar?.width > 0
        ? (Math.max(0, Math.min(viewportWidth, sidebar.right)) + viewportWidth) / 2 - workspaceLeft - width / 2 : 0;
      this.workspace.style.setProperty("--journal-center-offset", `${centerOffset}px`);
      const margin = Math.max(0, (width - bookWidth) / 2);
      const leftMargin = margin, rightMargin = margin;
      const safeLeft = root.innerWidth > 760 && sidebar?.width > 0 ? sidebar.right + 8 : 8;
      const leftSpace = Math.max(0, this.workspace.getBoundingClientRect().left + leftMargin - safeLeft);
      // Center the pen on the cover's left edge while keeping both clear of navigation.
      const penWidth = Math.max(root.innerWidth <= 680 ? 24 : 28, bookWidth * (850 / 1280) * .5 * (190 / 1414));
      const penCoverWidth = bookWidth * (850 / 1280) * .74 * (655 / 1659);
      // Reveal the full panel up to the book's left edge, leaving 8px tucked behind it.
      const penCoverLeft = Math.max(bookWidth * .05 + 8 - penCoverWidth, penWidth / 2 - leftSpace);
      this.stage.style.setProperty("--journal-pen-half-width", `${penWidth / 2}px`);
      this.stage.style.setProperty("--journal-pen-open-left", `${penCoverLeft - penWidth / 2}px`);
      this.stage.style.setProperty("--journal-pen-cover-left", `${penCoverLeft}px`);
      const center = leftMargin + bookWidth / 2;
      const navigationLeft = Math.max(0, leftMargin + bookWidth + 8 - 50);
      const navigationSpace = Math.max(0, width - navigationLeft);
      const viewportSpace = Math.max(0, root.innerWidth - this.workspace.getBoundingClientRect().left - navigationLeft - 12);
      this.shell.style.setProperty("--journal-book-center", `${center}px`);
      this.shell.style.setProperty("--journal-tools-max-width", `${Math.max(0, 2 * Math.min(center, width - center))}px`);
      this.shell.style.setProperty("--journal-navigation-left", `${navigationLeft}px`);
      this.shell.style.setProperty("--journal-navigation-panel-left", `${navigationLeft + 20}px`);
      this.shell.style.setProperty("--journal-navigation-width", `${Math.max(0, Math.min(360, Math.max(navigationSpace, viewportSpace)) - 20)}px`);
      this.shell.style.setProperty("--journal-book-top", `${this.stage.offsetTop}px`);
      this.shell.style.setProperty("--journal-navigation-top", `${this.stage.offsetTop + 50}px`);
      this.shell.dataset.navigationPlacement = bookWidth > 0 && navigationSpace >= 128 ? "side" : "compact";
      // Without size observation keep the compact layout: a growing book must
      // never run into rails positioned from an earlier width measurement.
      const wide = Boolean(this.observer) && width >= 1100 && bookWidth > 0 && leftMargin >= 152 && rightMargin >= 152;
      this.shell.style.setProperty("--journal-shell-left", `${Math.max(0, leftMargin - 76)}px`);
      this.shell.style.setProperty("--journal-shell-right", `${Math.max(0, rightMargin - 136)}px`);
      this.shell.style.setProperty("--journal-shell-context-left", `${Math.max(0, leftMargin - 224)}px`);
      if (wide !== this.wide) {
        this.wide = wide;
        this.popover = null;
        // Geometry chooses panel placement; opening it is an explicit user action.
      }
      this.render();
    }
    update(snapshot) {
      if (this.destroyed) return;
      this.mode = snapshot.mode;
      this.browsing = !this.suspended && ["reading", "editor"].includes(snapshot.mode);
      this.active = !this.suspended && snapshot.mode === "editor" && snapshot.canWrite && !snapshot.pendingExit;
      if (!this.active) { this.popover = null; this.clearInsertionContext(); this.cancelUpload(); }
      if (!this.browsing) this.navigationOpen = false;
      this.render();
    }
    setPage(page) {
      this.page = page;
      this.shell.querySelectorAll('[data-journal-shell-action="page-left"], [data-journal-shell-action="page-right"]').forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.journalShellAction === `page-${page}`));
      });
    }
    setEditorState(state) {
      const previous = this.editorState.selectedElement?.nodeId;
      if (this.editorState.selectedElement?.journalId !== state.selectedElement?.journalId) { this.captionDrafts.clear(); this.positionDrafts.clear(); }
      if (previous !== state.selectedElement?.nodeId) this.positionError = false;
      this.editorState = state;
      if (this.active && state.selectedElement?.nodeId && state.selectedElement.nodeId !== previous) {
        this.cancelUpload(); this.clearInsertionContext(); this.popover = state.selectedElement.type === "journal_image" ? null : "element"; this.trigger = null;
      } else if (this.popover === "element" && !state.selectedElement) this.popover = null;
      this.render();
    }
    captionKey() { const ref = this.editorState.selectedElement; return ref ? `${ref.journalId}:${ref.nodeId}` : ""; }
    cancelUpload() { this.uploadIntent++; this.uploadBusy = false; this.uploadError = null; this.imagePicking = false; this.imageReplacement = null; this.imageInput.value = ""; this.avInput.value = ""; this.attachmentInput.value = ""; this.drawing?.reset(); }
    openImagePicker(reference = null) {
      if (!this.active || this.uploadBusy) return false;
      this.cancelUpload(); this.clearInsertionContext();
      if (!reference && !this.captureInsertionContext()) return false;
      this.imagePicking = true; this.imageReplacement = reference;
      this.popover = null; this.trigger = null;
      this.imageInput.multiple = !reference; this.imageInput.value = "";
      this.render(); this.imageInput.click(); return true;
    }
    ensureDrawing() {
      if (this.drawing) return;
      this.drawing = new root.MentorJournalDrawingComposer({ canvas: this.shell.querySelector('[data-panel="journal-drawing-canvas"]'),
        isEnabled: () => this.active && this.popover === "drawing" && !this.uploadBusy,
        getStyle: () => ({ color: this.shell.querySelector("#journalDrawingColor").value, width: this.shell.querySelector("#journalDrawingWidth").value }),
        onState: (state) => { this.drawingState = state; this.renderDrawing(); } });
    }
    renderDrawing() {
      const state = this.drawingState || { empty: true };
      ["undo", "clear", "insert"].forEach((name) => { this.shell.querySelector(`[data-journal-shell-action="drawing-${name}"]`).disabled = !this.active || this.uploadBusy || state.empty || state.active; });
      this.shell.querySelector('[data-panel="journal-drawing-status"]').textContent = this.translate(this.uploadError || (this.uploadBusy ? "imagePreparing" : state.limited ? "drawingLimit" : "drawingReady"));
    }
    async insertDrawing() {
      if (this.uploadBusy || this.popover !== "drawing" || !this.active || !this.drawing) return;
      const context = this.captureMediaContext(), intent = ++this.uploadIntent;
      const sameUI = () => intent === this.uploadIntent && this.active && this.popover === "drawing";
      const current = () => sameUI() && context.isCurrent();
      this.uploadBusy = true; this.uploadError = null; this.render();
      try {
        const blob = await this.drawing.exportPNG(current); if (!current()) return;
        const inserted = await this.importImages([blob]); if (!sameUI()) return;
        if (inserted) this.closeContext(); else this.uploadError = "drawingError";
      } catch (_) { if (current()) this.uploadError = "drawingError"; }
      finally { if (intent === this.uploadIntent) { this.uploadBusy = false; this.render(); } }
    }
    async handleAttachment() {
      const file = this.attachmentInput.files?.[0]; if (!file || this.uploadBusy || this.popover !== "attachment" || !this.active) return;
      const intent = ++this.uploadIntent; this.uploadBusy = true; this.uploadError = null; this.render();
      try { const inserted = await this.importAttachment(file); if (intent !== this.uploadIntent) return;
        if (inserted) this.closeContext(); else this.uploadError = "attachmentError";
      } catch (_) { if (intent === this.uploadIntent) this.uploadError = "attachmentError"; }
      finally { if (intent === this.uploadIntent) { this.uploadBusy = false; this.attachmentInput.value = ""; this.render(); } }
    }
    setRecordingState(state) { this.recording = state; this.render(); }
    async handleAVImport(recorded = false) {
      const kind = this.popover, file = this.avInput.files?.[0];
      if (!this.active || this.uploadBusy || !["audio", "video"].includes(kind) || (!recorded && !file)) return;
      const intent = ++this.uploadIntent; this.uploadBusy = true; this.uploadError = null; this.render();
      try {
        const inserted = await (recorded ? this.insertRecording() : this.importAV(file, kind));
        if (intent !== this.uploadIntent) return;
        if (inserted) this.closeContext(false); else this.uploadError = "avImportError";
      } catch (error) {
        if (intent === this.uploadIntent) this.uploadError = error.code === "JOURNAL_MEDIA_CONTEXT_EXPIRED" ? "imageCancelled" : "avImportError";
      } finally { if (intent === this.uploadIntent) { this.uploadBusy = false; this.avInput.value = ""; this.render(); } }
    }
    renderRecording() {
      const state = this.recording, busy = ["requesting", "recording", "stopping", "preparing"].includes(state.status);
      this.shell.querySelector('[data-panel="journal-audio-recording"]').hidden = this.popover !== "audio";
      const button = (name) => this.shell.querySelector(`[data-journal-shell-action="record-${name}"]`);
      button("start").hidden = !["idle", "error"].includes(state.status); button("start").disabled = this.uploadBusy || !this.active;
      button("stop").hidden = state.status !== "recording";
      button("insert").hidden = state.status !== "preview"; button("insert").disabled = this.uploadBusy;
      button("cancel").hidden = ["idle", "error"].includes(state.status);
      const url = state.url || "";
      if ((this.recordPreview.getAttribute("src") || "") !== url) {
        try { this.recordPreview.pause(); } catch (_) {}
        if (url) this.recordPreview.src = url; else this.recordPreview.removeAttribute("src");
        try { this.recordPreview.load(); } catch (_) {}
      }
      this.recordPreview.hidden = !url;
      this.avInput.disabled = !this.active || this.uploadBusy || busy || state.status === "preview";
      const key = state.status === "error" ? state.error === "JOURNAL_RECORDING_DENIED" ? "recordDenied" : state.error === "JOURNAL_RECORDING_UNSUPPORTED" ? "recordUnsupported" : "recordFailed" : `recordState${state.status}`;
      this.shell.querySelector('[data-panel="journal-recording-status"]').textContent = `${this.translate(key)}${state.elapsed ? ` · ${root.MentorJournalAVViews.time(state.elapsed)}` : ""}${state.limit ? ` · ${this.translate("recordLimit")}` : ""}`;
    }
    async handleImageFiles() {
      const files = Array.from(this.imageInput.files || []);
      if (!files.length || this.uploadBusy || !this.imagePicking) return;
      const replacement = this.imageReplacement;
      const intent = ++this.uploadIntent;
      this.uploadBusy = true; this.uploadError = null; this.render();
      try {
        const inserted = await (replacement ? this.replaceImage(replacement, files[0]) : this.importImages(files));
        if (intent !== this.uploadIntent) return;
        if (inserted) this.closeContext(false, { preserveSelection: true });
        else this.uploadError = "imageImportError";
      } catch (error) {
        if (intent !== this.uploadIntent) return;
        this.uploadError = error?.code === "JOURNAL_MEDIA_CONTEXT_EXPIRED" ? "imageCancelled" : error?.code === "JOURNAL_MEDIA_INVALID" ? "imageInvalid" : error?.code === "JOURNAL_IMAGE_INSERT_UNSUPPORTED" ? "imageInsertUnsupported" : "imageImportError";
      } finally {
        if (intent === this.uploadIntent) { this.uploadBusy = false; this.imageInput.value = ""; this.render(); }
      }
    }
    setLayout(page) {
      if (page.journalId && this.pagination.journalId && page.journalId !== this.pagination.journalId) {
        this.titleDrafts.clear(); this.titleInput.dataset.nodeId = "";
      }
      this.pagination = page;
      if (page.visibleColumns === 1) this.page = page.startPage % 2 === 0 ? "right" : "left";
      this.render();
    }
    setReadingError(error) {
      this.shell.querySelector('[data-panel="journal-reading-error"]').hidden = !error;
      this.shell.querySelector('[data-journal-shell-action="retry-position"]').hidden = !error;
    }
    renderSpreads() {
      const p = this.pagination, list = this.shell.querySelector('[data-panel="journal-spreads"]');
      const pairs = p.spreads || [{ index: 0, from: 1, to: 2 }];
      const existing = new Map([...list.children].map((node) => [Number(node.dataset.spreadIndex), node]));
      pairs.forEach((pair) => {
        let button = existing.get(pair.index);
        if (!button) {
          button = this.document.createElement("button"); button.type = "button";
          button.dataset.journalShellAction = "spread"; button.dataset.spreadIndex = String(pair.index);
          list.append(button);
        }
        existing.delete(pair.index);
        const label = this.translate("richPages", { from: pair.from, to: pair.to });
        const text = pair.title ? `${label} · ${pair.title}` : label;
        if (button.textContent !== text) button.textContent = text;
        if (pair.index === (p.spreadIndex || 0)) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
      });
      existing.forEach((node) => node.remove());
      const id = p.titleNodeId;
      // Preserve the draft and the input node across autosave, reflow and language changes.
      if (this.titleInput.dataset.nodeId !== id || this.document.activeElement !== this.titleInput) this.titleInput.value = this.titleDrafts.get(id) ?? p.navigationTitle ?? "";
      this.titleInput.dataset.nodeId = id || "";
      this.titleInput.disabled = !this.active || !id;
      this.shell.querySelector('[data-journal-shell-action="title"]').disabled = !this.active || !id;
    }
    pageLabel() {
      const p = this.pagination;
      return this.translate(p.startPage === p.endPage ? "richPage" : "richPages", { from: p.startPage, to: p.endPage });
    }
    renderEditorState() {
      const state = this.editorState;
      this.shell.querySelectorAll("[data-journal-rich-command]").forEach((button) => {
        const name = button.dataset.journalRichCommand;
        button.disabled = !this.active || !state.enabled || (name === "undo" && !state.canUndo) || (name === "redo" && !state.canRedo);
        if (["bold", "italic", "underline", "alignment"].includes(name)) button.setAttribute("aria-pressed", String(name === "alignment" ? state.alignment === button.dataset.richArg : Boolean(state[name])));
      });
      this.shell.querySelectorAll("[data-journal-rich-value]").forEach((control) => {
        control.disabled = !this.active || !state.enabled;
        const key = control.dataset.journalRichValue;
        if (this.document.activeElement !== control) control.value = String(state[key] ?? (key === "color" ? "#4a2c16" : ""));
      });
    }
    render() {
      if (this.destroyed) return;
      this.shell.hidden = !this.browsing;
      this.shell.querySelector('[data-panel="journal-top-tools"]').hidden = !this.active;
      this.shell.querySelector('[data-panel="journal-creation-tools"]').hidden = !this.active;
      this.shell.querySelector('[data-panel="journal-format-tools"]').hidden = !this.active;
      this.shell.querySelector('[data-panel="journal-section-title"]').hidden = !this.active;
      this.shell.dataset.shellLayout = this.wide ? "wide" : "compact";
      this.shell.dataset.context = this.popover || "";
      this.context.hidden = !this.active || !this.popover;
      this.navigation.hidden = !this.browsing || !this.navigationOpen;
      this.navButton.setAttribute("aria-expanded", String(this.browsing && this.navigationOpen));
      this.chooser.hidden = this.popover !== "choose";
      const specialTool = ["image", "symbols", "audio", "video", "drawing", "attachment"].includes(this.popover);
      this.shell.querySelector('[data-panel="journal-attachment-upload"]').hidden = this.popover !== "attachment";
      this.attachmentInput.disabled = !this.active || this.uploadBusy;
      this.shell.querySelector('[data-panel="journal-attachment-status"]').textContent = this.translate(this.uploadError || (this.uploadBusy ? "attachmentPreparing" : "attachmentLocal"));
      this.shell.querySelector('[data-panel="journal-drawing-composer"]').hidden = this.popover !== "drawing";
      if (this.popover === "drawing") this.ensureDrawing();
      this.renderDrawing(); this.renderLayers();
      const avTool = ["audio", "video"].includes(this.popover);
      this.shell.querySelector('[data-panel="journal-av-upload"]').hidden = !avTool;
      if (avTool) this.avInput.accept = root.MentorJournalData.AVPolicy.MIME_TYPES[this.popover].join(",");
      this.shell.querySelector('[data-panel="journal-av-limits"]').textContent = this.translate(this.popover === "video" ? "videoLimits" : "audioLimits");
      const avStatus = this.shell.querySelector('[data-panel="journal-av-status"]');
      avStatus.hidden = !this.uploadBusy && !this.uploadError; avStatus.textContent = this.translate(this.uploadBusy ? "avPreparing" : this.uploadError || "avPreparing");
      this.renderRecording();
      this.shell.querySelector(".journal-shell-insert").hidden = this.popover === "choose" || this.popover === "element" || specialTool;
      this.shell.querySelector('[data-panel="journal-symbol-picker"]').hidden = this.popover !== "symbols";
      this.imageInput.disabled = !this.active || this.uploadBusy;
      const uploadStatus = this.shell.querySelector('[data-panel="journal-image-upload-status"]');
      uploadStatus.hidden = !this.uploadBusy && !this.uploadError;
      uploadStatus.textContent = this.translate(this.uploadBusy ? "imagePreparing" : this.uploadError || "imagePreparing");
      const tool = tools.find(([id]) => id === this.popover);
      const selected = this.editorState.selectedElement;
      const elementLabel = selected?.type === "journal_attachment" ? "shellAttachment" : selected?.type === "journal_audio" ? "shellAudio" : selected?.type === "journal_video" ? "shellVideo" : selected?.type === "journal_image" ? "shellImage" : selected?.type === "journal_symbol" ? "shellSymbols" : "elementSeparator";
      this.contextTitle.textContent = this.translate(this.popover === "element" ? elementLabel : tool ? tool[1] : "shellChoose");
      const actions = this.shell.querySelector('[data-panel="journal-element-actions"]');
      actions.hidden = this.popover !== "element";
      actions.querySelectorAll("button").forEach((button) => { button.disabled = !this.active || !this.editorState.selectedElement; });
      const placementPanel = this.shell.querySelector('[data-panel="journal-placement-options"]');
      placementPanel.hidden = this.popover !== "element" || !["journal_image", "journal_symbol", "journal_audio", "journal_video"].includes(selected?.type);
      const free = Boolean(this.editorState.placement);
      placementPanel.querySelectorAll("button").forEach((button) => {
        const action = button.dataset.journalShellAction;
        button.disabled = !this.active || !this.editorState.canPlace;
        button.hidden = action === "placement-free" ? free : !free;
        if (action === "placement-ratio") button.setAttribute("aria-pressed", String(Boolean(this.editorState.placement?.aspectRatioLocked)));
        if (action !== "placement-lock" && this.editorState.placement?.locked) button.disabled = true;
        if (action === "placement-lock") {
          button.textContent = this.translate(this.editorState.placement?.locked ? "placementUnlock" : "placementLock");
          button.setAttribute("aria-pressed", String(Boolean(this.editorState.placement?.locked)));
        }
        if (action === "placement-layer-down" && !(this.editorState.placement?.zIndex > 0)) button.disabled = true;
        if (action === "placement-layer-up" && this.editorState.placement?.zIndex === 1000) button.disabled = true;
      });
      const placement = this.editorState.placement, draft = this.positionDrafts.get(this.captionKey());
      this.shell.querySelector('[data-panel="journal-position-fields"]').hidden = !free || selected?.type === "journal_image";
      this.shell.querySelector('[data-panel="journal-position-align"]').hidden = !free;
      placementPanel.querySelectorAll("input[data-journal-position]").forEach((input) => {
        const name = input.dataset.journalPosition;
        input.disabled = !this.active || !free || Boolean(placement?.locked) || (name === "height" && placement?.aspectRatioLocked);
        if (this.document.activeElement !== input) input.value = draft?.[name] ?? (free ? String(name === "zIndex" ? placement.zIndex ?? 0 : Number((placement.rect[name] * 100).toFixed(6))) : "");
      });
      this.shell.querySelector('[data-panel="journal-position-error"]').hidden = !this.positionError;
      const captionEditor = this.shell.querySelector('[data-panel="journal-image-caption-editor"]');
      const hasCaption = ["journal_audio", "journal_video"].includes(selected?.type);
      captionEditor.hidden = this.popover !== "element" || !hasCaption;
      captionEditor.querySelector("label").textContent = this.translate(selected?.type === "journal_image" ? "imageCaption" : "avCaption");
      this.captionInput.setAttribute("aria-label", this.translate(selected?.type === "journal_image" ? "imageCaption" : "avCaption"));
      const captionKey = this.captionKey();
      if (this.captionInput.dataset.owner !== captionKey || this.document.activeElement !== this.captionInput) this.captionInput.value = this.captionDrafts.get(captionKey) ?? this.editorState.imageCaption ?? "";
      this.captionInput.dataset.owner = captionKey;
      this.captionInput.disabled = !this.active || !hasCaption;
      this.shell.querySelector('[data-journal-shell-action="save-caption"]').disabled = this.captionInput.disabled;
      this.shell.querySelectorAll('[data-journal-shell-action="tool"], [data-journal-shell-action="choose"]').forEach((button) => {
        const chosen = this.active && (button.dataset.journalShellAction === "choose" ? Boolean(this.popover) : this.popover === button.dataset.shellTool);
        button.setAttribute("aria-expanded", String(Boolean(chosen)));
      });
      this.setPage(this.page);
      this.renderEditorState();
      const availableTool = root.MentorJournalRichText.elements.registry[this.popover]?.active;
      const insert = this.shell.querySelector(".journal-shell-insert");
      insert.disabled = !availableTool || !this.editorState.enabled || specialTool;
      insert.textContent = this.translate(availableTool ? this.popover === "separator" ? "elementInsert" : "richApply" : "shellInsert");
      this.shell.querySelector("#journalShellContextNote").textContent = this.translate(this.popover === "drawing" ? "drawingHint" : this.popover === "attachment" ? "attachmentLimits" : avTool ? "avInsertHint" : this.popover === "element" ? selected?.type === "separator" ? "elementSelectedHint" : "mediaSelectedHint" : this.popover === "image" ? "imageInsertHint" : this.popover === "symbols" ? "symbolInsertHint" : this.popover === "separator" ? "elementInsertHint" : availableTool ? "richToolReady" : "shellToolFuture");
      this.shell.querySelector('[data-panel="journal-current-spread"]').textContent = this.pageLabel();
      this.renderSpreads();
      this.shell.querySelector('[data-panel="journal-page-count"]').textContent = this.translate("richPageCount", { count: this.pagination.columns });
      this.shell.querySelector('[data-journal-shell-action="previous"]').disabled = this.pagination.index === 0;
      this.shell.querySelector('[data-journal-shell-action="next"]').disabled = this.pagination.index >= this.pagination.count - 1;
      this.shell.querySelector('[data-journal-shell-action="page-right"]').disabled = Math.floor((this.pagination.startPage - 1) / 2) * 2 + 2 > this.pagination.columns;
      const needsListener = this.browsing && Boolean(this.popover || (!this.wide && this.navigationOpen));
      if (needsListener === this.listening) return;
      this.listening = needsListener;
      if (needsListener) this.document.addEventListener("pointerdown", this.outside, true);
      else this.document.removeEventListener("pointerdown", this.outside, true);
    }
    renderLanguage() {
      this.shell.querySelectorAll("[data-shell-copy]").forEach((node) => { node.textContent = this.translate(node.dataset.shellCopy); });
      this.shell.querySelectorAll("[data-shell-label]").forEach((node) => {
        const label = this.translate(node.dataset.shellLabel);
        node.setAttribute("aria-label", label);
        node.setAttribute("title", label);
      });
      this.render();
    }
    renderLayers() {
      const entries = this.editorState.placementEntries || [], existing = new Map([...this.layerPick.children].map((option) => [option.value, option]));
      const chosen = this.layerPick.value;
      this.shell.querySelector('[data-panel="journal-layer-picker"]').hidden = !entries.length;
      entries.forEach((entry, index) => {
        let option = existing.get(entry.id);
        if (!option) { option = this.document.createElement("option"); option.value = entry.id; this.layerPick.append(option); }
        existing.delete(entry.id);
        const type = entry.type === "journal_symbol" ? "shellSymbols" : entry.type === "journal_image" ? "shellImage" : entry.type === "journal_audio" ? "shellAudio" : "shellVideo";
        option.textContent = this.translate("layerItem", { index: index + 1, type: this.translate(type), layer: entry.zIndex, lock: entry.locked ? this.translate("placementLocked") : "" });
      });
      existing.forEach((option) => option.remove());
      this.layerPick.value = entries.some((entry) => entry.id === chosen) ? chosen : entries[0]?.id || "";
    }
    closeContext(restoreFocus = false, { preserveSelection = false } = {}) {
      const trigger = this.trigger;
      const selectedElement = this.popover === "element";
      this.popover = null;
      this.cancelUpload();
      this.clearInsertionContext();
      if (selectedElement && !preserveSelection) this.clearElementSelection(restoreFocus);
      if (!this.wide) this.navigationOpen = false;
      this.trigger = null;
      this.render();
      if (restoreFocus && this.browsing && trigger && !trigger.disabled) {
        if (trigger.matches('button[data-journal-action="cover-tool"]')) trigger.dataset.feedbackDismissed = "true";
        trigger.focus({ preventScroll: true });
      }
    }
    reveal() {
      const panel = this.popover ? this.context : this.navigation;
      (this.popover ? this.closeButton : this.navigation.querySelector('[aria-current="page"]')).focus({ preventScroll: true });
    }
    openTool(tool, trigger) {
      if (!this.active || (tool !== "choose" && !tools.some(([id]) => id === tool))) return false;
      if (tool === "image") return this.openImagePicker();
      if (["image", "audio", "video", "drawing", "attachment"].includes(this.popover) && tool !== this.popover) { this.cancelUpload(); this.clearInsertionContext(); if (!this.captureInsertionContext()) return false; }
      if (tool !== this.popover && (!this.popover || this.popover === "element") && !this.captureInsertionContext()) return false;
      this.popover = this.popover === tool ? null : tool;
      if (!this.popover) { this.cancelUpload(); this.clearInsertionContext(); }
      if (!this.wide) this.navigationOpen = false;
      this.trigger = trigger;
      this.render();
      if (this.popover) this.reveal();
      return true;
    }
    handleClick(event) {
      if (!this.browsing || root.MentorUIEvents.isTextEditingEvent(event)) return;
      const command = event.target.closest?.("button[data-journal-rich-command]");
      if (this.active && command && this.shell.contains(command) && !command.disabled) {
        this.executeCommand(command.dataset.journalRichCommand, command.dataset.richArg || undefined);
        return;
      }
      const button = event.target.closest?.("button[data-journal-shell-action]");
      if (!button || !this.shell.contains(button) || button.disabled) return;
      const action = button.dataset.journalShellAction;
      if (!action) return;
      if (!this.active && !["previous", "next", "spread", "page-left", "page-right", "navigation", "retry-position"].includes(action)) return;
      const origin = this.chooser.contains(button) ? this.trigger : button;
      if (button.dataset.shellTool === "image") { this.openTool("image", origin); return; }
      if (action === "previous" || action === "next") { this.turnPage(action === "next" ? 1 : -1); return; }
      if (action === "spread") { this.goSpread(Number(button.dataset.spreadIndex)); return; }
      if (action === "retry-position") { this.retryPosition(); return; }
      if (action === "title") {
        if (this.setNavigationTitle(this.titleInput.value)) this.titleDrafts.delete(this.pagination.titleNodeId);
        return;
      }
      if (action === "record-start") { this.startRecording(); return; }
      if (action === "record-stop") { this.stopRecording(); return; }
      if (action === "record-cancel") { this.cancelRecording(); return; }
      if (action === "record-insert") { this.handleAVImport(true); return; }
      if (action === "drawing-insert") { this.insertDrawing(); return; }
      if (action === "drawing-cancel") { this.closeContext(true); return; }
      if (action === "drawing-clear" || action === "drawing-undo") { if (this.popover === "drawing" && !this.uploadBusy) this.drawing?.[action === "drawing-clear" ? "reset" : "undo"](); return; }
      if (action === "layer-select") { this.selectElement(this.layerPick.value); return; }
      if (action === "placement-apply") {
        const values = Object.fromEntries([...this.shell.querySelectorAll("input[data-journal-position]")].map((input) => [input.dataset.journalPosition, input.value]));
        this.positionError = !this.setPosition(this.editorState.selectedElement, values);
        if (!this.positionError) this.positionDrafts.delete(this.captionKey()); this.render(); return;
      }
      if (action === "save-caption") {
        const key = this.captionKey();
        if (this.updateImageCaption(this.editorState.selectedElement, this.captionInput.value)) { this.captionDrafts.delete(key); this.render(); }
        return;
      }
      if (action === "insert-symbol") {
        if (this.popover === "symbols" && this.insertElement("symbols", { symbolKey: button.dataset.symbolKey })) this.closeContext(false);
        return;
      }
      if (action === "duplicate-element" || action === "delete-element") {
        this.elementAction(action === "duplicate-element" ? "duplicate" : "remove", this.editorState.selectedElement);
        return;
      }
      if (["placement-free", "placement-flow", "placement-ratio", "placement-lock", "placement-layer-up", "placement-layer-down", ...["left", "center", "right", "top", "middle", "bottom"].map((name) => `placement-align-${name}`)].includes(action)) {
        if (this.placementAction(action.slice(10), this.editorState.selectedElement)) { this.positionDrafts.delete(this.captionKey()); this.positionError = false; this.render(); } return;
      }
      if (action === "apply-tool") {
        if (root.MentorJournalRichText.elements.registry[this.popover]?.active && this.insertElement(this.popover)) this.closeContext(false);
        return;
      }
      if (action === "close-context") { this.closeContext(true); return; }
      if (action === "page-left" || action === "page-right") {
        const page = action === "page-right" ? "right" : "left";
        this.selectPage(page);
        this.setPage(page);
        return;
      }
      if (action === "navigation") {
        this.cancelUpload();
        this.clearInsertionContext();
        this.popover = null;
        this.navigationOpen = !this.navigationOpen;
      } else {
        const tool = action === "choose" ? "choose" : button.dataset.shellTool;
        this.openTool(tool, origin); return;
      }
      this.trigger = origin;
      this.render();
      if (this.popover || (!this.wide && this.navigationOpen)) this.reveal();
    }
    handleOutside(event) {
      const coverControl = event.target.closest?.('button[data-journal-action="cover-tool"], button[data-journal-action="pen-cover"]');
      if (coverControl && this.host.contains(coverControl)) return;
      const placementControl = event.target.closest?.("button[data-journal-placement-handle], button[data-journal-placement-select], button[data-journal-photo-action]");
      if (placementControl && this.host.contains(placementControl)) return;
      if (event.target.closest?.('[data-journal-element="image"]') && this.host.contains(event.target)) return;
      if (root.MentorUIEvents.isTextEditingEvent(event) || this.shell.contains(event.target)) return;
      this.closeContext();
    }
    handleChange(event) {
      if (!this.active || !this.editorState.enabled || !this.shell.contains(event.target)) return;
      if (event.target === this.imageInput) { this.handleImageFiles(); return; }
      if (event.target === this.avInput) { this.handleAVImport(); return; }
      if (event.target === this.attachmentInput) { this.handleAttachment(); return; }
      const control = event.target.closest?.("select[data-journal-rich-value], input[data-journal-rich-value]");
      if (!control || control !== event.target || control.disabled) return;
      const key = control.dataset.journalRichValue, value = control.value;
      if (key === "block") this.executeCommand(value === "paragraph" ? "paragraph" : "heading", value === "paragraph" ? undefined : Number(value.slice(1)));
      else if (value) this.executeCommand(key, key === "fontSize" ? Number(value) : value);
    }
    handleKeydown(event) {
      if (root.MentorJournalAVViews.isControlEvent(event)) return;
      if (!this.browsing || root.MentorUIEvents.isTextEditingEvent(event) || event.target.closest?.("input, select, [contenteditable]")) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && ["PageUp", "PageDown"].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation(); this.turnPage(event.key === "PageDown" ? 1 : -1); return;
      }
      if (event.key !== "Escape") return;
      if (!this.popover && !this.navigationOpen) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (this.popover) this.closeContext(true);
      else {
        this.navigationOpen = false; this.trigger = null; this.render();
        this.navButton.focus({ preventScroll: true });
      }
    }
    deactivate() {
      this.suspended = true;
      this.active = false;
      this.browsing = false;
      this.popover = null;
      this.cancelUpload();
      this.clearInsertionContext();
      this.navigationOpen = false;
      this.render();
    }
    activate(snapshot) {
      this.suspended = false;
      this.update(snapshot);
    }
    destroy() {
      if (this.destroyed) return;
      this.deactivate();
      this.destroyed = true;
      this.drawing?.destroy();
      this.observer?.disconnect();
      this.host.removeEventListener("click", this.click);
      this.host.removeEventListener("keydown", this.keydown, true);
      this.host.removeEventListener("pointerdown", this.pointer);
      this.host.removeEventListener("change", this.change);
      this.host.removeEventListener("input", this.input);
      this.document.removeEventListener("pointerdown", this.outside, true);
    }
  }
  root.MentorJournalEditorShell = JournalEditorShell;
})(window);
