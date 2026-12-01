(function (root, factory) {
  "use strict";
  const placement = factory();
  if (typeof module === "object" && module.exports) module.exports = placement;
  (root.MentorJournalData = root.MentorJournalData || {}).Placement = placement;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  function requireValue(condition, message) {
    if (!condition) throw Object.assign(new Error(message), { code: "JOURNAL_PLACEMENT_INVALID" });
  }
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const PHOTO_WINDOW = Object.freeze({ x: .145, y: .135, width: .7, height: .685 });
  // The PNG canvas includes transparent padding: its full size may exceed a page
  // while the actual photo still fits. fitPhoto applies the visible page limits.
  const PHOTO_MAX_SIZE = Object.freeze({ width: 1 / PHOTO_WINDOW.width, height: 1 / PHOTO_WINDOW.height });
  // Solid paper/tape bounds in the supplied 1536x1024 PNG, padded by 2 px.
  // Transparent padding around the asset is not part of the decorative frame.
  const PHOTO_FRAME = Object.freeze({ x: 113 / 1536, y: 17 / 1024, width: 1345 / 1536, height: 985 / 1024 });
  function keys(value, allowed) {
    return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => allowed.includes(key));
  }
  function validateRect(rect, { allowOverflow = false } = {}) {
    requireValue(keys(rect, ["x", "y", "width", "height"]) && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.width <= (allowOverflow ? PHOTO_MAX_SIZE.width : 1) && rect.height > 0 && rect.height <= (allowOverflow ? PHOTO_MAX_SIZE.height : 1), "Placement rectangle is invalid.");
    const retainedX = allowOverflow ? Math.min(.1, rect.width / 2) : rect.width;
    const retainedY = allowOverflow ? Math.min(.1, rect.height / 2) : rect.height;
    requireValue(allowOverflow
      ? rect.x >= retainedX - rect.width && rect.y >= retainedY - rect.height && rect.x <= 1 - retainedX && rect.y <= 1 - retainedY
      : rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 1 && rect.y + rect.height <= 1, "Placement must remain reachable from its page.");
    return rect;
  }
  function validate(placement) {
    if (placement == null) return placement;
    requireValue(keys(placement, ["mode", "rect", "aspectRatioLocked", "zIndex", "locked", "rotation", "allowOverflow", "reserveFlow"]) && placement.mode === "free" && typeof placement.aspectRatioLocked === "boolean", "Placement attributes are invalid.");
    requireValue(placement.zIndex === undefined || Number.isInteger(placement.zIndex) && placement.zIndex >= 0 && placement.zIndex <= 1000, "Placement layer is invalid.");
    requireValue(placement.locked === undefined || typeof placement.locked === "boolean", "Placement lock is invalid.");
    requireValue(placement.rotation === undefined || Number.isFinite(placement.rotation) && placement.rotation >= -180 && placement.rotation <= 180, "Placement rotation is invalid.");
    requireValue(placement.allowOverflow === undefined || typeof placement.allowOverflow === "boolean", "Placement overflow is invalid.");
    requireValue(placement.reserveFlow === undefined || typeof placement.reserveFlow === "boolean", "Placement flow reservation is invalid.");
    validateRect(placement.rect, placement);
    return placement;
  }
  function move(rect, dx, dy, options = {}) {
    validateRect(rect, options);
    requireValue(Number.isFinite(dx) && Number.isFinite(dy), "Move deltas must be finite.");
    const retainedX = options.allowOverflow ? Math.min(.1, rect.width / 2) : rect.width;
    const retainedY = options.allowOverflow ? Math.min(.1, rect.height / 2) : rect.height;
    return { ...rect, x: clamp(rect.x + dx, retainedX - rect.width, 1 - retainedX), y: clamp(rect.y + dy, retainedY - rect.height, 1 - retainedY) };
  }
  function resize(rect, corner, dx, dy, options = {}) {
    validateRect(rect, options);
    const { pageWidth, pageHeight, aspectRatioLocked = false, minWidth = .01, minHeight = .01 } = options;
    requireValue(["nw", "ne", "sw", "se"].includes(corner) && [dx, dy, pageWidth, pageHeight, minWidth, minHeight].every(Number.isFinite) && pageWidth > 0 && pageHeight > 0 && minWidth > 0 && minWidth <= 1 && minHeight > 0 && minHeight <= 1 && typeof aspectRatioLocked === "boolean", "Resize options are invalid.");
    const west = corner.includes("w"), north = corner.includes("n"), sx = west ? -1 : 1, sy = north ? -1 : 1;
    const anchorX = west ? rect.x + rect.width : rect.x, anchorY = north ? rect.y + rect.height : rect.y;
    const maxWidth = options.allowOverflow ? PHOTO_MAX_SIZE.width : west ? anchorX : 1 - anchorX, maxHeight = options.allowOverflow ? PHOTO_MAX_SIZE.height : north ? anchorY : 1 - anchorY;
    requireValue(minWidth <= maxWidth && minHeight <= maxHeight, "Minimum size cannot fit the fixed opposite corner.");
    let width, height;
    if (aspectRatioLocked) {
      const pixelWidth = rect.width * pageWidth, pixelHeight = rect.height * pageHeight;
      const scale = ((pixelWidth + sx * dx * pageWidth) * pixelWidth + (pixelHeight + sy * dy * pageHeight) * pixelHeight) / (pixelWidth * pixelWidth + pixelHeight * pixelHeight);
      const minimum = Math.max(minWidth / rect.width, minHeight / rect.height), maximum = Math.min(maxWidth / rect.width, maxHeight / rect.height);
      requireValue(minimum <= maximum, "Aspect ratio and minimum dimensions cannot fit this page.");
      const fitted = clamp(scale, minimum, maximum);
      width = rect.width * fitted; height = rect.height * fitted;
    } else {
      width = clamp(rect.width + sx * dx, minWidth, maxWidth);
      height = clamp(rect.height + sy * dy, minHeight, maxHeight);
    }
    const x = west ? anchorX - width : anchorX, y = north ? anchorY - height : anchorY;
    if (options.allowOverflow) return move({ x: 0, y: 0, width: Math.min(PHOTO_MAX_SIZE.width, width), height: Math.min(PHOTO_MAX_SIZE.height, height) }, x, y, options);
    // Multiplication at the maximum scale can overshoot a page edge by one ULP.
    // Fit computed output; durable input validation remains strict.
    const result = { x: Math.max(0, x), y: Math.max(0, y), width: Math.min(width, 1 - Math.max(0, x)), height: Math.min(height, 1 - Math.max(0, y)) };
    validateRect(result);
    return result;
  }
  function project(options) {
    const { anchorColumn, pageWidth, pageHeight, stride, viewportShift = 0, rect, firstColumn = 0, visibleColumns = 2 } = options;
    validateRect(rect, options);
    requireValue(Number.isSafeInteger(anchorColumn) && anchorColumn >= 0 && Number.isSafeInteger(firstColumn) && firstColumn >= 0 && Number.isSafeInteger(visibleColumns) && visibleColumns > 0 && [pageWidth, pageHeight, stride, viewportShift].every(Number.isFinite) && pageWidth > 0 && pageHeight > 0 && stride >= pageWidth, "Page projection geometry is invalid.");
    return { left: anchorColumn * stride - viewportShift + rect.x * pageWidth, top: rect.y * pageHeight,
      width: rect.width * pageWidth, height: rect.height * pageHeight, visible: anchorColumn >= firstColumn && anchorColumn < firstColumn + visibleColumns };
  }
  function align(rect, action, options = {}) {
    validateRect(rect, options);
    requireValue(["left", "center", "right", "top", "middle", "bottom"].includes(action), "Placement alignment is invalid.");
    return { ...rect,
      ...(["left", "center", "right"].includes(action) ? { x: action === "left" ? 0 : action === "center" ? (1 - rect.width) / 2 : 1 - rect.width } : {}),
      ...(["top", "middle", "bottom"].includes(action) ? { y: action === "top" ? 0 : action === "middle" ? (1 - rect.height) / 2 : 1 - rect.height } : {}) };
  }
  // Fit the entire rotated group, including its decorative frame, into one page.
  // This also supplies a display-only fit when responsive page proportions change.
  function fitRotated(rect, rotation, pageWidth, pageHeight) {
    validateRect(rect);
    requireValue([rotation, pageWidth, pageHeight].every(Number.isFinite) && Math.abs(rotation) <= 180 && pageWidth > 0 && pageHeight > 0, "Rotated page geometry is invalid.");
    if (!rotation) return { ...rect };
    const angle = rotation * Math.PI / 180, cosine = Math.abs(Math.cos(angle)), sine = Math.abs(Math.sin(angle));
    const width = rect.width * pageWidth, height = rect.height * pageHeight;
    const envelopeWidth = cosine * width + sine * height, envelopeHeight = sine * width + cosine * height;
    const originalCenterX = (rect.x + rect.width / 2) * pageWidth, originalCenterY = (rect.y + rect.height / 2) * pageHeight;
    const epsilon = 1e-8;
    if (originalCenterX - envelopeWidth / 2 >= -epsilon && originalCenterX + envelopeWidth / 2 <= pageWidth + epsilon &&
        originalCenterY - envelopeHeight / 2 >= -epsilon && originalCenterY + envelopeHeight / 2 <= pageHeight + epsilon) return { ...rect };
    const scale = Math.min(1, (pageWidth - epsilon) / envelopeWidth, (pageHeight - epsilon) / envelopeHeight);
    const nextWidth = width * scale, nextHeight = height * scale;
    const halfWidth = (cosine * nextWidth + sine * nextHeight) / 2;
    const halfHeight = (sine * nextWidth + cosine * nextHeight) / 2;
    const centerX = clamp(originalCenterX, halfWidth, pageWidth - halfWidth);
    const centerY = clamp(originalCenterY, halfHeight, pageHeight - halfHeight);
    const result = { x: Math.max(0, (centerX - nextWidth / 2) / pageWidth), y: Math.max(0, (centerY - nextHeight / 2) / pageHeight),
      width: nextWidth / pageWidth, height: nextHeight / pageHeight };
    validateRect(result); return result;
  }
  function resizeRotated(rect, corner, dx, dy, options) {
    const rotation = options.rotation || 0;
    if (!rotation) return resize(rect, corner, dx, dy, options);
    const { pageWidth, pageHeight } = options, angle = rotation * Math.PI / 180;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const localX = (cosine * dx * pageWidth + sine * dy * pageHeight) / pageWidth;
    const localY = (-sine * dx * pageWidth + cosine * dy * pageHeight) / pageHeight;
    const next = resize(rect, corner, localX, localY, options);
    const sx = corner.includes("w") ? 1 : -1, sy = corner.includes("n") ? 1 : -1;
    const shiftX = sx * (rect.width - next.width) * pageWidth / 2;
    const shiftY = sy * (rect.height - next.height) * pageHeight / 2;
    const x = rect.x + (rect.width - next.width) / 2 + (cosine * shiftX - sine * shiftY) / pageWidth;
    const y = rect.y + (rect.height - next.height) / 2 + (sine * shiftX + cosine * shiftY) / pageHeight;
    const moved = move({ ...next, x: 0, y: 0 }, x, y, options);
    return options.allowOverflow ? moved : fitRotated(moved, rotation, pageWidth, pageHeight);
  }
  // CSS photo aperture, rotated about the whole group's center. The photo must
  // stay on its own page; only its surrounding decoration may bleed by 20 CSS px.
  function photoEnvelope(rect, rotation, pageWidth, pageHeight, frame) {
    validateRect(rect, { allowOverflow: true });
    requireValue([rotation, pageWidth, pageHeight].every(Number.isFinite) && Math.abs(rotation) <= 180 && pageWidth > 0 && pageHeight > 0, "Photo page geometry is invalid.");
    const angle = rotation * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const width = rect.width * pageWidth, height = rect.height * pageHeight;
    const aperture = frame?.window || PHOTO_WINDOW, bounds = frame?.bounds || PHOTO_FRAME;
    const dx = (aperture.x + aperture.width / 2 - .5) * width;
    const dy = (aperture.y + aperture.height / 2 - .5) * height;
    const frameDx = (bounds.x + bounds.width / 2 - .5) * width;
    const frameDy = (bounds.y + bounds.height / 2 - .5) * height;
    return { frameX: (Math.abs(c) * bounds.width * width + Math.abs(s) * bounds.height * height) / 2,
      frameY: (Math.abs(s) * bounds.width * width + Math.abs(c) * bounds.height * height) / 2,
      frameOffsetX: c * frameDx - s * frameDy, frameOffsetY: s * frameDx + c * frameDy,
      photoX: (Math.abs(c) * aperture.width * width + Math.abs(s) * aperture.height * height) / 2,
      photoY: (Math.abs(s) * aperture.width * width + Math.abs(c) * aperture.height * height) / 2,
      offsetX: c * dx - s * dy, offsetY: s * dx + c * dy };
  }
  function fitPhoto(rect, rotation, pageWidth, pageHeight, frame) {
    const box = photoEnvelope(rect, rotation, pageWidth, pageHeight, frame), bleed = 20, epsilon = 1e-8;
    const bounds = (scale) => ({
      minX: Math.max((box.photoX - box.offsetX) * scale, (box.frameX - box.frameOffsetX) * scale - bleed),
      maxX: Math.min(pageWidth - (box.photoX + box.offsetX) * scale, pageWidth + bleed - (box.frameX + box.frameOffsetX) * scale),
      minY: Math.max((box.photoY - box.offsetY) * scale, (box.frameY - box.frameOffsetY) * scale - bleed),
      maxY: Math.min(pageHeight - (box.photoY + box.offsetY) * scale, pageHeight + bleed - (box.frameY + box.frameOffsetY) * scale)
    });
    const centerX = (rect.x + rect.width / 2) * pageWidth, centerY = (rect.y + rect.height / 2) * pageHeight;
    const initial = bounds(1);
    if (centerX >= initial.minX - epsilon && centerX <= initial.maxX + epsilon && centerY >= initial.minY - epsilon && centerY <= initial.maxY + epsilon) return { ...rect };
    let scale = Math.min(1, pageWidth / (2 * box.photoX), pageHeight / (2 * box.photoY),
      (pageWidth + 2 * bleed) / (2 * box.frameX), (pageHeight + 2 * bleed) / (2 * box.frameY),
      (pageWidth + bleed) / (box.frameX + box.photoX + Math.abs(box.offsetX - box.frameOffsetX)),
      (pageHeight + bleed) / (box.frameY + box.photoY + Math.abs(box.offsetY - box.frameOffsetY)));
    if (scale < 1) scale *= 1 - 1e-12;
    const limit = bounds(scale), width = rect.width * scale, height = rect.height * scale;
    const fitted = { x: clamp(centerX, limit.minX, limit.maxX) / pageWidth - width / 2,
      y: clamp(centerY, limit.minY, limit.maxY) / pageHeight - height / 2, width, height };
    validateRect(fitted, { allowOverflow: true }); return fitted;
  }
  return Object.freeze({ validate, validateRect, move, resize, resizeRotated, fitRotated, photoEnvelope, fitPhoto, PHOTO_WINDOW, PHOTO_FRAME, PHOTO_MAX_SIZE, project, align });
});
