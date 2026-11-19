(function (root) {
  "use strict";
  const failure = (code) => Object.assign(new Error(code), { code });
  class AudioRecorder {
    constructor(options = {}) {
      this.onState = options.onState || (() => {}); this.now = options.now || (() => root.performance.now());
      this.generation = 0; this.status = "idle"; this.error = null; this.elapsed = 0; this.bytes = 0; this.chunks = [];
    }
    snapshot() { return { status: this.status, error: this.error, elapsed: this.elapsed, bytes: this.bytes, url: this.url || null, limit: Boolean(this.limit) }; }
    emit() { this.onState(this.snapshot()); }
    releaseStream(stream = this.stream) { if (stream === this.stream) this.stream = null; stream?.getTracks().forEach((track) => track.stop()); }
    supported() { return Boolean(root.navigator.mediaDevices?.getUserMedia && root.MediaRecorder); }
    async start(isCurrent) {
      this.cancel(); const generation = this.generation; this.current = isCurrent;
      if (!this.supported()) { this.status = "error"; this.error = "JOURNAL_RECORDING_UNSUPPORTED"; this.emit(); return false; }
      this.status = "requesting"; this.emit();
      let stream;
      try {
        stream = await root.navigator.mediaDevices.getUserMedia({ audio: true });
        if (generation !== this.generation || !isCurrent()) { this.releaseStream(stream); return false; }
        this.stream = stream;
        const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) => root.MediaRecorder.isTypeSupported?.(type));
        if (!mimeType) throw failure("JOURNAL_RECORDING_UNSUPPORTED");
        this.recorder = new root.MediaRecorder(stream, { mimeType });
        const valid = () => generation === this.generation && isCurrent();
        this.recorder.ondataavailable = (event) => {
          if (!valid() || !event.data?.size) return;
          this.bytes += event.data.size;
          if (this.bytes > root.MentorJournalData.AVPolicy.LIMITS.maxRecordingBytes) { this.fail("JOURNAL_RECORDING_LIMIT"); return; }
          this.chunks.push(event.data);
        };
        this.recorder.onerror = () => { if (valid()) this.fail("JOURNAL_RECORDING_FAILED"); };
        this.recorder.onstop = () => {
          this.releaseStream(stream); if (generation === this.generation) { root.clearInterval(this.timer); this.timer = null; }
          if (!valid()) return;
          try {
            if (this.elapsed > root.MentorJournalData.AVPolicy.LIMITS.maxRecordingDuration + 1) throw failure("JOURNAL_RECORDING_LIMIT");
            const blob = new root.Blob(this.chunks, { type: this.recorder.mimeType || mimeType });
            root.MentorJournalData.AVPolicy.validateBlob(blob, "audio");
            if (blob.size > root.MentorJournalData.AVPolicy.LIMITS.maxRecordingBytes) throw failure("JOURNAL_RECORDING_LIMIT");
            this.blob = blob; this.url = root.URL.createObjectURL(blob); this.status = "preview"; this.emit();
          } catch (error) { this.fail(error.code || "JOURNAL_RECORDING_FAILED"); }
        };
        this.startTime = this.now(); this.status = "recording"; this.recorder.start(1000);
        this.timer = root.setInterval(() => {
          if (!valid()) { this.cancel(); return; }
          this.elapsed = Math.max(0, (this.now() - this.startTime) / 1000);
          if (this.elapsed >= root.MentorJournalData.AVPolicy.LIMITS.maxRecordingDuration) { this.limit = true; this.stop(); }
          else this.emit();
        }, 250);
        this.emit(); return true;
      } catch (error) {
        if (stream) this.releaseStream(stream);
        if (generation !== this.generation) return false;
        this.fail(error?.name === "NotAllowedError" || error?.name === "SecurityError" ? "JOURNAL_RECORDING_DENIED" : error.code || "JOURNAL_RECORDING_FAILED"); return false;
      }
    }
    stop() {
      if (this.status !== "recording") return false;
      this.elapsed = Math.max(.001, (this.now() - this.startTime) / 1000); this.status = "stopping";
      if (this.elapsed > root.MentorJournalData.AVPolicy.LIMITS.maxRecordingDuration + 1) { this.fail("JOURNAL_RECORDING_LIMIT"); return false; }
      root.clearInterval(this.timer); this.timer = null; this.emit();
      try { this.recorder.stop(); } catch (_) { this.fail("JOURNAL_RECORDING_FAILED"); }
      this.releaseStream(); return true;
    }
    preview() { return this.status === "preview" && this.current?.() ? { blob: this.blob, recordedDuration: this.elapsed, generation: this.generation } : null; }
    isPreviewCurrent(preview) { return preview && this.generation === preview.generation && this.current?.() && ["preview", "preparing"].includes(this.status); }
    preparing() { if (this.status === "preview") { this.status = "preparing"; this.emit(); } }
    restorePreview() { if (this.status === "preparing") { this.status = "preview"; this.emit(); } }
    fail(code) { this.cancel(false); this.status = "error"; this.error = code; this.emit(); }
    cancel(emit = true) {
      // Invalidate before stop(), which may synchronously dispatch onstop in adapters.
      this.generation++; root.clearInterval(this.timer); this.timer = null;
      const recorder = this.recorder; this.recorder = null;
      if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch (_) {} }
      this.releaseStream(); if (this.url) root.URL.revokeObjectURL(this.url);
      this.url = this.blob = null; this.chunks = []; this.bytes = this.elapsed = 0; this.limit = false; this.status = "idle"; this.error = null;
      if (emit) this.emit();
    }
    destroy() { this.cancel(); }
  }
  root.MentorJournalAudioRecorder = AudioRecorder;
})(window);
