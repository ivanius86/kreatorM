(function (root) {
  "use strict";
  class ImageView {
    constructor(node, options) {
      this.node = node; this.options = options; this.owner = options.getOwner();
      this.document = options.document || root.document;
      this.generation = 0; this.destroyed = false; this.url = null;
      this.dom = this.document.createElement("figure"); this.dom.contentEditable = "false";
      this.dom.className = "journal-flow-image"; this.dom.dataset.journalElement = "image";
      this.photo = this.document.createElement("div"); this.photo.className = "journal-photo";
      this.photo.dataset.panel = "journal-photo";
      const aperture = root.MentorJournalData.Placement?.PHOTO_WINDOW;
      if (aperture) Object.entries(aperture).forEach(([name, value]) => this.photo.style.setProperty(`--journal-photo-${name}`, `${value * 100}%`));
      this.image = this.document.createElement("img"); this.image.draggable = false; this.image.alt = "";
      this.image.className = "journal-photo-image";
      this.frame = this.document.createElement("img"); this.frame.className = "journal-photo-frame";
      this.frame.dataset.panel = "journal-photo-frame";
      this.frame.alt = ""; this.frame.draggable = false; this.frame.setAttribute("aria-hidden", "true");
      this.frame.addEventListener("error", () => { this.frame.hidden = true; this.photo.dataset.frameError = "true"; });
      this.photo.append(this.image, this.frame);
      this.tools = this.document.createElement("div"); this.tools.className = "journal-photo-tools";
      this.tools.dataset.panel = "journal-photo-tools"; this.tools.setAttribute("role", "toolbar");
      [["rotate-left", "↶"], ["rotate-right", "↷"], ["shrink", "−"], ["grow", "+"], ["lock", ""], ["replace", "✎"], ["remove", "×"]].forEach(([action, symbol]) => {
        const button = this.document.createElement("button"); button.type = "button";
        button.dataset.journalPhotoAction = action; button.textContent = symbol;
        if (action === "lock") button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="10" width="12" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
        button.addEventListener("click", () => {
          if (!this.destroyed && this.owner === this.options.getOwner() && this.options.isEditable?.() && (!this.node.attrs.placement?.locked || ["replace", "remove", "lock"].includes(action))) this.options.transformImage?.(this.node.attrs.id, action);
        });
        this.tools.append(button);
      });
      this.status = this.document.createElement("span"); this.status.setAttribute("role", "status");
      this.retry = this.document.createElement("button"); this.retry.type = "button";
      this.retry.addEventListener("click", () => this.load());
      this.caption = this.document.createElement("figcaption");
      this.captionButton = this.document.createElement("button"); this.captionButton.type = "button";
      this.captionButton.addEventListener("click", () => this.openCaption());
      this.caption.append(this.captionButton); this.dom.append(this.photo, this.status, this.retry, this.caption, this.tools);
      this.dom.addEventListener("dragstart", (event) => event.preventDefault());
      this.dom.addEventListener("pointerenter", () => this.options.hoverPhoto?.(this.node.attrs.id, true));
      this.dom.addEventListener("pointerleave", (event) => this.options.hoverPhoto?.(this.node.attrs.id, false, event.relatedTarget));
      this.dom.addEventListener("pointerdown", (event) => {
        if (event.target.closest?.("button,input,textarea,select") || this.destroyed || this.owner !== this.options.getOwner() || !this.options.isEditable?.()) return;
        delete this.dom.dataset.journalDragMoved;
        this.options.startPhotoDrag?.(this.node.attrs.id, event, this.dom);
      });
      this.dom.addEventListener("click", (event) => {
        if (this.dom.dataset.journalDragMoved === "true") { event.preventDefault(); event.stopPropagation(); return; }
        if (!event.target.closest?.("button,input,textarea,select") && !this.destroyed && this.owner === this.options.getOwner() && this.options.isEditable?.()) this.options.selectElement?.(this.node.attrs.id);
      });
      this.dom.addEventListener("dblclick", (event) => {
        if (this.dom.dataset.journalDragMoved === "true") { event.preventDefault(); event.stopPropagation(); return; }
        if (event.target.closest?.("button,input,textarea,select") || this.destroyed || this.owner !== this.options.getOwner() || !this.options.isEditable?.()) return;
        event.preventDefault(); this.options.requestImageReplacement?.(this.node.attrs.id);
      });
      this.render(); this.load();
    }
    renderLanguage() {
      const t = this.options.translate;
      this.status.textContent = t(this.state === "error" ? "imageLoadError" : "imageLoading");
      this.retry.textContent = t("retry"); this.captionButton.title = t("imageCaptionOpen");
      this.image.alt = this.node.attrs.caption || t("shellImage");
      this.tools.setAttribute("aria-label", t("photoControls"));
      this.tools.hidden = !this.options.isEditable?.();
      this.dom.tabIndex = this.options.isEditable?.() ? 0 : -1;
      this.dom.dataset.photoDraggable = String(Boolean(this.options.isEditable?.() && !this.node.attrs.placement?.locked));
      this.tools.querySelectorAll("button").forEach((button) => {
        const action = button.dataset.journalPhotoAction;
        const label = t({ move: "placementMove", "rotate-left": "photoRotateLeft", "rotate-right": "photoRotateRight", shrink: "photoShrink", grow: "photoGrow", replace: "photoReplace", remove: "elementDelete", lock: this.node.attrs.placement?.locked ? "placementUnlock" : "placementLock" }[action]);
        button.setAttribute("aria-label", label); button.title = label;
        button.disabled = !this.options.isEditable?.() || Boolean(this.node.attrs.placement?.locked && !["replace", "remove", "lock"].includes(action));
      });
      if (this.dialogClose) this.dialogClose.textContent = t("shellClose");
      this.dialog?.setAttribute("aria-label", t("imageCaption"));
    }
    render() {
      this.dom.dataset.journalNode = this.node.attrs.id;
      const frame = root.MentorJournalData.PhotoFrames.get(this.node.attrs.frameKey);
      this.photo.dataset.frameKey = this.dom.dataset.frameKey = frame.key;
      this.dom.style.setProperty("--journal-frame-aspect", String(frame.aspect));
      Object.entries(frame.window).forEach(([name, value]) => this.photo.style.setProperty(`--journal-photo-${name}`, `${value * 100}%`));
      if (this.frame.getAttribute("src") !== frame.src) { this.frame.hidden = false; delete this.photo.dataset.frameError; this.frame.src = frame.src; }
      this.caption.hidden = !this.node.attrs.caption;
      this.captionButton.textContent = this.node.attrs.caption;
      if (this.dialogText) this.dialogText.textContent = this.node.attrs.caption;
      this.renderLanguage();
    }
    setState(state) {
      this.state = state; this.dom.dataset.mediaState = state;
      this.image.hidden = state !== "ready"; this.status.hidden = state === "ready";
      this.photo.hidden = state !== "ready";
      this.retry.hidden = state !== "error"; this.renderLanguage();
    }
    revoke() { if (this.url) root.URL.revokeObjectURL(this.url); this.url = null; }
    async load() {
      const generation = ++this.generation, owner = this.owner, mediaId = this.node.attrs.mediaId;
      this.image.onload = this.image.onerror = null; this.image.removeAttribute("src"); this.revoke(); this.setState("loading");
      const current = () => !this.destroyed && generation === this.generation && this.owner === owner && this.options.getOwner() === owner && this.node.attrs.mediaId === mediaId;
      try {
        const record = await this.options.getMedia(owner, mediaId);
        if (!current()) return;
        root.MentorJournalData.MediaPolicy.validateRecord(record);
        if (record.journalId !== owner || record.width !== this.node.attrs.intrinsicWidth || record.height !== this.node.attrs.intrinsicHeight) throw new Error("JOURNAL_MEDIA_INVALID");
        this.url = root.URL.createObjectURL(record.blob);
        this.image.onload = () => { if (current()) { this.setState("ready"); this.options.onLayout(); } };
        this.image.onerror = () => { if (current()) { this.setState("error"); this.revoke(); } };
        this.image.src = this.url;
      } catch (_) { if (current()) this.setState("error"); }
    }
    update(node) {
      if (node.type !== this.node.type) return false;
      const changed = node.attrs.mediaId !== this.node.attrs.mediaId || this.owner !== this.options.getOwner();
      this.node = node; this.owner = this.options.getOwner(); this.render();
      if (changed) { this.closeCaption(); this.load(); }
      return true;
    }
    openCaption() {
      if (!this.node.attrs.caption || this.destroyed || this.dialog) return;
      this.previousFocus = this.document.activeElement;
      this.dialog = this.document.createElement("dialog"); this.dialog.className = "journal-image-caption-popup";
      this.dialog.dataset.panel = "journal-image-caption-dialog"; this.dialog.setAttribute("aria-label", this.options.translate("imageCaption"));
      this.dialog.setAttribute("aria-modal", "true");
      this.dialogText = this.document.createElement("p"); this.dialogText.textContent = this.node.attrs.caption;
      this.dialogClose = this.document.createElement("button"); this.dialogClose.type = "button"; this.dialogClose.textContent = this.options.translate("shellClose");
      this.dialogClose.addEventListener("click", () => this.closeCaption(true));
      this.dialog.append(this.dialogText, this.dialogClose); this.document.body.append(this.dialog);
      this.dialog.addEventListener("cancel", (event) => { event.preventDefault(); this.closeCaption(true); });
      this.dialog.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); this.closeCaption(true); }
        if (event.key === "Tab") { event.preventDefault(); this.dialogClose.focus(); }
      });
      if (typeof this.dialog.showModal === "function") this.dialog.showModal(); else this.dialog.setAttribute("open", "");
      this.dialogClose.focus({ preventScroll: true });
    }
    closeCaption(focus = false) {
      if (!this.dialog) return;
      this.dialog.remove(); this.dialog = this.dialogText = this.dialogClose = null;
      if (focus && this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true });
    }
    stopEvent(event) {
      return Boolean(event.target.closest?.("button")) || Boolean(this.options.isEditable?.() &&
        ["pointerdown", "mousedown", "dragstart"].includes(event.type));
    }
    ignoreMutation() { return true; }
    destroy() {
      this.destroyed = true; this.generation++; this.image.onload = this.image.onerror = null;
      this.revoke(); this.closeCaption(); this.options.onDestroy?.(this);
    }
  }
  class SymbolView {
    constructor(node, options) {
      this.node = node; this.options = options;
      this.dom = root.document.createElement("div"); this.dom.contentEditable = "false";
      this.dom.dataset.journalElement = "symbol"; this.dom.className = "journal-flow-symbol";
      this.dom.setAttribute("role", "img"); this.renderLanguage();
    }
    renderLanguage() {
      this.dom.dataset.journalNode = this.node.attrs.id;
      this.dom.dataset.journalSymbol = this.node.attrs.symbolKey;
      this.dom.textContent = root.MentorJournalData.MediaPolicy.SYMBOLS[this.node.attrs.symbolKey];
      this.dom.setAttribute("aria-label", this.options.translate(`symbol${this.node.attrs.symbolKey}`));
    }
    update(node) { if (node.type !== this.node.type) return false; this.node = node; this.renderLanguage(); return true; }
    ignoreMutation() { return true; }
    destroy() { this.options.onDestroy?.(this); }
  }
  root.MentorJournalMediaViews = Object.freeze({ ImageView, SymbolView });
})(window);
