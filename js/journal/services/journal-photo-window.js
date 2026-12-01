(function (root, factory) {
  "use strict";
  const PhotoWindow = factory(root);
  if (typeof module === "object" && module.exports) module.exports = PhotoWindow;
  else root.MentorJournalPhotoWindow = PhotoWindow;
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";
  const ASPECT = 1447 / 1087, INSET = 10;
  class PhotoWindow {
    static fit(viewportWidth, viewportHeight, previous = null) {
      const availableWidth = Math.max(1, viewportWidth - INSET * 2);
      const availableHeight = Math.max(1, viewportHeight - INSET * 2);
      const width = Math.min(740, availableWidth, availableHeight * ASPECT), height = width / ASPECT;
      const clamp = (value, limit) => Math.max(INSET, Math.min(value, Math.max(INSET, limit)));
      return { width, height,
        left: clamp(previous?.left ?? (viewportWidth - width) / 2, viewportWidth - width - INSET),
        top: clamp(previous?.top ?? (viewportHeight - height) / 2, viewportHeight - height - INSET) };
    }
    constructor(options) {
      Object.assign(this, options);
      this.document = options.document || root.document;
      this.element = this.document.createElement("section");
      this.element.id = "journalPhotoWindow"; this.element.className = "journal-photo-window";
      this.element.dataset.panel = "journal-photo-composer";
      this.element.setAttribute("role", "dialog"); this.element.setAttribute("aria-labelledby", "journalPhotoWindowTitle");
      this.element.setAttribute("aria-describedby", "journalPhotoWindowStatus"); this.element.hidden = true;
      this.element.innerHTML = `<header class="journal-photo-window-heading" data-photo-window-drag tabindex="0" data-photo-copy="shellImage" id="journalPhotoWindowTitle"></header>
        <button type="button" class="journal-photo-window-close" data-journal-shell-action="close-context" data-photo-label="shellClose"></button>
        <button type="button" class="journal-photo-window-choose" data-journal-shell-action="photo-choose" data-photo-copy="imageChoose"></button>
        <div class="journal-photo-preview" data-panel="journal-photo-preview"><div class="journal-photo"><img class="journal-photo-preview-image" alt="" hidden /><img class="journal-photo-preview-frame" alt="" aria-hidden="true" /></div></div>
        <button type="button" class="journal-photo-window-previous" data-journal-shell-action="photo-previous" data-photo-label="photoPreviousFrame">&#8249;</button>
        <button type="button" class="journal-photo-window-next" data-journal-shell-action="photo-next" data-photo-label="photoNextFrame">&#8250;</button>
        <span class="journal-photo-window-frame-label" data-panel="journal-photo-frame-label" aria-live="polite"></span>
        <p id="journalPhotoWindowStatus" data-panel="journal-photo-composer-status" role="status"></p>
        <button type="button" class="journal-photo-window-insert" data-journal-shell-action="photo-insert" data-photo-copy="photoInsert"></button>`;
      this.document.body.append(this.element);
      this.click = (event) => { event.stopPropagation(); this.onAction(event); };
      this.down = (event) => this.startDrag(event);
      this.move = (event) => this.moveDrag(event);
      this.up = (event) => this.endDrag(event);
      this.cancel = (event) => { if (this.drag?.pointerId === event.pointerId) this.stopDrag(true); };
      this.keys = (event) => this.keydown(event);
      this.resize = () => { if (!this.element.hidden) { this.stopDrag(); this.layout(); } };
      this.element.addEventListener("click", this.click);
      this.element.addEventListener("pointerdown", this.down);
      this.element.addEventListener("keydown", this.keys);
      this.element.addEventListener("lostpointercapture", this.cancel);
      this.document.addEventListener("pointermove", this.move);
      this.document.addEventListener("pointerup", this.up);
      this.document.addEventListener("pointercancel", this.cancel);
      root.addEventListener("resize", this.resize);
      this.renderLanguage();
    }
    renderLanguage() {
      this.element.querySelectorAll("[data-photo-copy]").forEach((node) => { node.textContent = this.translate(node.dataset.photoCopy); });
      this.element.querySelectorAll("[data-photo-label]").forEach((node) => { node.setAttribute("aria-label", this.translate(node.dataset.photoLabel)); });
      this.element.querySelector("[data-photo-window-drag]").setAttribute("aria-description", this.translate("photoMoveWindow"));
    }
    layout(position = this.position) {
      this.position = PhotoWindow.fit(root.innerWidth, root.innerHeight, position);
      for (const [key, value] of Object.entries(this.position)) this.element.style[key] = `${value}px`;
      this.element.style.setProperty("--journal-photo-preview-height", `${this.position.height * .311}px`);
    }
    setVisible(visible) {
      const opening = visible && this.element.hidden;
      if (!visible) this.stopDrag();
      this.element.hidden = !visible;
      if (opening) this.layout();
    }
    startDrag(event) {
      if (this.element.hidden || this.isTextEditingEvent(event)) return;
      const button = event.target.closest?.("button");
      if (button && this.element.contains(button)) { event.stopPropagation(); return; }
      const handle = event.target.closest?.("[data-photo-window-drag]");
      if (!handle || !this.element.contains(handle) || this.drag || event.isPrimary === false || (event.button != null && event.button !== 0)) return;
      event.preventDefault(); event.stopPropagation();
      handle.focus({ preventScroll: true });
      this.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, position: { ...this.position }, handle };
      this.element.dataset.dragging = "true";
      try { handle.setPointerCapture(event.pointerId); } catch (_) { /* Document listeners also handle uncaptured pointers. */ }
    }
    moveDrag(event) {
      const drag = this.drag;
      if (!drag || drag.pointerId !== event.pointerId) return;
      event.preventDefault();
      this.layout({ left: drag.position.left + event.clientX - drag.x, top: drag.position.top + event.clientY - drag.y });
    }
    endDrag(event) { if (this.drag?.pointerId === event.pointerId) { this.moveDrag(event); this.stopDrag(); } }
    stopDrag(restore = false) {
      const drag = this.drag; this.drag = null; delete this.element.dataset.dragging;
      if (!drag) return;
      if (restore) this.layout(drag.position);
      try { if (drag.handle.hasPointerCapture?.(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId); } catch (_) {}
    }
    keydown(event) {
      if (this.isTextEditingEvent(event)) return;
      if (event.key === "Escape") {
        event.preventDefault(); event.stopImmediatePropagation();
        if (this.drag) this.stopDrag(true); else this.onClose();
        return;
      }
      if (!event.target.matches?.("[data-photo-window-drag]") || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault(); event.stopPropagation();
      const distance = event.shiftKey ? 30 : 10;
      this.layout({ left: this.position.left + (event.key === "ArrowLeft" ? -distance : event.key === "ArrowRight" ? distance : 0),
        top: this.position.top + (event.key === "ArrowUp" ? -distance : event.key === "ArrowDown" ? distance : 0) });
    }
    destroy() {
      this.stopDrag(); this.element.remove();
      this.element.removeEventListener("click", this.click); this.element.removeEventListener("pointerdown", this.down);
      this.element.removeEventListener("keydown", this.keys); this.element.removeEventListener("lostpointercapture", this.cancel);
      this.document.removeEventListener("pointermove", this.move); this.document.removeEventListener("pointerup", this.up);
      this.document.removeEventListener("pointercancel", this.cancel); root.removeEventListener("resize", this.resize);
    }
  }
  return PhotoWindow;
});
