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
  const toolButton = ([id, key, path]) => `<button type="button" data-journal-shell-action="tool" data-shell-tool="${id}" data-shell-label="${key}" aria-haspopup="dialog" aria-controls="journalShellContext">${icon(path)}</button>`;
  const commandButton = (command, key, label, arg = "") => `<button type="button" data-journal-rich-command="${command}" data-rich-arg="${arg}" data-shell-label="${key}">${label}</button>`;

  class JournalEditorShell {
    static markup() {
      return `<div class="journal-editor-shell" data-panel="journal-editor-shell" data-shell-layout="compact" hidden>
        <button type="button" class="journal-toolbar-pen" data-panel="journal-toolbar-pen" data-journal-action="toolbar-pen" aria-controls="journalTopTools" aria-expanded="false" hidden disabled>
          <svg viewBox="42 342 1170 510" aria-hidden="true" focusable="false"><image href="assets/journal/accessories/golden-quill-edit.png?v=20261130-lotus-06" width="1254" height="1254"/></svg>
        </button>
        <div id="journalTopTools" class="journal-shell-top-tools" data-panel="journal-top-tools" hidden>
        <div class="journal-toolbar-surface" data-panel="journal-toolbar-surface">
        <div class="journal-shell-creation" data-panel="journal-creation-tools" role="toolbar" data-shell-label="shellCreation">
          <button type="button" data-journal-shell-action="choose" data-shell-label="shellChoose" aria-haspopup="dialog" aria-controls="journalShellContext">${icon("M12 5v14M5 12h14")}</button>
          ${tools.map(toolButton).join("")}
        </div>
        <div class="journal-shell-format" data-panel="journal-format-tools" role="toolbar" data-shell-label="shellFormatting" aria-describedby="journalShellFormatNote">
          <div class="journal-format-rail" data-panel="journal-format-rail">
          <button type="button" class="journal-format-style-toggle" data-journal-shell-action="format-style" data-shell-label="richBlock" aria-haspopup="dialog" aria-controls="journalFormatStyleMenu" aria-expanded="false"><span aria-hidden="true">T</span>${icon("m7 10 5 5 5-5")}</button>
          <select data-shell-label="shellFont" data-journal-rich-value="fontFamily"><option value="" data-shell-copy="shellFontValue"></option>${root.MentorJournalRichText.fonts.map((font) => `<option value="${font}" data-shell-copy="richFont${font.replace(/ /g, "")}"></option>`).join("")}</select>
          <select data-shell-label="shellSize" data-journal-rich-value="fontSize"><option value="" data-shell-copy="shellSizeValue"></option>${[12,14,16,18,20,24,28,32,36].map((n) => `<option value="${n}">${n}</option>`).join("")}</select>
          <span class="journal-format-divider" role="separator" aria-orientation="vertical"></span>
          ${commandButton("bold", "shellBold", "<b>B</b>")}${commandButton("italic", "shellItalic", "<i>I</i>")}${commandButton("underline", "shellUnderline", "<u>U</u>")}
          ${commandButton("alignment", "shellAlignLeft", icon("M4 5h16M4 10h10M4 15h16M4 20h10"), "left")}${commandButton("alignment", "shellAlignCenter", icon("M4 5h16M7 10h10M4 15h16M7 20h10"), "center")}
          ${commandButton("alignment", "shellAlignRight", icon("M4 5h16M10 10h10M4 15h16M10 20h10"), "right")}${commandButton("alignment", "shellJustify", icon("M4 5h16M4 10h16M4 15h16M4 20h16"), "justify")}
          ${commandButton("bulletList", "shellBullets", icon("M9 5h12M9 12h12M9 19h12M3 5h.01M3 12h.01M3 19h.01"))}${commandButton("orderedList", "shellNumbered", icon("M10 5h11M10 12h11M10 19h11M3 4h2v5M3 14h3l-3 6h3"))}
          <span class="journal-format-divider" role="separator" aria-orientation="vertical"></span>
          ${commandButton("undo", "shellUndo", icon("M8 4 3 9l5 5M3 9h12c8 0 8 11 0 11"))}${commandButton("redo", "shellRedo", icon("m16 4 5 5-5 5M21 9H9c-8 0-8 11 0 11"))}
          </div>
          <button type="button" class="journal-format-more-toggle" data-journal-shell-action="format-more" data-shell-label="shellMoreFormatting" aria-haspopup="dialog" aria-controls="journalFormatMoreMenu" aria-expanded="false"><span aria-hidden="true">⋯</span></button>
          <span id="journalShellFormatNote" class="journal-shell-sr" data-shell-copy="shellFormatFuture"></span>
        </div>
        </div>
        <section id="journalFormatStyleMenu" class="journal-format-popup" data-panel="journal-format-style-popup" role="dialog" data-shell-label="richBlock" hidden>
          ${commandButton("paragraph", "richParagraph", '<span data-shell-copy="richParagraph"></span>')}
          ${[1,2,3].map((n) => commandButton("heading", `richHeading${n}`, `<span data-shell-copy="richHeading${n}"></span>`, n)).join("")}
        </section>
        <section id="journalFormatMoreMenu" class="journal-format-popup journal-format-more-popup" data-panel="journal-format-more-popup" role="dialog" data-shell-label="shellMoreFormatting" hidden>
          ${commandButton("quote", "shellQuote", icon(tools[5][2]) + '<span data-shell-copy="shellQuote"></span>')}
          <label class="journal-format-color"><span data-shell-copy="shellColor"></span><input type="color" value="#4a2c16" data-shell-label="shellColor" data-journal-rich-value="color" /></label>
          <small data-shell-copy="shellAdvancedFormatting"></small>
          <div class="journal-format-advanced">${[4,5,6].map((n) => commandButton("heading", `richHeading${n}`, `<span data-shell-copy="richHeading${n}"></span>`, n)).join("")}</div>
          ${commandButton("pageBreak", "richPageBreak", icon("M5 3v6M19 3v6M3 12h4m3 0h4m3 0h4M5 15v6M19 15v6") + '<span data-shell-copy="richPageBreak"></span>')}
        </section>
        </div>
        <div class="journal-toolbar-backplate" data-panel="journal-toolbar-backplate" aria-hidden="true"></div>
        <div class="journal-toolbar-support" data-panel="journal-toolbar-support" aria-hidden="true">
          <svg viewBox="18 48 2136 648" aria-hidden="true" focusable="false"><image href="assets/journal/accessories/golden-toolbar-support.png" width="2172" height="724"/></svg>
        </div>
        <span id="journalFormatTooltip" class="journal-format-tooltip" data-panel="journal-format-tooltip" role="tooltip" hidden></span>
        <button type="button" class="journal-shell-nav-toggle" data-journal-shell-action="navigation" data-shell-label="shellNavigation" aria-controls="journalShellNavigation" hidden>${icon("M4 4h16v16H4zM9 4v16M13 9h4M13 13h4")}<span data-shell-copy="shellNavigation"></span></button>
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
      this.onTypographyChange = options.onTypographyChange || (() => {});
      this.onPresentationChange = options.onPresentationChange || (() => {});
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
      this.captureImageEdit = options.captureImageEdit || (() => null);
      this.getImageReference = options.getImageReference || (() => null);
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
      this.topTools = this.shell.querySelector('[data-panel="journal-top-tools"]');
      this.styleTrigger = this.shell.querySelector('[data-journal-shell-action="format-style"]');
      this.moreTrigger = this.shell.querySelector('[data-journal-shell-action="format-more"]');
      this.stylePopup = this.shell.querySelector('[data-panel="journal-format-style-popup"]');
      this.morePopup = this.shell.querySelector('[data-panel="journal-format-more-popup"]');
      this.formatTooltip = this.shell.querySelector('[data-panel="journal-format-tooltip"]');
      this.formatPopover = null; this.formatHintControl = null;
      this.titleInput = this.shell.querySelector("#journalSectionTitle");
      this.imageInput = this.shell.querySelector("#journalImageFiles");
      this.imageInput.addEventListener("cancel", () => {
        this.imageInput.value = ""; this.render();
      });
      this.photoWindow = new root.MentorJournalPhotoWindow({ document: this.document, translate: this.translate,
        isTextEditingEvent: (event) => root.MentorUIEvents.isTextEditingEvent(event),
        onAction: (event) => this.handleClick(event), onClose: () => this.closeContext(true) });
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
        const button = event.target.closest?.('button[data-journal-rich-command], button[data-journal-shell-action="format-style"], button[data-journal-shell-action="format-more"]');
        if (this.active && button && this.shell.contains(button) && !button.disabled) event.preventDefault();
      };
      this.formatOver = (event) => {
        const control = event.target.closest?.("button[data-shell-label], select[data-shell-label], input[data-shell-label]");
        if (!control || !this.topTools.contains(control) || control.disabled || control.contains(event.relatedTarget) || this.stylePopup.contains(control) || this.morePopup.contains(control)) return;
        this.showFormatHint(control);
      };
      this.formatOut = (event) => { if (this.formatHintControl && !this.formatHintControl.contains(event.relatedTarget)) this.hideFormatHint(); };
      this.topTools.addEventListener("pointerover", this.formatOver);
      this.topTools.addEventListener("pointerout", this.formatOut);
      this.change = (event) => this.handleChange(event);
      this.host.addEventListener("pointerdown", this.pointer);
      this.host.addEventListener("change", this.change);
      this.observer = typeof root.ResizeObserver === "function" ? new root.ResizeObserver(() => this.refreshLayout()) : null;
      this.observer?.observe(this.host);
      this.observer?.observe(this.stage);
      this.observer?.observe(this.topTools);
      const sidebar = this.document.getElementById("mentorSidebar");
      if (sidebar) this.observer?.observe(sidebar);
      this.viewportResize = () => this.refreshLayout();
      root.addEventListener("resize", this.viewportResize);
      this.refreshLayout();
      this.renderLanguage();
    }
    getSnapshot() {
      return { active: this.active, layout: this.wide ? "wide" : "compact", popover: this.popover, formatPopover: this.formatPopover, navigationOpen: this.navigationOpen, page: this.page, spread: this.pagination.startPage + "-" + this.pagination.endPage };
    }
    refreshLayout() {
      // Hidden modules report zero-size boxes; keep the last visible geometry.
      if (this.destroyed || this.suspended) return;
      this.hideFormatHint();
      const sidebar = this.document.getElementById("mentorSidebar")?.getBoundingClientRect();
      const viewportWidth = this.document.documentElement.clientWidth || root.innerWidth;
      const viewportHeight = this.document.documentElement.clientHeight || root.innerHeight;
      const sidebarRight = root.innerWidth > 760 && sidebar?.width > 0 ? Math.max(0, Math.min(viewportWidth, sidebar.right)) : 0;
      const viewportAvailable = Math.max(0, viewportWidth - sidebarRight - 16);
      const available = Math.min(this.host.clientWidth || this.workspace.clientWidth, viewportAvailable);
      const direct = root.matchMedia("(max-width: 1100px)").matches;
      const presentationChanged = direct !== this.direct;
      this.direct = direct;
      this.workspace.dataset.journalLayout = direct ? "direct" : "book";
      const top = Math.max(0, (this.workspace.getBoundingClientRect().top || 0) + (root.scrollY || 0));
      // Keep the reference fixed as well as its pages. Remembering a larger
      // later window would shrink the same book when that window is restored.
      if (available > 0 && !this.desktopLayout) {
        this.desktopLayout = viewportWidth >= 1280
          ? { width: available, height: viewportHeight, top, viewportWidth }
          : { width: 1520, height: 900, top: 24, viewportWidth: 1920 };
      }
      const reference = this.desktopLayout || { width: 1520, height: 900, top: direct ? 24 : top, viewportWidth: 1920 };
      const aspect = 850 / 1280;
      const heightLimit = Math.max(160, reference.height - reference.top - (direct ? 108 : this.stage.offsetTop) - 36) / aspect;
      const usableWidth = Math.max(220, (reference.height - 240) / aspect);
      const openWidth = Math.max(220, (reference.height - 240) / aspect * 1.2);
      // Pagination belongs to the document's desktop composition, never to the
      // current screen. A narrow screen displays one scaled half of that book.
      const composition = this.pageComposition || {
        width: Math.min(reference.width, 1920, openWidth, heightLimit),
        heightLimit, openWidth, closedWidth: Math.max(220, (reference.height - 340) / aspect * 1.2),
        textReference: Math.min(reference.width, 1600, usableWidth)
      };
      if (available > 0) this.pageComposition ??= composition;
      const accessoryHalfPen = Math.max(28, composition.textReference * aspect * .5 * (190 / 1414)) / 2;
      const accessoryWidth = composition.textReference * aspect * .74 * (655 / 1659);
      const accessoryLeft = composition.width * .05 + 8 - accessoryWidth - accessoryHalfPen;
      const completeWidth = composition.width + Math.max(0, -accessoryLeft) + 16;
      // Fit today's screen, rather than limiting display size to the window
      // in which these immutable logical pages were first measured.
      const displayBookWidth = Math.min(available, 1920,
        Math.max(220, (viewportHeight - 240) / aspect * 1.2),
        Math.max(160, viewportHeight - top - 108 - 36) / aspect);
      const scale = !direct && available > 0 ? Math.min(displayBookWidth / composition.width,
        sidebarRight > 0 ? viewportAvailable / completeWidth : Infinity,
        Math.max(1, viewportHeight - top - 36) / (composition.width * aspect + 108)) : 1;
      // Keep the workspace's physical box bounded while a smaller canonical
      // book is enlarged. Its page boxes and content never change dimensions.
      const width = available > 0 ? (direct ? available : Math.max(composition.width, Math.min(reference.width, available / scale))) : 0;
      const scaleChanged = scale !== this.scale;
      this.scale = scale;
      this.workspace.style.setProperty("--journal-workspace-scale", String(scale));
      this.workspace.style.setProperty("--journal-workspace-width", width > 0 ? `${width}px` : "100%");
      this.workspace.style.setProperty("--journal-workspace-height-reference", `${reference.height}px`);
      const previousOffset = parseFloat(this.workspace.style.getPropertyValue("--journal-center-offset")) || 0;
      const workspaceLeft = this.workspace.getBoundingClientRect().left - previousOffset * scale;
      const centerOffset = width > 0 && sidebarRight > 0
        ? ((sidebarRight + viewportWidth) / 2 - workspaceLeft) / scale - width / 2 : 0;
      this.workspace.style.setProperty("--journal-center-offset", `${centerOffset}px`);
      const workspaceCenter = workspaceLeft + (centerOffset + width / 2) * scale;
      const closedCenterOffset = width > 0 ? (viewportWidth / 2 - workspaceCenter) / scale : 0;
      this.workspace.style.setProperty("--journal-closed-center-offset", `${closedCenterOffset}px`);

      const compositionHeight = composition.width * aspect;
      const textLineHeight = Math.max(14, Math.min(24, composition.textReference * .0165)) * 1.65;
      const contentTop = Math.max(compositionHeight * .085, compositionHeight * .04 + 32) + textLineHeight;
      const contentBottom = Math.max(compositionHeight * .21, compositionHeight * .195 + 22);
      const contentHeight = Math.floor(compositionHeight - contentTop - contentBottom);
      // Whole logical pixels give one- and two-column CSS exactly the same
      // column box, including at zoom factors with fractional screen pixels.
      const contentPageWidth = Math.floor(composition.width * .32);
      const contentGap = Math.round(composition.width * .07);
      this.pageScale = direct && available > 0 ? Math.min(1, available * .85 / (composition.width / 2), 476 / (composition.width / 2)) : 1;
      if (this.pageComposition) {
        this.stage.style.setProperty("--journal-direct-book-width", `${composition.width / 2}px`);
        this.stage.style.setProperty("--journal-direct-scale", String(this.pageScale));
        this.stage.style.setProperty("--journal-content-top", `${contentTop}px`);
        this.stage.style.setProperty("--journal-content-height", `${contentHeight}px`);
        this.stage.style.setProperty("--journal-content-width", `${contentPageWidth * 2 + contentGap}px`);
        this.stage.style.setProperty("--journal-content-page-width", `${contentPageWidth}px`);
        this.stage.style.setProperty("--journal-content-gap", `${contentGap}px`);
      }
      const initialToolbarSize = reference.viewportWidth <= 1440 || Math.min(reference.width, openWidth, heightLimit) < 720 ? "compact" : "regular";
      if (!direct && width > 0) this.toolbarSize ??= initialToolbarSize;
      this.workspace.dataset.toolbarSize = direct ? "regular" : (this.toolbarSize || initialToolbarSize);
      const textReference = composition.textReference;
      const textSize = `${Math.max(14, Math.min(24, textReference * .0165))}px`;
      const penHeight = textReference * aspect * .5;
      const baseCoverHeight = textReference * aspect * .60;
      const coverHeight = baseCoverHeight + 40 / scale;
      const penWidth = Math.max(28, penHeight * (190 / 1414));
      // Shorten the leather vertically while preserving icon width, the pen's
      // slide position and the existing composition's horizontal footprint.
      const penCoverWidth = textReference * aspect * .74 * (655 / 1659);
      this.stage.style.setProperty("--journal-book-height-limit", `${composition.heightLimit}px`);
      this.stage.style.setProperty("--journal-book-open-width", `${composition.openWidth}px`);
      this.stage.style.setProperty("--journal-book-closed-width", `${composition.closedWidth}px`);
      this.stage.style.setProperty("--journal-text-size", textSize);
      this.stage.style.setProperty("--journal-page-number-size", `${Math.max(11, Math.min(15, textReference * .012 + 1))}px`);
      this.stage.style.setProperty("--journal-page-control-size", `${Math.max(22, Math.min(34, textReference * .03))}px`);
      this.stage.style.setProperty("--journal-symbol-size", `${Math.max(24, Math.min(80, textReference * .05))}px`);
      this.stage.style.setProperty("--journal-pen-height", `${penHeight}px`);
      this.stage.style.setProperty("--journal-pen-cover-height", `${coverHeight}px`);
      this.stage.style.setProperty("--journal-pen-cover-width", `${penCoverWidth}px`);
      if (presentationChanged || scaleChanged || this.typographyKey !== textSize) {
        this.typographyKey = textSize;
        this.onTypographyChange();
      }

      const bookWidth = this.stage.clientWidth;
      const leftMargin = Math.max(0, (width - bookWidth) / 2);
      const rightMargin = leftMargin;
      const bookHeight = bookWidth * aspect;
      const accessoryShiftY = 30 / scale;
      const baseCoverTop = Math.max(0, bookHeight * .49 - baseCoverHeight / 2);
      const coverTop = Math.max(0, baseCoverTop - 20 / scale) - accessoryShiftY - 5 / scale;
      // Finish the slide at the leather edge, even beyond the workspace bounds.
      const coverLeft = bookWidth * .05 + 8 - penCoverWidth;
      this.stage.style.setProperty("--journal-pen-top", `${Math.max(0, bookHeight * .49 - penHeight / 2) - accessoryShiftY}px`);
      this.stage.style.setProperty("--journal-pen-open-top", `${baseCoverTop + Math.max(0, (baseCoverHeight - penHeight) / 2) - accessoryShiftY}px`);
      this.stage.style.setProperty("--journal-pen-cover-top", `${coverTop}px`);
      this.stage.style.setProperty("--journal-pen-half-width", `${penWidth / 2}px`);
      this.stage.style.setProperty("--journal-pen-open-left", `${coverLeft - penWidth / 2}px`);
      this.stage.style.setProperty("--journal-pen-cover-left", `${coverLeft}px`);
      this.stage.style.setProperty("--journal-accessory-bottom-gap", `${Math.max(bookHeight, coverTop + coverHeight) - bookHeight + 16}px`);
      const center = width / 2;
      const navigationLeft = Math.max(0, leftMargin + bookWidth + 8 - 50);
      const navigationSpace = Math.max(0, width - navigationLeft);
      this.shell.style.setProperty("--journal-book-center", `${center}px`);
      this.shell.style.setProperty("--journal-tools-center", `${center}px`);
      this.shell.style.setProperty("--journal-tools-max-width", `${Math.max(0, bookWidth * .9)}px`);
      this.shell.style.setProperty("--journal-navigation-left", `${navigationLeft}px`);
      this.shell.style.setProperty("--journal-navigation-panel-left", `${navigationLeft + 20}px`);
      this.shell.style.setProperty("--journal-navigation-width", `${Math.max(0, Math.min(360, navigationSpace) - 20)}px`);
      this.shell.style.setProperty("--journal-book-top", `${this.stage.offsetTop}px`);
      // The open artwork has ~24 transparent rows above its leather edge
      // (1024px source height). Position the toolbar against that visible edge.
      this.shell.style.setProperty("--journal-toolbar-art-inset", `${bookWidth * (850 / 1280) * (24 / 1024)}px`);
      this.shell.style.setProperty("--journal-navigation-top", `${this.stage.offsetTop + 50}px`);
      this.shell.dataset.navigationPlacement = !direct && bookWidth > 0 && navigationSpace >= 128 ? "side" : "compact";
      // Without size observation keep the compact layout: a growing book must
      // never run into rails positioned from an earlier width measurement.
      const wide = !direct && Boolean(this.observer) && width >= 1100 && bookWidth > 0 && leftMargin >= 152 && rightMargin >= 152;
      this.shell.style.setProperty("--journal-shell-left", `${Math.max(0, leftMargin - 76)}px`);
      this.shell.style.setProperty("--journal-shell-right", `${Math.max(0, rightMargin - 136)}px`);
      this.shell.style.setProperty("--journal-shell-context-left", `${Math.max(0, leftMargin - 224)}px`);
      if (wide !== this.wide) {
        this.wide = wide;
        // Geometry chooses panel placement; opening it is an explicit user action.
      }
      this.render();
      const toolsWidth = this.topTools.getBoundingClientRect().width / scale;
      const compositionWidth = Math.max(bookWidth, toolsWidth, direct ? Math.min(width, 560) : 0);
      let rightOffset = viewportWidth > 760 && viewportWidth <= 1440
        ? Math.max(0, Math.min(40 / scale, (available / scale - compositionWidth) / 2 - 8 / scale)) : 0;
      if (!direct && sidebarRight > 0 && bookWidth > 0) {
        const centerX = (sidebarRight + viewportWidth) / 2;
        const leftEdge = centerX - bookWidth * scale / 2 + Math.min(0, coverLeft - penWidth / 2) * scale;
        const rightEdge = centerX + bookWidth * scale / 2;
        const minimumOffset = Math.max(0, (sidebarRight + 8 - leftEdge) / scale);
        const maximumOffset = Math.max(0, (viewportWidth - 8 - rightEdge) / scale);
        rightOffset = Math.min(maximumOffset, Math.max(rightOffset, minimumOffset));
      }
      this.workspace.style.setProperty("--journal-composition-offset", `${rightOffset}px`);
      const measuredWidth = `${toolsWidth}px`;
      if (toolsWidth > 0 && this.shell.style.getPropertyValue("--journal-toolbar-measured-width") !== measuredWidth) {
        this.shell.style.setProperty("--journal-toolbar-measured-width", measuredWidth);
      }
      if (presentationChanged) this.onPresentationChange();
      root.MentorJournalBackground?.syncLayout();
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
      if (this.active && !this.isPhotoFormOpen() && state.selectedElement?.nodeId && state.selectedElement.nodeId !== previous) {
        this.cancelUpload(); this.clearInsertionContext(); this.popover = state.selectedElement.type === "journal_image" ? null : "element"; this.trigger = null;
      } else if (this.popover === "element" && !state.selectedElement) this.popover = null;
      this.render();
    }
    captionKey() { const ref = this.editorState.selectedElement; return ref ? `${ref.journalId}:${ref.nodeId}` : ""; }
    isPhotoFormOpen() { return this.active && this.popover === "image"; }
    cancelUpload() { this.uploadIntent++; this.uploadBusy = false; this.uploadError = null; this.imagePicking = false; this.imageReplacement = null; this.photoEditContext?.invalidate?.(); this.photoEditContext = null; this.photoFiles = null; this.photoDraft = null; if (this.photoPreviewURL) root.URL.revokeObjectURL(this.photoPreviewURL); this.photoPreviewURL = null; this.imageInput.value = ""; this.avInput.value = ""; this.attachmentInput.value = ""; this.drawing?.reset(); }
    openImagePicker(reference = null, trigger = null) {
      if (!this.active || this.uploadBusy) return false;
      this.cancelUpload(); this.clearInsertionContext();
      if (!reference && !this.captureInsertionContext()) return false;
      const editContext = reference ? this.captureImageEdit(reference) : null;
      if (reference && !editContext) return false;
      this.imagePicking = true; this.imageReplacement = reference;
      this.photoEditContext = editContext;
      this.popover = "image"; this.trigger = trigger; this.photoFrameIndex = Math.max(0,
        root.MentorJournalData.PhotoFrames.entries.findIndex((entry) => entry.key === editContext?.attributes.frameKey));
      this.imageInput.multiple = !reference; this.imageInput.value = "";
      this.render(); if (editContext) this.loadPhotoEdit(editContext); this.reveal(); return true;
    }
    async loadPhotoEdit(context) {
      const intent = ++this.uploadIntent;
      const current = () => intent === this.uploadIntent && this.active && this.popover === "image" && context.isCurrent();
      this.uploadBusy = true; this.uploadError = null; this.render();
      try {
        const record = await context.load();
        if (!current()) return;
        this.photoPreviewURL = root.URL.createObjectURL(record.blob);
        this.photoFiles = Object.freeze([record.blob]);
        this.photoDraft = Object.freeze({ records: Object.freeze([record]), mediaContext: context });
      } catch (error) {
        if (intent === this.uploadIntent) this.uploadError = error?.code === "JOURNAL_MEDIA_CONTEXT_EXPIRED" ? "imageCancelled" : "imageLoadError";
      } finally { if (intent === this.uploadIntent) { this.uploadBusy = false; this.render(); } }
    }
    renderPhotoComposer() {
      const composer = this.photoWindow.element;
      this.photoWindow.setVisible(this.active && this.popover === "image");
      if (composer.hidden) return;
      if (this.photoApplyingIntent !== this.uploadIntent && ((this.photoDraft && !this.photoDraft.mediaContext.isCurrent()) || (this.photoEditContext && !this.photoEditContext.isCurrent()))) {
        this.cancelUpload(); this.clearInsertionContext(); this.popover = null; this.trigger = null;
        this.photoWindow.setVisible(false); this.context.hidden = true; return;
      }
      this.photoWindow.renderLanguage();
      const frames = root.MentorJournalData.PhotoFrames.entries;
      const index = this.photoFrameIndex || 0, frame = frames[index];
      const preview = composer.querySelector('[data-panel="journal-photo-preview"]'), photo = preview.querySelector(".journal-photo");
      photo.style.setProperty("--journal-frame-aspect", String(frame.aspect)); photo.dataset.frameKey = frame.key;
      Object.entries(frame.window).forEach(([name, value]) => photo.style.setProperty(`--journal-photo-${name}`, `${value * 100}%`));
      const image = photo.querySelector(".journal-photo-preview-image"), artwork = photo.querySelector(".journal-photo-preview-frame");
      image.hidden = !this.photoPreviewURL;
      if (this.photoPreviewURL && image.getAttribute("src") !== this.photoPreviewURL) image.src = this.photoPreviewURL;
      else if (!this.photoPreviewURL) image.removeAttribute("src");
      if (artwork.getAttribute("src") !== frame.src) artwork.src = frame.src;
      composer.querySelector('[data-panel="journal-photo-frame-label"]').textContent = this.translate(index ? "photoFrameNumber" : "photoFrameLegacy", { index, count: frames.length });
      composer.querySelector('[data-panel="journal-photo-composer-status"]').textContent = this.translate(this.uploadError || (this.uploadBusy ? "imagePreparing" : this.photoFiles?.length ? "photoBatchCount" : "photoChooseHint"), { count: this.photoFiles?.length || 0 });
      composer.querySelector('[data-journal-shell-action="photo-choose"]').disabled = !this.active || this.uploadBusy;
      composer.querySelector('[data-journal-shell-action="photo-insert"]').disabled = !this.active || this.uploadBusy || !this.photoFiles?.length;
      composer.querySelector('[data-journal-shell-action="photo-choose"]').textContent = this.translate(this.imageReplacement ? "photoReplace" : "imageChoose");
      composer.querySelector('[data-journal-shell-action="photo-insert"]').textContent = this.translate(this.imageReplacement ? "photoSaveChanges" : "photoInsert");
    }
    async insertPhotoDraft() {
      if (!this.active || this.uploadBusy || this.popover !== "image" || !this.photoFiles?.length) return;
      const intent = ++this.uploadIntent, frame = root.MentorJournalData.PhotoFrames.entries[this.photoFrameIndex || 0];
      const editedReference = this.imageReplacement;
      this.uploadBusy = true; this.photoApplyingIntent = intent; this.uploadError = null; this.render();
      try {
        const frameKey = frame.key === "vintage-tape" ? null : frame.key;
        const inserted = await (this.imageReplacement
          ? this.replaceImage(this.imageReplacement, this.photoFiles[0], { frameKey, draft: this.photoDraft })
          : this.importImages(this.photoFiles, frameKey, this.photoDraft));
        if (intent !== this.uploadIntent) return;
        if (inserted) {
          const record = this.photoDraft.records[0], reference = editedReference ? { ...editedReference, mediaId: record.id } : this.getImageReference(record.id);
          const context = reference && this.captureImageEdit(reference);
          if (context) {
            this.photoEditContext?.invalidate?.(); this.photoEditContext = context; this.imageReplacement = reference;
            this.imageInput.multiple = false; this.photoFiles = Object.freeze([record.blob]);
            this.photoDraft = Object.freeze({ records: Object.freeze([record]), mediaContext: context });
          } else this.uploadError = "imageCancelled";
        } else this.uploadError = "imageImportError";
      } catch (error) { if (intent === this.uploadIntent) this.uploadError = error?.code === "JOURNAL_MEDIA_CONTEXT_EXPIRED" ? "imageCancelled" : "imageImportError"; }
      finally {
        if (this.photoApplyingIntent === intent) this.photoApplyingIntent = null;
        if (intent === this.uploadIntent) { this.uploadBusy = false; this.render(); }
      }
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
        const owner = replacement ? this.photoEditContext : this.captureMediaContext();
        const current = () => intent === this.uploadIntent && this.active && this.popover === "image" && owner?.isCurrent();
        if (!current()) return;
        const records = await root.MentorJournalImagePreparer.prepare(files, { ...owner.owner, isCurrent: current });
        if (!current()) return;
        const previewURL = root.URL.createObjectURL(records[0].blob);
        if (this.photoPreviewURL) root.URL.revokeObjectURL(this.photoPreviewURL);
        this.photoPreviewURL = previewURL; this.photoFiles = Object.freeze([...files]);
        this.photoDraft = Object.freeze({ records: Object.freeze([...records]), mediaContext: owner });
      } catch (error) {
        if (intent !== this.uploadIntent) return;
        this.uploadError = error?.code === "JOURNAL_MEDIA_CONTEXT_EXPIRED" ? "imageCancelled" : error?.code === "JOURNAL_MEDIA_INVALID" ? "imageInvalid" : error?.code === "JOURNAL_IMAGE_INSERT_UNSUPPORTED" ? "imageInsertUnsupported" : "imageImportError";
      } finally {
        if (intent === this.uploadIntent) { this.uploadBusy = false; this.imageInput.value = ""; this.render(); }
      }
    }
    setLayout(page) {
      if (page.journalId && this.pagination.journalId && page.journalId !== this.pagination.journalId) {
        this.cancelUpload(); this.clearInsertionContext(); this.popover = null; this.trigger = null;
        this.titleDrafts.clear(); this.titleInput.dataset.nodeId = "";
      }
      this.pagination = page;
      if (page.visibleColumns === 1) this.page = page.startPage % 2 ? "left" : "right";
      else if (page.startPage === page.endPage) this.page = "left";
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
        button.disabled = !this.active || !state.enabled || (name === "undo" && !state.canUndo) || (name === "redo" && !state.canRedo)
          || (["alignment", "paragraph", "heading"].includes(name) && state.pageBlockRestricted) || (["quote", "bulletList", "orderedList"].includes(name) && state.pageStructureRestricted);
        if (["bold", "italic", "underline", "alignment"].includes(name)) button.setAttribute("aria-pressed", String(name === "alignment" ? state.alignment === button.dataset.richArg : Boolean(state[name])));
        if (["paragraph", "heading"].includes(name)) button.setAttribute("aria-pressed", String(state.block === (name === "paragraph" ? "paragraph" : `h${button.dataset.richArg}`)));
      });
      this.shell.querySelectorAll("[data-journal-rich-value]").forEach((control) => {
        control.disabled = !this.active || !state.enabled || (control.dataset.journalRichValue === "block" && state.pageBlockRestricted);
        const key = control.dataset.journalRichValue;
        if (this.document.activeElement !== control) control.value = String(state[key] ?? (key === "color" ? "#4a2c16" : ""));
      });
      this.styleTrigger.disabled = !this.active || !state.enabled || Boolean(state.pageBlockRestricted);
      this.moreTrigger.disabled = !this.active || !state.enabled;
    }
    render() {
      if (this.destroyed) return;
      this.shell.hidden = !this.browsing;
      // Keep the visual surface mounted while the cover returns. Editing stops
      // immediately; CSS alone animates the non-interactive closing surface.
      this.topTools.hidden = !this.browsing;
      this.topTools.inert = !this.active;
      this.topTools.setAttribute("aria-hidden", String(!this.active));
      this.topTools.dataset.expanded = String(this.active);
      if (!this.active) this.closeFormatMenu();
      this.shell.querySelector('[data-panel="journal-section-title"]').hidden = !this.active;
      this.shell.dataset.shellLayout = this.wide ? "wide" : "compact";
      this.shell.dataset.context = this.popover || "";
      this.context.hidden = !this.active || !this.popover || this.popover === "image";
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
      this.renderPhotoComposer();
      this.shell.querySelector("#journalShellContextNote").hidden = this.popover === "image";
      const uploadStatus = this.shell.querySelector('[data-panel="journal-image-upload-status"]');
      uploadStatus.hidden = this.popover === "image" || (!this.uploadBusy && !this.uploadError);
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
      insert.disabled = !availableTool || !this.editorState.enabled || specialTool
        || (this.popover === "heading" && this.editorState.pageBlockRestricted) || (this.popover === "quote" && this.editorState.pageStructureRestricted);
      insert.textContent = this.translate(availableTool ? this.popover === "separator" ? "elementInsert" : "richApply" : "shellInsert");
      this.shell.querySelector("#journalShellContextNote").textContent = this.translate(this.popover === "drawing" ? "drawingHint" : this.popover === "attachment" ? "attachmentLimits" : avTool ? "avInsertHint" : this.popover === "element" ? selected?.type === "separator" ? "elementSelectedHint" : "mediaSelectedHint" : this.popover === "image" ? "imageInsertHint" : this.popover === "symbols" ? "symbolInsertHint" : this.popover === "separator" ? "elementInsertHint" : availableTool ? "richToolReady" : "shellToolFuture");
      this.shell.querySelector('[data-panel="journal-current-spread"]').textContent = this.pageLabel();
      this.renderSpreads();
      this.shell.querySelector('[data-panel="journal-page-count"]').textContent = this.translate("richPageCount", { count: this.pagination.columns });
      this.shell.querySelector('[data-journal-shell-action="previous"]').disabled = this.pagination.index === 0;
      this.shell.querySelector('[data-journal-shell-action="next"]').disabled = this.pagination.index >= this.pagination.count - 1;
      this.shell.querySelector('[data-journal-shell-action="page-right"]').disabled = Math.floor((this.pagination.startPage - 1) / 2) * 2 + 2 > this.pagination.columns;
      this.renderFormatMenus();
      const needsListener = this.browsing && Boolean(this.popover || this.formatPopover || (!this.wide && this.navigationOpen));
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
        if (this.topTools.contains(node)) node.removeAttribute("title");
        else node.setAttribute("title", label);
      });
      this.render();
      if (this.formatHintControl) this.showFormatHint(this.formatHintControl);
    }
    showFormatHint(control) {
      this.hideFormatHint();
      if (!this.active || control.disabled) return;
      this.formatHintControl = control;
      this.formatHintDescription = control.getAttribute("aria-describedby");
      control.setAttribute("aria-describedby", [this.formatHintDescription, this.formatTooltip.id].filter(Boolean).join(" "));
      this.formatTooltip.textContent = control.getAttribute("aria-label");
      this.formatTooltip.hidden = false;
      const bounds = this.topTools.getBoundingClientRect(), target = control.getBoundingClientRect();
      const workspace = this.workspace.getBoundingClientRect();
      const half = Math.min(this.formatTooltip.getBoundingClientRect().width / 2, bounds.width / 2);
      const center = Math.max(half, Math.min(bounds.width - half, target.left + target.width / 2 - bounds.left));
      // The tooltip is a sibling of the transformed toolbar, so it can paint
      // above the ornament. Anchor it in the workspace's coordinate system.
      this.formatTooltip.style.left = `${(bounds.left + center - workspace.left) / this.scale}px`;
      this.formatTooltip.style.top = `${(bounds.top - workspace.top) / this.scale - 6}px`;
    }
    hideFormatHint() {
      if (this.formatHintControl) {
        if (this.formatHintDescription === null) this.formatHintControl.removeAttribute("aria-describedby");
        else this.formatHintControl.setAttribute("aria-describedby", this.formatHintDescription);
      }
      this.formatHintControl = null;
      this.formatTooltip.hidden = true;
    }
    renderFormatMenus() {
      this.stylePopup.hidden = this.formatPopover !== "style";
      this.morePopup.hidden = this.formatPopover !== "more";
      this.styleTrigger.setAttribute("aria-expanded", String(!this.stylePopup.hidden));
      this.moreTrigger.setAttribute("aria-expanded", String(!this.morePopup.hidden));
    }
    closeFormatMenu(restoreFocus = false) {
      const trigger = this.formatPopover === "style" ? this.styleTrigger : this.moreTrigger;
      this.formatPopover = null;
      this.hideFormatHint();
      this.renderFormatMenus();
      if (restoreFocus && this.active && !trigger.disabled) trigger.focus({ preventScroll: true });
    }
    toggleFormatMenu(name) {
      if (!this.active) return;
      if (this.formatPopover === name) { this.closeFormatMenu(true); this.render(); return; }
      if (!this.isPhotoFormOpen()) this.closeContext(false, { preserveSelection: true });
      this.formatPopover = name;
      this.render();
      (name === "style" ? this.stylePopup : this.morePopup).querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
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
      this.closeFormatMenu();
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
      const control = this.popover === "image" ? this.photoWindow.element.querySelector('[data-journal-shell-action="photo-choose"]')
        : this.popover ? this.closeButton : this.navigation.querySelector('[aria-current="page"]');
      (control?.disabled && this.popover === "image" ? this.photoWindow.element.querySelector("[data-photo-window-drag]") : control)?.focus({ preventScroll: !this.direct });
    }
    openTool(tool, trigger) {
      if (!this.active || (tool !== "choose" && !tools.some(([id]) => id === tool))) return false;
      this.closeFormatMenu();
      if (tool === "image") return this.openImagePicker(null, trigger);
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
        const inPopup = this.stylePopup.contains(command) || this.morePopup.contains(command);
        this.hideFormatHint();
        const name = command.dataset.journalRichCommand;
        this.executeCommand(name, name === "heading" ? Number(command.dataset.richArg) : command.dataset.richArg || undefined);
        if (inPopup) { this.closeFormatMenu(); this.render(); }
        return;
      }
      const button = event.target.closest?.("button[data-journal-shell-action]");
      if (!button || (!this.shell.contains(button) && !this.photoWindow.element.contains(button)) || button.disabled) return;
      const action = button.dataset.journalShellAction;
      if (action === "photo-choose") { if (this.active && !this.uploadBusy && this.popover === "image") { this.imagePicking = true; this.imageInput.value = ""; this.imageInput.click(); } return; }
      if (action === "photo-insert") { this.insertPhotoDraft(); return; }
      if (action === "photo-previous" || action === "photo-next") {
        if (this.popover === "image" && this.active) {
          const count = root.MentorJournalData.PhotoFrames.entries.length;
          this.photoFrameIndex = ((this.photoFrameIndex || 0) + (action === "photo-next" ? 1 : -1) + count) % count;
          this.renderPhotoComposer();
        }
        return;
      }
      if (!action) return;
      if (!this.active && !["previous", "next", "spread", "page-left", "page-right", "navigation", "retry-position"].includes(action)) return;
      this.hideFormatHint();
      if (action === "format-style" || action === "format-more") { this.toggleFormatMenu(action === "format-style" ? "style" : "more"); return; }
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
        this.closeFormatMenu();
        if (!this.isPhotoFormOpen()) {
          this.cancelUpload(); this.clearInsertionContext(); this.popover = null;
        }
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
      if (this.isPhotoFormOpen()) return;
      if (this.photoWindow.element.contains(event.target)) return;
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
      if (value) this.executeCommand(key, key === "fontSize" ? Number(value) : value);
      if (key === "color") { this.closeFormatMenu(); this.render(); }
    }
    handleKeydown(event) {
      if (root.MentorJournalAVViews.isControlEvent(event)) return;
      if (!this.browsing || root.MentorUIEvents.isTextEditingEvent(event) || event.target.closest?.("input, select, [contenteditable]")) return;
      if (this.formatPopover) {
        if (event.key === "Escape") {
          event.preventDefault(); event.stopImmediatePropagation(); this.closeFormatMenu(true); this.render(); return;
        }
        const popup = this.formatPopover === "style" ? this.stylePopup : this.morePopup;
        if (popup.contains(event.target) && ["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
          const controls = [...popup.querySelectorAll("button:not(:disabled), input:not(:disabled)")];
          const index = controls.indexOf(this.document.activeElement);
          const next = event.key === "Home" ? 0 : event.key === "End" ? controls.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + controls.length) % controls.length;
          event.preventDefault(); event.stopImmediatePropagation(); controls[next]?.focus({ preventScroll: true }); return;
        }
      }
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
        (this.navButton.hidden ? this.stage : this.navButton).focus({ preventScroll: true });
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
      this.refreshLayout();
    }
    destroy() {
      if (this.destroyed) return;
      this.deactivate();
      this.destroyed = true;
      this.photoWindow.destroy();
      this.drawing?.destroy();
      this.observer?.disconnect();
      root.removeEventListener("resize", this.viewportResize);
      this.host.removeEventListener("click", this.click);
      this.host.removeEventListener("keydown", this.keydown, true);
      this.host.removeEventListener("pointerdown", this.pointer);
      this.topTools.removeEventListener("pointerover", this.formatOver);
      this.topTools.removeEventListener("pointerout", this.formatOut);
      this.host.removeEventListener("change", this.change);
      this.host.removeEventListener("input", this.input);
      this.document.removeEventListener("pointerdown", this.outside, true);
    }
  }
  root.MentorJournalEditorShell = JournalEditorShell;
})(window);
