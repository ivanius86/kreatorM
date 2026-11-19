(function (root) {
  "use strict";
  class AttachmentView {
    constructor(node, options) {
      Object.assign(this, { node, options }); this.owner = options.getOwner(); this.generation = 0; this.urls = new Map();
      this.dom = root.document.createElement("figure"); this.dom.contentEditable = "false";
      this.dom.className = "journal-flow-attachment"; this.dom.dataset.journalElement = "attachment";
      this.name = root.document.createElement("strong"); this.info = root.document.createElement("small");
      this.download = root.document.createElement("button"); this.download.type = "button";
      this.select = root.document.createElement("button"); this.select.type = "button";
      this.status = root.document.createElement("span"); this.status.setAttribute("role", "status");
      this.download.addEventListener("click", () => this.downloadFile());
      this.select.addEventListener("click", () => { if (this.options.isEditable() && this.owner === this.options.getOwner()) this.options.selectElement(this.node.attrs.id); });
      this.dom.append(this.name, this.info, this.download, this.select, this.status); this.renderLanguage();
    }
    renderLanguage() {
      this.dom.dataset.journalNode = this.node.attrs.id; this.name.textContent = this.node.attrs.filename;
      this.info.textContent = `${this.node.attrs.mimeType === "application/pdf" ? "PDF" : "TXT"} · ${(this.node.attrs.byteSize / 1024).toFixed(1)} KiB`;
      this.download.textContent = this.options.translate("attachmentDownload"); this.download.disabled = Boolean(this.busy);
      this.select.textContent = this.options.translate("placementSelect"); this.select.hidden = !this.options.isEditable();
      this.status.textContent = this.options.translate(this.error ? "attachmentUnavailable" : this.busy ? "attachmentPreparing" : "attachmentLocal");
    }
    update(node) {
      if (node.type !== this.node.type || this.owner !== this.options.getOwner()) return false;
      if (node.attrs.mediaId !== this.node.attrs.mediaId) { this.generation++; this.busy = false; }
      this.node = node; this.renderLanguage(); return true;
    }
    async downloadFile() {
      if (this.destroyed || this.busy || this.owner !== this.options.getOwner()) return;
      const generation = ++this.generation, attrs = this.node.attrs;
      this.busy = true; this.error = false; this.renderLanguage();
      try {
        const record = await this.options.getMedia(this.owner, attrs.mediaId);
        if (this.destroyed || generation !== this.generation || this.owner !== this.options.getOwner()) return;
        root.MentorJournalData.AttachmentPolicy.validateRecord(record);
        if (record.journalId !== this.owner || record.id !== attrs.mediaId || ["filename", "byteSize", "mimeType"].some((key) => record[key] !== attrs[key])) throw new Error("JOURNAL_ATTACHMENT_MISMATCH");
        const url = root.URL.createObjectURL(record.blob), link = root.document.createElement("a");
        link.href = url; link.download = attrs.filename; link.hidden = true; link.rel = "noopener";
        root.document.body.append(link); link.click(); link.remove();
        const timer = root.setTimeout(() => { root.URL.revokeObjectURL(url); this.urls.delete(url); }, 1000);
        this.urls.set(url, timer);
      } catch (_) { if (!this.destroyed && generation === this.generation) this.error = true; }
      finally { if (!this.destroyed && generation === this.generation) { this.busy = false; this.renderLanguage(); } }
    }
    stopEvent(event) { return Boolean(event.target.closest?.("button")); }
    ignoreMutation() { return true; }
    destroy() {
      this.destroyed = true; this.generation++;
      this.urls.forEach((timer, url) => { root.clearTimeout(timer); root.URL.revokeObjectURL(url); }); this.urls.clear();
      this.options.onDestroy?.(this);
    }
  }
  root.MentorJournalAttachmentView = AttachmentView;
})(window);
