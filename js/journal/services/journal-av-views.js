(function (root) {
  "use strict";
  const isControlEvent = (event) => Boolean(event.target?.closest?.("audio,video") || event.composedPath?.().some((node) => node?.matches?.("audio,video")));
  const time = (seconds) => { const value = Math.max(0, Math.floor(Number(seconds) || 0)); return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`; };
  class AVView {
    constructor(node, options) {
      this.node = node; this.options = options; this.owner = options.getOwner(); this.generation = 0; this.url = null;
      this.kind = node.type.name === "journal_audio" ? "audio" : "video";
      this.dom = root.document.createElement("figure"); this.dom.contentEditable = "false";
      this.dom.className = `journal-flow-av journal-flow-${this.kind}`; this.dom.dataset.journalElement = this.kind;
      this.player = root.document.createElement(this.kind); this.player.controls = true; this.player.preload = "metadata";
      this.player.autoplay = false; this.player.draggable = false; if (this.kind === "video") this.player.playsInline = true;
      this.status = root.document.createElement("span"); this.status.setAttribute("role", "status");
      this.playback = root.document.createElement("small");
      this.retry = root.document.createElement("button"); this.retry.type = "button"; this.retry.addEventListener("click", () => this.load());
      this.select = root.document.createElement("button"); this.select.type = "button";
      this.select.addEventListener("click", () => { if (this.options.isEditable() && this.owner === this.options.getOwner()) this.options.selectElement(this.node.attrs.id); });
      this.caption = root.document.createElement("button"); this.caption.type = "button"; this.caption.addEventListener("click", () => this.openCaption());
      this.dom.append(this.player, this.status, this.playback, this.retry, this.select, this.caption);
      this.player.onloadedmetadata = this.player.oncanplay = () => this.setState("ready");
      this.player.onerror = () => this.setState("error");
      this.player.onplay = this.player.onpause = this.player.ontimeupdate = this.player.onended = () => this.renderPlayback();
      this.render(); this.load();
    }
    renderLanguage() {
      const t = this.options.translate;
      this.status.textContent = t(this.state === "error" ? "avLoadError" : "avLoading");
      this.retry.textContent = t("retry"); this.select.textContent = t("avSelect");
      this.select.hidden = !this.options.isEditable(); this.player.setAttribute("aria-label", this.node.attrs.caption || t(this.kind === "audio" ? "shellAudio" : "shellVideo"));
      this.caption.title = t("imageCaptionOpen"); this.renderPlayback();
      if (this.dialog) { this.dialog.setAttribute("aria-label", t("avCaption")); this.dialog.querySelector("button").textContent = t("shellClose"); }
    }
    renderPlayback() {
      const key = this.player.paused ? "avPaused" : "avPlaying";
      this.playback.textContent = `${this.options.translate(key)} · ${time(this.player.currentTime)} / ${this.node.attrs.durationEstimated ? "≈ " : ""}${time(this.node.attrs.duration)}`;
      this.dom.dataset.playbackState = this.player.paused ? "paused" : "playing";
    }
    render() {
      this.dom.dataset.journalNode = this.node.attrs.id; this.caption.textContent = this.node.attrs.caption;
      this.caption.hidden = !this.node.attrs.caption;
      if (this.dialog) this.dialog.querySelector("p").textContent = this.node.attrs.caption;
      this.renderLanguage();
    }
    setState(state) { if (this.destroyed) return; this.state = state; this.dom.dataset.mediaState = state; this.status.hidden = state === "ready"; this.retry.hidden = state !== "error"; this.renderLanguage(); }
    pause() { try { this.player.pause(); } catch (_) {} }
    release() {
      this.pause(); this.player.removeAttribute("src"); try { this.player.load(); } catch (_) {}
      if (this.url) root.URL.revokeObjectURL(this.url); this.url = null;
    }
    async load() {
      const generation = ++this.generation, owner = this.owner, mediaId = this.node.attrs.mediaId;
      this.release(); this.setState("loading");
      try {
        const record = await this.options.getMedia(owner, mediaId);
        if (this.destroyed || generation !== this.generation || this.options.getOwner() !== owner) return;
        root.MentorJournalData.Model.validateMediaRecord(record);
        if (record.kind !== this.kind || record.journalId !== owner || record.duration !== this.node.attrs.duration) throw new Error("JOURNAL_MEDIA_INVALID");
        this.url = root.URL.createObjectURL(record.blob); this.player.src = this.url; this.player.load();
      } catch (_) { if (!this.destroyed && generation === this.generation) this.setState("error"); }
    }
    update(node) {
      if (node.type !== this.node.type) return false;
      const changed = node.attrs.mediaId !== this.node.attrs.mediaId || this.owner !== this.options.getOwner();
      this.node = node; this.owner = this.options.getOwner(); this.render();
      if (changed) { this.closeCaption(); this.load(); } return true;
    }
    openCaption() {
      if (!this.node.attrs.caption || this.dialog) return;
      const dialog = root.document.createElement("dialog"); this.dialog = dialog; this.previousFocus = root.document.activeElement;
      dialog.className = "journal-image-caption-popup"; dialog.dataset.panel = "journal-av-caption-dialog"; dialog.setAttribute("aria-modal", "true");
      const text = root.document.createElement("p"); text.textContent = this.node.attrs.caption;
      const button = root.document.createElement("button"); button.type = "button"; button.addEventListener("click", () => this.closeCaption(true));
      dialog.append(text, button); root.document.body.append(dialog); this.renderLanguage();
      dialog.addEventListener("cancel", (event) => { event.preventDefault(); this.closeCaption(true); });
      dialog.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); this.closeCaption(true); }
        else if (event.key === "Tab") { event.preventDefault(); button.focus(); }
      });
      if (dialog.showModal) dialog.showModal(); else dialog.setAttribute("open", ""); button.focus({ preventScroll: true });
    }
    closeCaption(focus = false) { this.dialog?.remove(); this.dialog = null; if (focus && this.previousFocus?.isConnected) this.previousFocus.focus({ preventScroll: true }); }
    stopEvent(event) { return isControlEvent(event) || Boolean(event.target.closest?.("button")); }
    ignoreMutation() { return true; }
    destroy() {
      this.destroyed = true; this.generation++;
      this.player.onloadedmetadata = this.player.oncanplay = this.player.onerror = this.player.onplay = this.player.onpause = this.player.ontimeupdate = this.player.onended = null;
      this.release(); this.closeCaption(); this.options.onDestroy?.(this);
    }
  }
  root.MentorJournalAVViews = Object.freeze({ AVView, isControlEvent, time });
})(window);
