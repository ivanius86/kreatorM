(function (root) {
  "use strict";
  class RecoveryView {
    static markup() {
      return `<section class="journal-recovery" data-panel="journal-recovery" hidden>
        <p role="status" data-panel="journal-checkpoint-status" hidden></p>
        <button type="button" data-journal-recovery-action="show" hidden></button>
        <div data-panel="journal-recovery-choice" hidden>
          <label for="journalRecoveryChoice"></label><select id="journalRecoveryChoice"></select>
          <small data-panel="journal-recovery-reason"></small>
          <div class="journal-recovery-actions">
            <button type="button" data-journal-recovery-action="restore"></button>
            <button type="button" data-journal-recovery-action="text"></button>
            <button type="button" data-journal-recovery-action="discard"></button>
            <button type="button" data-journal-recovery-action="keep"></button>
          </div>
        </div>
        <button type="button" data-journal-recovery-action="backup" hidden></button>
        <p role="status" data-panel="journal-recovery-result" hidden></p>
      </section>`;
    }
    constructor(options) {
      Object.assign(this, options); this.panel = this.host.querySelector('[data-panel="journal-recovery"]');
      this.select = this.panel.querySelector("select"); this.state = {}; this.dismissed = false;
      this.click = (event) => {
        const button = event.target.closest?.("button[data-journal-recovery-action]");
        if (!button || !this.panel.contains(button) || button.disabled || root.MentorUIEvents.isTextEditingEvent(event)) return;
        this.act(button.dataset.journalRecoveryAction);
      };
      this.panel.addEventListener("click", this.click);
      this.select.addEventListener("change", () => this.render());
    }
    update(state) {
      if (this.state.journalId !== state.journalId) { this.dismissed = false; this.message = null; }
      this.state = state; this.render();
    }
    button(action) { return this.panel.querySelector(`[data-journal-recovery-action="${action}"]`); }
    selected() { return (this.state.recoveryCandidates || []).find((item) => item.key === this.select.value); }
    render() {
      const t = this.translate, candidates = this.state.recoveryCandidates || [], previous = this.select.value;
      const existing = new Map([...this.select.children].map((option) => [option.value, option]));
      candidates.forEach((item, index) => {
        let option = existing.get(item.key);
        if (!option) { option = root.document.createElement("option"); option.value = item.key; this.select.append(option); }
        existing.delete(item.key);
        const date = item.updatedAt && Number.isFinite(Date.parse(item.updatedAt)) ? new Date(item.updatedAt).toLocaleString() : t("recoveryUnknownDate");
        option.textContent = t("recoveryItem", { index: index + 1, date });
      });
      existing.forEach((option) => option.remove());
      this.select.value = candidates.some((item) => item.key === previous) ? previous : candidates[0]?.key || "";
      const selected = this.selected(), busy = this.busy || this.state.recovering;
      this.select.disabled = Boolean(busy);
      this.panel.querySelector("label").textContent = t("recoveryChoose");
      this.select.setAttribute("aria-label", t("recoveryChoose")); this.panel.setAttribute("aria-label", t("recoveryTitle"));
      const choice = this.panel.querySelector('[data-panel="journal-recovery-choice"]');
      choice.hidden = !candidates.length || this.dismissed;
      this.button("show").hidden = !candidates.length || !this.dismissed;
      this.button("show").textContent = t("recoveryShow", { count: candidates.length });
      this.panel.querySelector('[data-panel="journal-recovery-reason"]').textContent = t(selected?.compatible ? "recoveryAvailable" : "recoveryStale");
      ["restore", "text", "discard", "keep", "backup"].forEach((action) => { this.button(action).textContent = t(`recoveryAction${action}`); this.button(action).disabled = Boolean(busy); });
      this.button("restore").disabled = Boolean(busy || !selected?.compatible || !this.state.ready || this.state.dirty);
      this.button("text").disabled = Boolean(busy || !selected || selected.reason === "invalid");
      this.button("discard").disabled = Boolean(busy || !selected);
      this.button("backup").hidden = !this.state.dirty || this.state.status !== "error" || !["error", "saved"].includes(this.state.draftState);
      const checkpoint = this.panel.querySelector('[data-panel="journal-checkpoint-status"]');
      checkpoint.hidden = !this.state.dirty || this.state.draftState !== "error";
      checkpoint.textContent = t(this.state.draftState === "error" ? "checkpointError" : this.state.draftState === "saving" ? "checkpointSaving" : "checkpointSaved");
      const result = this.panel.querySelector('[data-panel="journal-recovery-result"]');
      result.hidden = !this.message && !this.state.recoveryError;
      result.textContent = t(this.message || "recoveryError");
      this.panel.hidden = checkpoint.hidden && !candidates.length && result.hidden && this.button("backup").hidden;
    }
    async act(action) {
      if (action === "show" || action === "keep") { this.dismissed = action === "keep"; this.render(); return; }
      if (this.busy) return;
      const item = this.selected(), session = this.getSession(); if (!session) return;
      this.busy = true; this.message = null; this.render();
      try {
        if (action === "restore" && item) this.message = await session.recoverDraft(item.key, item.sequence) ? "recoveryRestored" : "recoveryError";
        if (action === "discard" && item) { await session.discardDraft(item.key, item.sequence); this.message = "recoveryDiscarded"; }
        if (action === "text" && item) {
          const text = await session.recoveryText(item.key, item.sequence);
          const url = root.URL.createObjectURL(new root.Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" })), link = root.document.createElement("a");
          link.href = url; link.download = "kreatorm-journal-draft.txt"; root.document.body.append(link); link.click(); link.remove();
          root.setTimeout(() => root.URL.revokeObjectURL(url), 10000); this.message = "recoveryTextSaved";
        }
        if (action === "backup") { await this.backup(); this.message = "recoveryBackupSaved"; }
      } catch (_) { this.message = "recoveryError"; }
      finally { this.busy = false; this.render(); }
    }
  }
  root.MentorJournalRecoveryView = RecoveryView;
})(window);
