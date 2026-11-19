(function (root, factory) {
  "use strict";
  const ViewState = factory();
  if (typeof module === "object" && module.exports) module.exports = ViewState;
  else root.MentorJournalViewState = ViewState;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  return class JournalViewState {
    constructor(options = {}) {
      this.flush = options.flush || (() => Promise.resolve());
      this.isReady = options.isReady || (() => true);
      this.onChange = options.onChange || (() => {});
      this.mode = "closed";
      this.animationState = "closed";
      this.pendingExit = false;
      this.errorCode = null;
      this.intent = 0;
      this.exitOperation = null;
      this.destroyed = false;
    }
    getSnapshot() {
      return {
        mode: this.mode,
        opening: this.animationState === "opening",
        pendingExit: this.pendingExit,
        errorCode: this.errorCode,
        canWrite: !this.destroyed && this.mode === "editor" && !this.pendingExit && this.isReady()
      };
    }
    emit(reason) { if (!this.destroyed) this.onChange(this.getSnapshot(), reason); }
    invalidate() {
      this.intent++;
      this.pendingExit = false;
      this.exitOperation = null;
      this.errorCode = null;
    }
    syncAnimation(snapshot) {
      if (this.destroyed || snapshot.state === this.animationState) return;
      this.animationState = snapshot.state;
      this.invalidate();
      this.mode = snapshot.state === "open" ? "reading" : "closed";
      this.emit("animation");
    }
    edit() {
      if (this.destroyed || this.animationState !== "open" || !this.isReady()) return false;
      if (this.mode === "editor" && !this.pendingExit) return true;
      this.invalidate();
      this.mode = "editor";
      this.emit("edit");
      return true;
    }
    exitEditor() {
      if (this.destroyed || this.mode !== "editor") return Promise.resolve(false);
      if (this.exitOperation) return this.exitOperation;
      const intent = ++this.intent;
      this.pendingExit = true;
      this.errorCode = null;
      this.emit("exit-pending");
      const operation = Promise.resolve().then(() => this.flush()).then(() => {
        if (this.destroyed || intent !== this.intent || this.mode !== "editor") return false;
        this.pendingExit = false;
        this.mode = "reading";
        this.emit("exit-complete");
        return true;
      }, (error) => {
        if (this.destroyed || intent !== this.intent || this.mode !== "editor") return false;
        this.pendingExit = false;
        this.errorCode = error?.code || error?.name || "JOURNAL_SAVE_FAILED";
        this.emit("exit-error");
        return false;
      }).finally(() => { if (this.exitOperation === operation) this.exitOperation = null; });
      this.exitOperation = operation;
      return operation;
    }
    cancelPendingExit() {
      if (this.destroyed || !this.pendingExit) return;
      this.invalidate();
      this.emit("exit-cancelled");
    }
    close() {
      if (this.destroyed) return;
      this.invalidate();
      this.animationState = this.mode = "closed";
      this.emit("close");
    }
    destroy() {
      this.invalidate();
      this.destroyed = true;
      this.onChange = () => {};
    }
  };
});
