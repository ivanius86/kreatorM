(function (root) {
  "use strict";
  const failure = (code) => Object.assign(new Error(code), { code });
  async function probe(blob, kind, options = {}) {
    // Video metadata also distinguishes an audio-only MP4/WebM from a video file.
    const player = root.document.createElement("video");
    player.dataset.journalProbeKind = kind; player.preload = "metadata"; player.muted = true; player.playsInline = true;
    if (!player.canPlayType(blob.type)) throw failure("JOURNAL_AV_UNSUPPORTED");
    const url = root.URL.createObjectURL(blob);
    let timer, checkTimer;
    try {
      return await new Promise((resolve, reject) => {
        let settled = false, loaded = false, seeking = false;
        const finish = (error, value) => { if (settled) return; settled = true; root.clearTimeout(timer); root.clearTimeout(checkTimer); error ? reject(error) : resolve(value); };
        const check = () => {
          if (!options.isCurrent()) { finish(failure("JOURNAL_MEDIA_CONTEXT_EXPIRED")); return; }
          checkTimer = root.setTimeout(check, 100);
        };
        const metadata = () => {
          if (settled || !loaded) return;
          if (player.error) { finish(failure("JOURNAL_AV_DECODE_FAILED")); return; }
          if (Number.isFinite(player.duration) && player.duration > 0) {
            const result = { duration: player.duration, durationEstimated: false, width: player.videoWidth, height: player.videoHeight };
            finish(null, result); return;
          }
          if (!seeking) { seeking = true; try { player.currentTime = 10000000; } catch (_) {} }
        };
        player.onloadedmetadata = () => { loaded = true; metadata(); };
        player.ondurationchange = player.ontimeupdate = metadata;
        player.onerror = () => finish(failure("JOURNAL_AV_DECODE_FAILED"));
        timer = root.setTimeout(() => {
          if (loaded && !player.error && kind === "audio" && Number.isFinite(options.recordedDuration) && options.recordedDuration > 0) {
            finish(null, { duration: options.recordedDuration, durationEstimated: true, width: player.videoWidth, height: player.videoHeight });
          } else finish(failure("JOURNAL_AV_DECODE_FAILED"));
        }, options.timeoutMs ?? 8000);
        check(); player.src = url; player.load();
      });
    } finally {
      root.clearTimeout(timer); root.clearTimeout(checkTimer);
      player.onloadedmetadata = player.ondurationchange = player.ontimeupdate = player.onerror = null;
      try { player.pause(); player.currentTime = 0; } catch (_) {}
      player.removeAttribute("src"); try { player.load(); } catch (_) {} root.URL.revokeObjectURL(url);
    }
  }
  async function prepare(blob, kind, options) {
    const policy = root.MentorJournalData.AVPolicy;
    const current = () => { if (!options.isCurrent()) throw failure("JOURNAL_MEDIA_CONTEXT_EXPIRED"); };
    current(); const info = await policy.inspect(blob, kind); current();
    const metadata = await (options.probe || probe)(blob, kind, options); current();
    policy.validateDuration(kind, metadata.duration);
    // One second accommodates timer/encoder scheduling, not the longer import limit.
    if (options.recordedDuration !== undefined && (kind !== "audio" || !Number.isFinite(options.recordedDuration) || options.recordedDuration <= 0 || options.recordedDuration > policy.LIMITS.maxRecordingDuration + 1 || metadata.duration > policy.LIMITS.maxRecordingDuration + 1)) throw failure("JOURNAL_RECORDING_LIMIT");
    if (kind === "audio" && (metadata.width > 0 || metadata.height > 0)) throw failure("JOURNAL_AV_UNSUPPORTED");
    if (kind === "video") root.MentorJournalData.MediaPolicy.validateDimensions(metadata.width, metadata.height);
    const estimated = Boolean(metadata.durationEstimated);
    if (estimated && !(kind === "audio" && Number.isFinite(options.recordedDuration))) throw failure("JOURNAL_AV_DECODE_FAILED");
    const record = Object.freeze({ id: `journal-media-${root.crypto.randomUUID()}`, entityType: "journal", entityId: options.journalId,
      journalId: options.journalId, kind, ...info, duration: metadata.duration, durationEstimated: estimated,
      ...(kind === "video" ? { width: metadata.width, height: metadata.height } : {}), blob, createdAt: new Date().toISOString() });
    policy.validateRecord(record); return record;
  }
  root.MentorJournalAVPreparer = Object.freeze({ prepare, probe });
})(window);
