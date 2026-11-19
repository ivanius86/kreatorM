(function (root) {
  "use strict";
  const MAX_STROKES = 200, MAX_POINTS = 20000;
  class DrawingComposer {
    constructor(options) {
      Object.assign(this, options); this.strokes = []; this.points = 0; this.generation = 0;
      this.context = this.canvas.getContext("2d");
      this.down = (e) => this.start(e); this.motion = (e) => this.move(e); this.up = (e) => this.finish(e);
      this.abort = (e) => { if (this.active?.id === e.pointerId) this.cancelStroke(); };
      this.canvas.addEventListener("pointerdown", this.down);
      root.document.addEventListener("pointermove", this.motion);
      root.document.addEventListener("pointerup", this.up);
      this.canvas.addEventListener("lostpointercapture", this.abort);
      root.document.addEventListener("pointercancel", this.abort);
    }
    point(event) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return { x: Math.max(0, Math.min(1000, (event.clientX - rect.left) * 1000 / rect.width)),
        y: Math.max(0, Math.min(700, (event.clientY - rect.top) * 700 / rect.height)) };
    }
    emit() { this.onState({ empty: !this.strokes.length, active: Boolean(this.active), limited: this.limited }); }
    start(event) {
      if (!this.isEnabled() || !this.context || this.active || (event.button != null && event.button !== 0)) return;
      const point = this.point(event); if (!point) return;
      if (this.strokes.length >= MAX_STROKES || this.points >= MAX_POINTS) { this.limited = true; this.emit(); return; }
      event.preventDefault(); event.stopPropagation(); this.canvas.focus({ preventScroll: true });
      const style = this.getStyle();
      this.active = { id: event.pointerId, color: /^#[a-f0-9]{6}$/i.test(style.color) ? style.color : "#4a2c16",
        width: Math.max(1, Math.min(12, Number(style.width) || 3)), points: [point] };
      try { this.canvas.setPointerCapture(event.pointerId); } catch (_) {}
      this.paint(); this.emit();
    }
    move(event) {
      if (!this.active || this.active.id !== event.pointerId) return;
      if (!this.isEnabled()) { this.cancelStroke(); return; }
      event.preventDefault();
      const point = this.point(event), last = this.active.points.at(-1); if (!point) return;
      if (Math.hypot(point.x - last.x, point.y - last.y) < 1) return;
      if (this.points + this.active.points.length >= MAX_POINTS) { this.limited = true; this.emit(); return; }
      this.active.points.push(point);
      if (this.raf == null) this.raf = root.requestAnimationFrame(() => { this.raf = null; this.paint(); });
    }
    release() {
      const active = this.active; this.active = null;
      try { if (active && this.canvas.hasPointerCapture?.(active.id)) this.canvas.releasePointerCapture(active.id); } catch (_) {}
      if (this.raf != null) root.cancelAnimationFrame(this.raf); this.raf = null;
      return active;
    }
    finish(event) {
      if (!this.active || this.active.id !== event.pointerId) return;
      if (!this.isEnabled()) { this.cancelStroke(); return; }
      this.move(event); const stroke = this.release();
      this.strokes.push(stroke); this.points += stroke.points.length; this.paint(); this.emit();
    }
    cancelStroke() { this.release(); this.paint(); this.emit(); }
    undo() { if (this.active) this.release(); const stroke = this.strokes.pop(); if (stroke) this.points -= stroke.points.length; this.limited = false; this.paint(); this.emit(); }
    reset() { this.generation++; this.release(); this.strokes = []; this.points = 0; this.limited = false; this.paint(); this.emit(); }
    paint() {
      const ctx = this.context; if (!ctx) return;
      ctx.clearRect(0, 0, 1000, 700);
      for (const stroke of [...this.strokes, ...(this.active ? [this.active] : [])]) {
        ctx.strokeStyle = ctx.fillStyle = stroke.color; ctx.lineWidth = stroke.width; ctx.lineCap = ctx.lineJoin = "round";
        ctx.beginPath(); const first = stroke.points[0]; ctx.moveTo(first.x, first.y);
        if (stroke.points.length === 1) { ctx.arc(first.x, first.y, stroke.width / 2, 0, Math.PI * 2); ctx.fill(); }
        else { stroke.points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y)); ctx.stroke(); }
      }
    }
    async exportPNG(isCurrent) {
      if (!this.context || !this.strokes.length || this.active) throw new Error("JOURNAL_DRAWING_EMPTY");
      const generation = this.generation;
      const blob = await new Promise((resolve, reject) => {
        const timer = root.setTimeout(() => reject(new Error("JOURNAL_DRAWING_EXPORT_FAILED")), 10000);
        try { this.canvas.toBlob((value) => { root.clearTimeout(timer); value ? resolve(value) : reject(new Error("JOURNAL_DRAWING_EXPORT_FAILED")); }, "image/png"); }
        catch (error) { root.clearTimeout(timer); reject(error); }
      });
      if (generation !== this.generation || !isCurrent()) throw new Error("JOURNAL_DRAWING_CANCELLED");
      if (blob.type !== "image/png") throw new Error("JOURNAL_DRAWING_EXPORT_FAILED");
      root.MentorJournalData.MediaPolicy.validateBatch([blob]); return blob;
    }
    destroy() {
      this.reset(); this.canvas.removeEventListener("pointerdown", this.down);
      root.document.removeEventListener("pointermove", this.motion); root.document.removeEventListener("pointerup", this.up);
      this.canvas.removeEventListener("lostpointercapture", this.abort); root.document.removeEventListener("pointercancel", this.abort);
    }
  }
  root.MentorJournalDrawingComposer = DrawingComposer;
})(window);
