(function (root) {
  "use strict";
  // The PM anchor owns the face even while its DOM is projected outside the columns.
  class PositionedView {
    constructor(node, face, options) {
      Object.assign(this, { node, face, options });
      this.dom = root.document.createElement("div");
      this.dom.className = "journal-media-anchor";
      this.spacer = root.document.createElement("div"); this.spacer.className = "journal-photo-spacer";
      this.spacer.setAttribute("aria-hidden", "true"); this.spacer.hidden = true; this.dom.append(this.spacer);
      this.portal = root.document.createElement("div");
      this.portal.className = "journal-positioned-media";
      this.portal.hidden = true;
      this.select = root.document.createElement("button");
      this.select.type = "button"; this.select.className = "journal-position-select";
      this.select.dataset.journalPlacementSelect = "";
      this.select.addEventListener("click", () => {
        if (this.options.isEditable()) this.options.selectElement(this.node.attrs.id);
      });
      this.sync();
    }
    sync() {
      const free = Boolean(this.node.attrs.placement);
      if (this.previewingFlow && free) { this.previewingFlow = false; this.dom.style.height = ""; }
      this.spacer.hidden = !(free && this.node.attrs.placement.reserveFlow);
      this.dom.dataset.reserveFlow = String(!this.spacer.hidden);
      if (this.node.type.name === "journal_image") {
        const frame = root.MentorJournalData.PhotoFrames.get(this.node.attrs.frameKey);
        this.spacer.dataset.frameKey = frame.key; this.spacer.style.setProperty("--journal-frame-aspect", String(frame.aspect));
      }
      this.dom.dataset.journalNode = this.node.attrs.id;
      this.dom.dataset.placement = free ? "free" : "flow";
      this.portal.dataset.journalFreeNode = this.node.attrs.id;
      this.portal.dataset.mediaKind = this.node.type.name;
      if (this.free !== free) {
        this.face.pause?.();
        this.free = free;
        if (free) {
          this.portal.append(this.face.dom, this.select);
          this.options.layer.append(this.portal);
        } else { this.dom.append(this.face.dom); this.portal.remove(); }
      }
      this.renderLanguage();
      if (this.metrics) this.project(this.metrics);
    }
    update(node) {
      if (!this.face.update(node)) return false;
      this.node = node; this.sync(); return true;
    }
    project(metrics, rect = this.node.attrs.placement?.rect, preview = false) {
      this.metrics = metrics;
      if (!this.free && preview && rect) {
        if (!this.previewingFlow) {
          this.spacer.hidden = false; this.dom.dataset.reserveFlow = "true";
          this.previewingFlow = true;
          this.portal.append(this.face.dom, this.select); this.options.layer.append(this.portal);
        }
      } else if (!this.free) {
        if (this.previewingFlow) { this.previewingFlow = false; this.dom.append(this.face.dom); this.portal.remove(); this.dom.style.height = ""; this.spacer.hidden = true; this.dom.dataset.reserveFlow = "false"; }
        return null;
      }
      if (!rect) return null;
      const rotation = this.node.attrs.placement?.rotation || 0;
      const allowOverflow = this.node.type.name === "journal_image" || this.node.attrs.placement?.allowOverflow === true;
      if (this.node.type.name === "journal_image") rect = root.MentorJournalData.Placement.fitPhoto(rect, rotation, metrics.pageWidth, metrics.pageHeight, root.MentorJournalData.PhotoFrames.get(this.node.attrs.frameKey));
      else if (rotation && !allowOverflow) rect = root.MentorJournalData.Placement.fitRotated(rect, rotation, metrics.pageWidth, metrics.pageHeight);
      const box = root.MentorJournalData.Placement.project({ ...metrics, rect, allowOverflow });
      box.rotation = rotation;
      box.kind = this.node.type.name;
      ["left", "top", "width", "height"].forEach((key) => { this.portal.style[key] = `${box[key]}px`; });
      this.portal.style.transform = `rotate(${rotation}deg)`;
      if (!box.visible && !this.portal.hidden) this.pause();
      this.portal.hidden = !box.visible;
      return box;
    }
    renderLanguage() {
      this.face.renderLanguage();
      this.select.textContent = this.options.translate("placementSelect");
      this.select.hidden = !this.options.isEditable() || ["journal_image", "journal_audio", "journal_video"].includes(this.node.type.name);
    }
    selectNode() { this.face.dom.classList.add("ProseMirror-selectednode"); }
    deselectNode() { this.face.dom.classList.remove("ProseMirror-selectednode"); }
    pause() { this.face.pause?.(); }
    closeCaption() { this.face.closeCaption?.(); }
    stopEvent(event) { return this.face.stopEvent?.(event) || false; }
    ignoreMutation() { return true; }
    destroy() { this.face.destroy(); this.portal.remove(); this.options.onDestroy(this); }
  }
  root.MentorJournalPositionedView = PositionedView;
})(window);
