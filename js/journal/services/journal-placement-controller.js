(function (root) {
  "use strict";
  const geometry = () => root.MentorJournalData.Placement;
  class PlacementController {
    constructor(options) {
      Object.assign(this, options);
      this.frame = root.document.createElement("div");
      this.frame.className = "journal-placement-frame";
      this.frame.dataset.panel = "journal-placement-controls";
      this.frame.hidden = true;
      ["move", "nw", "ne", "sw", "se"].forEach((handle) => {
        const button = root.document.createElement("button");
        button.type = "button"; button.dataset.journalPlacementHandle = handle;
        this.frame.append(button);
      });
      this.layer.append(this.frame);
      this.down = (e) => this.start(e);
      this.motion = (e) => this.move(e);
      this.up = (e) => this.finish(e);
      this.abort = (e) => { if (this.active?.pointerId === e.pointerId) this.cancel(); };
      this.keys = (e) => this.keydown(e);
      this.frame.addEventListener("pointerdown", this.down);
      root.document.addEventListener("pointermove", this.motion);
      root.document.addEventListener("pointerup", this.up);
      root.document.addEventListener("pointercancel", this.abort);
      this.layer.addEventListener("lostpointercapture", this.abort);
      this.frame.addEventListener("pointerenter", () => this.hoverPhoto?.(true));
      this.frame.addEventListener("pointerleave", (event) => this.hoverPhoto?.(false, event.relatedTarget));
      // Capture before the book's Escape handler can close the editor.
      root.document.addEventListener("keydown", this.keys, true);
    }
    render(box) {
      this.frame.hidden = !box?.visible;
      if (!box?.visible) return;
      ["left", "top", "width", "height"].forEach((key) => { this.frame.style[key] = `${box[key]}px`; });
      this.frame.style.transform = `rotate(${box.rotation || 0}deg)`;
      this.frame.dataset.mediaKind = box.kind || "";
      this.frame.querySelectorAll("button").forEach((button) => {
        const handle = button.dataset.journalPlacementHandle;
        button.hidden = handle === "move" && box.kind === "journal_image";
        button.textContent = handle === "move" ? "✥" : box.kind === "journal_image" ? ({ nw: "↖", ne: "↗", sw: "↙", se: "↘" })[handle] : "";
        const label = this.translate(handle === "move" ? "placementMove" : `placementResize${handle.toUpperCase()}`);
        button.setAttribute("aria-label", label); button.title = label;
      });
    }
    isCurrent(context) {
      const current = this.getContext();
      return Boolean(current && current.owner === context.owner && current.document === context.document &&
        current.node === context.node && current.generation === context.generation && current.reference.nodeId === context.reference.nodeId);
    }
    start(event) {
      const button = event.target.closest?.("button[data-journal-placement-handle]");
      if (!button || button.hidden || !this.frame.contains(button)) return;
      this.begin(event, button, button.dataset.journalPlacementHandle, false);
    }
    begin(event, button, handle = "move", direct = true) {
      if (this.active || (event.button != null && event.button !== 0) || event.isPrimary === false) return;
      const context = this.getContext();
      if (!context) return;
      // This controller already selects/focuses the photo. Native mouse
      // selection or dragging must not interrupt its first pointer gesture.
      event.preventDefault();
      event.stopPropagation();
      button.focus({ preventScroll: true });
      this.active = { ...context, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
        handle, direct, moved: false, button, captureTarget: direct ? this.layer : button, rect: context.placement.rect };
      if (!direct) this.capture();
    }
    capture() {
      if (!this.active || this.active.captureRequested) return;
      this.active.captureRequested = true;
      try { this.active.captureTarget.setPointerCapture(this.active.pointerId); } catch (_) { /* Document listeners also support uncaptured pointers. */ }
    }
    rectangle(context, dx, dy) {
      const rect = context.placement.rect;
      const rotation = context.placement.rotation || 0;
      const allowOverflow = context.placement.allowOverflow === true;
      const next = context.handle === "move" ? geometry().move(rect, dx, dy, { allowOverflow }) : geometry().resizeRotated(rect, context.handle, dx, dy, {
        pageWidth: context.pageWidth, pageHeight: context.pageHeight, aspectRatioLocked: context.placement.aspectRatioLocked,
        rotation, allowOverflow,
        minWidth: Math.min(context.minWidth, rect.width), minHeight: Math.min(context.minHeight, rect.height)
      });
      if (context.node.type.name === "journal_image") return geometry().fitPhoto(next, rotation, context.pageWidth, context.pageHeight, root.MentorJournalData.PhotoFrames.get(context.node.attrs.frameKey));
      return rotation && !allowOverflow ? geometry().fitRotated(next, rotation, context.pageWidth, context.pageHeight) : next;
    }
    calculate(event) {
      const a = this.active;
      const scale = a.scale || 1;
      return this.rectangle(a, (event.clientX - a.startX) / (a.pageWidth * scale), (event.clientY - a.startY) / (a.pageHeight * scale));
    }
    move(event) {
      if (!this.active || event.pointerId !== this.active.pointerId) return;
      if (!this.isCurrent(this.active)) { this.cancel(); return; }
      event.preventDefault();
      if (this.active.direct && !this.active.moved && Math.hypot(event.clientX - this.active.startX, event.clientY - this.active.startY) < 4) return;
      this.active.moved = true;
      this.capture();
      try { this.active.rect = this.calculate(event); } catch (_) { this.cancel(); return; }
      if (this.raf != null) return;
      this.raf = root.requestAnimationFrame(() => {
        this.raf = null;
        if (this.active && this.isCurrent(this.active)) this.preview(this.active.rect);
        else this.cancel();
      });
    }
    release() {
      const active = this.active; this.active = null;
      if (this.raf != null) root.cancelAnimationFrame(this.raf);
      this.raf = null;
      try { if (active?.captureTarget.hasPointerCapture?.(active.pointerId)) active.captureTarget.releasePointerCapture(active.pointerId); } catch (_) {}
      return active;
    }
    finish(event) {
      if (!this.active || event.pointerId !== this.active.pointerId) return;
      if (!this.isCurrent(this.active)) { this.cancel(); return; }
      if (this.active.direct && !this.active.moved && Math.hypot(event.clientX - this.active.startX, event.clientY - this.active.startY) < 4) {
        this.release(); this.preview(null); return;
      }
      let rect;
      try { rect = this.calculate(event); } catch (_) { this.cancel(); return; }
      const context = this.release();
      if (context.direct) context.button.dataset.journalDragMoved = "true";
      if (this.isCurrent(context) && JSON.stringify(rect) !== JSON.stringify(context.placement.rect)) this.commit(context.reference, { ...context.placement, rect });
      this.preview(null);
    }
    cancel() { if (this.active) { this.release(); this.preview(null); } }
    keydown(event) {
      if (this.active && event.key === "Escape") {
        event.preventDefault(); event.stopImmediatePropagation(); this.cancel(); return;
      }
      const handle = event.target.closest?.("button[data-journal-placement-handle]");
      if (!handle || !this.frame.contains(handle) || this.active || event.ctrlKey || event.metaKey || event.altKey || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      const context = this.getContext(); if (!context) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const step = event.shiftKey ? .05 : .01;
      try {
        const rect = this.rectangle({ ...context, handle: handle.dataset.journalPlacementHandle }, event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0, event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0);
        this.commit(context.reference, { ...context.placement, rect });
      } catch (_) { /* Bounds/minimum prevent this keyboard resize. */ }
    }
    destroy() {
      this.cancel(); this.frame.remove();
      this.frame.removeEventListener("pointerdown", this.down);
      root.document.removeEventListener("pointermove", this.motion);
      root.document.removeEventListener("pointerup", this.up);
      root.document.removeEventListener("pointercancel", this.abort);
      this.layer.removeEventListener("lostpointercapture", this.abort);
      root.document.removeEventListener("keydown", this.keys, true);
    }
  }
  root.MentorJournalPlacementController = PlacementController;
})(window);
