(function (root) {
  "use strict";
  const pm = () => root.MentorJournalRichText;
  const layout = () => root.MentorJournalBookLayout;
  const defaults = () => ({ index: 0, count: 1, startPage: 1, endPage: 2, columns: 2, shift: 0, visibleColumns: 2 });
  class JournalRichEditor {
    constructor(options) {
      Object.assign(this, options);
      this.view = null; this.document = null; this.editable = false;
      this.page = defaults(); this.geometry = null; this.anchor = 1; this.readingAnchor = null;
      this.frame = null; this.composing = false; this.pendingFollow = false;
      this.insertionContext = null;
      this.activeColumn = null;
      this.imageReplacementGeneration = 0;
      this.mediaViews = new Set();
      this.hoveredPhotoId = null;
      this.layoutGeneration = 0;
      this.layer = root.document.createElement("div");
      this.layer.className = "journal-placement-layer"; this.layer.dataset.panel = "journal-placement-layer";
      this.mediaPlane = root.document.createElement("div"); this.mediaPlane.className = "journal-placement-media-plane";
      this.controlsPlane = root.document.createElement("div"); this.controlsPlane.className = "journal-placement-controls-plane";
      this.guides = root.document.createElement("div"); this.guides.className = "journal-placement-guides"; this.guides.hidden = true;
      this.guides.setAttribute("aria-hidden", "true"); this.controlsPlane.append(this.guides);
      this.layer.append(this.mediaPlane, this.controlsPlane);
      this.viewport.parentElement.append(this.layer);
      this.placementController = new root.MentorJournalPlacementController({ layer: this.controlsPlane, translate: this.translate,
        getContext: () => this.placementContext(), preview: (rect) => this.projectMedia(rect),
        hoverPhoto: (hovered, related) => this.hoverPhoto(this.getSelectedElement()?.nodeId, hovered, related),
        commit: (reference, placement) => this.setPlacement(reference, placement) });
      this.onChange ||= (() => {}); this.onState ||= (() => {}); this.onLayout ||= (() => {});
      this.onError ||= (() => {});
      this.onAnchor ||= (() => {});
      this.getMedia ||= (() => Promise.reject(new Error("JOURNAL_MEDIA_NOT_FOUND")));
      this.recorder = new root.MentorJournalAudioRecorder({ onState: (state) => this.onRecordingState?.(state) });
      this.resize = () => { this.cancelPlacement(); this.schedule(false); };
      this.observer = root.ResizeObserver ? new root.ResizeObserver(this.resize) : null;
      this.observer?.observe(this.viewport);
      if (!this.observer) root.addEventListener("resize", this.resize);
      root.document.fonts?.ready.then(() => { if (!this.destroyed) this.schedule(false); });
      root.document.fonts?.addEventListener("loadingdone", this.resize);
    }
    hydrate(document, readingAnchor = null) {
      this.cancelPlacement();
      this.clearInsertionContext();
      this.document = pm().toRichDocument(document, { model: this.model });
      let state = pm().createState(this.document, { model: this.model });
      this.page = defaults(); this.geometry = null; this.anchor = 1;
      this.activeColumn = null;
      this.readingAnchor = readingAnchor;
      // A bookmark made before the one-flow conversion may refer to its right fragment.
      const capture = this.document.legacyCapture;
      if (capture?.continuous && readingAnchor?.nodeId === capture.nodeIds[1]) this.readingAnchor = { ...readingAnchor, nodeId: capture.nodeIds[0], offset: capture.leftRaw.length + readingAnchor.offset };
      this.anchor = pm().resolveContentAnchor(state.doc, this.readingAnchor) ?? 1;
      const $anchor = state.doc.resolve(this.anchor);
      state = state.apply(state.tr.setSelection(pm().TextSelection.between($anchor, $anchor, 1)));
      if (this.view) this.view.updateState(state);
      else {
        this.view = new (pm().EditorView)(this.mount, {
          state, editable: () => this.editable,
          attributes: { class: "journal-rich-content", role: "textbox", "aria-multiline": "true" },
          dispatchTransaction: (transaction) => this.dispatch(transaction),
          transformPasted: pm().freshPastedSlice,
          createSelectionBetween: (view, $anchor, $head) => {
            const selection = view.state.selection;
            return selection instanceof pm().PageSelection && $anchor.pos === selection.anchor && $head.pos === selection.head ? selection : null;
          },
          nodeViews: {
            journal_image: (node) => this.createMediaView("ImageView", node),
            journal_symbol: (node) => this.createMediaView("SymbolView", node),
            journal_audio: (node) => this.createMediaView("AVView", node),
            journal_video: (node) => this.createMediaView("AVView", node),
            journal_attachment: (node) => this.createMediaView("AttachmentView", node)
          },
          handleClickOn: (view, _position, node, nodePosition, _event, direct) => {
            if (root.MentorJournalAVViews.isControlEvent(_event)) return false;
            if (!direct || !["separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"].includes(node.type.name)) return false;
            if (this.editable) view.dispatch(view.state.tr.setSelection(pm().NodeSelection.create(view.state.doc, nodePosition)));
            return true;
          },
          handleKeyDown: (_view, event) => {
            if (root.MentorJournalAVViews.isControlEvent(event)) return false;
            const field = event.target.closest?.("input, textarea, select, [contenteditable]");
            if (field && field !== this.view.dom) return false;
            const selected = this.getSelectedElement();
            if (!selected) return false;
            if (event.key === "Escape") { this.clearElementSelection(true); return true; }
            if (!event.ctrlKey && !event.metaKey && !event.altKey && ["Backspace", "Delete"].includes(event.key)) return this.elementAction("remove", selected);
            return false;
          },
          handleScrollToSelection: () => { this.schedule(!(this.view?.state.selection instanceof pm().PageSelection)); return true; },
          handleDOMEvents: {
            keydown: (_view, event) => this.handlePageSelectAll(event),
            compositionstart: () => { this.composing = true; return false; },
            compositionend: () => {
              this.composing = false;
              this.pendingFollow ||= this.editable;
              root.queueMicrotask(() => this.settleComposition());
              return false;
            }
          }
        });
        this.viewport.addEventListener("scroll", () => {
          // overflow:clip is preferred; this also handles older hidden-overflow engines.
          if (this.viewport.scrollLeft) this.viewport.scrollLeft = 0;
          if (this.viewport.scrollTop) this.viewport.scrollTop = 0;
        });
      }
      this.renderLanguage(); this.notify(); this.schedule(false);
    }
    dispatch(transaction) {
      if (transaction.docChanged || transaction.selectionSet) this.placementController.cancel();
      const previous = this.view.state;
      const previousColumn = this.activeColumn;
      const previousDocument = this.document;
      const previousReadingAnchor = this.readingAnchor;
      const previousBookmark = this.insertionContext?.bookmark;
      if (!this.editable && transaction.docChanged) { this.view.updateState(previous); return false; }
      try {
        const result = pm().applyTransaction(previous, transaction);
        const changed = !result.state.doc.eq(previous.doc);
        const next = changed ? pm().withRichContent(this.document, result.state.doc,
          { model: this.model, mapping: result.mapping, previousDoc: previous.doc }) : this.document;
        if (changed && this.insertionContext) this.insertionContext.bookmark = this.insertionContext.bookmark.map(result.mapping);
        if (changed && this.readingAnchor) this.readingAnchor = pm().mapContentAnchor(this.readingAnchor, previous.doc, result.state.doc, result.mapping);
        this.view.updateState(result.state);
        if (transaction.selectionSet || changed) {
          const column = transaction.getMeta("journalActiveColumn");
          if (Number.isInteger(column)) this.activeColumn = column;
          else if (result.state.selection instanceof pm().PageSelection) this.activeColumn = result.state.selection.column;
          else if (this.geometry) {
            try { this.activeColumn = this.columnFor(result.state.selection instanceof pm().NodeSelection ? result.state.selection.from : result.state.selection.head); } catch (_) { this.activeColumn = null; }
          }
        }
        this.document = next;
        if (this.editable && Number.isInteger(previousColumn) && this.activeColumn !== previousColumn) this.leaveActivePage();
        this.projectMedia();
        if (changed) this.onChange(next);
        this.onError(null); this.notify();
        if (changed || transaction.selectionSet) this.schedule(!Number.isInteger(transaction.getMeta("journalActiveColumn")) && !(result.state.selection instanceof pm().PageSelection) && this.editable && this.view.hasFocus());
        return true;
      } catch (error) {
        this.document = previousDocument;
        this.readingAnchor = previousReadingAnchor;
        if (this.insertionContext && previousBookmark) this.insertionContext.bookmark = previousBookmark;
        this.view.updateState(previous);
        this.onError(error);
        return false;
      }
    }
    setEditable(value) {
      value = Boolean(value);
      if (this.editable === value) return;
      if (!value) { this.pendingFollow = false; this.clearInsertionContext(); this.clearElementSelection(); }
      if (this.editable !== value) {
        this.cancelPlacement();
        this.pausePlayback();
        this.closeMediaCaptions();
        this.editable = value;
        this.view?.setProps({ editable: () => this.editable });
      }
      this.renderLanguage(); this.notify();
    }
    renderLanguage() {
      if (!this.view) return;
      this.view.dom.setAttribute("aria-label", this.translate(this.editable ? "editorMode" : "readingMode"));
      this.view.dom.setAttribute("aria-readonly", String(!this.editable));
      this.view.dom.dataset.placeholder = this.editable ? this.translate("leftPlaceholder") : "";
      this.mediaViews.forEach((view) => view.renderLanguage());
      this.projectMedia();
    }
    notify() {
      if (!this.view) return;
      let lineBreak = false;
      if (!this.view.state.doc.textContent) this.view.state.doc.descendants((node) => { lineBreak ||= ["hard_break", "page_break", "separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"].includes(node.type.name); return !lineBreak; });
      this.view.dom.dataset.empty = String(!this.view.state.doc.textContent && !lineBreak);
      this.onState(this.getToolbarState());
    }
    getToolbarState() {
      if (!this.view) return { enabled: false };
      const state = this.view.state, marks = state.storedMarks || state.selection.$from.marks();
      const active = (name) => state.selection.empty ? marks.some((mark) => mark.type.name === name) : state.doc.rangeHasMark(state.selection.from, state.selection.to, pm().schema.marks[name]);
      const style = marks.find((mark) => mark.type.name === "textStyle")?.attrs || {};
      const block = state.selection.$from.parent;
      return { enabled: this.editable, bold: active("strong"), italic: active("em"), underline: active("underline"),
        pageBlockRestricted: !this.canApplyPageBlocks("alignment"), pageStructureRestricted: !this.canApplyPageBlocks("quote"),
        fontFamily: style.fontFamily || "", fontSize: style.fontSize || "", color: style.color || "#4a2c16",
        block: block.type.name === "heading" ? `h${block.attrs.level}` : "paragraph", alignment: block.attrs.align || "left",
        canUndo: pm().commands.undo(state), canRedo: pm().commands.redo(state), selectedElement: this.getSelectedElement(),
        canPlace: Boolean(this.geometry && this.positionable()), placement: this.positionable()?.attrs.placement || null,
        placementEntries: this.placementEntries(),
        imageCaption: state.selection instanceof pm().NodeSelection && ["journal_image", "journal_audio", "journal_video"].includes(state.selection.node.type.name) ? state.selection.node.attrs.caption : "" };
    }
    getSelectedElement() {
      return this.editable && this.view && this.document ? pm().elements.selectedReference(this.view.state, this.document.journalId) : null;
    }
    captureInsertionContext() {
      if (!this.editable || !this.view || this.composing || this.view.composing) return false;
      if (!this.hasActivePageSelection()) return false;
      this.insertionContext = { journalId: this.document.journalId, documentId: this.document.id, bookmark: this.view.state.selection.getBookmark() };
      return true;
    }
    clearInsertionContext() { this.imageReplacementGeneration++; this.cancelPlacement(); this.insertionContext = null; this.recorder?.cancel(); }
    leaveActivePage() { if (!this.isPhotoFormOpen?.()) this.clearInsertionContext(); this.onActivePageChange?.(); }
    insertElement(type, options = {}) {
      const context = this.insertionContext;
      if (!this.editable || !this.view || !context || this.composing || this.view.composing || context.journalId !== this.document.journalId || context.documentId !== this.document.id) return false;
      try {
        const selection = context.bookmark.resolve(this.view.state.doc);
        if (!this.canApplyPageBlocks(type, selection)) return false;
        const state = this.view.state.apply(this.view.state.tr.setSelection(selection));
        let accepted = true;
        const changed = pm().elements.insert(type, { level: 1, ...options })(state, (tr) => { accepted = this.dispatch(pm().closeHistory(tr)); }, this.view);
        if (!changed || !accepted) return false;
        this.clearInsertionContext(); this.view.focus(); this.schedule(true); return true;
      } catch (error) { this.onError(error); return false; }
    }
    createMediaView(kind, node) {
      const Constructor = kind === "AttachmentView" ? root.MentorJournalAttachmentView : kind === "AVView" ? root.MentorJournalAVViews.AVView : root.MentorJournalMediaViews[kind];
      const options = {
        getOwner: () => this.document?.journalId, getMedia: (owner, id) => this.getMedia(owner, id),
        translate: this.translate, onLayout: () => this.schedule(false),
        isEditable: () => this.editable, selectElement: (id) => this.selectElement(id),
        transformImage: (id, action) => this.transformImage(id, action),
        startPhotoDrag: (id, event, element) => this.startPhotoDrag(id, event, element),
        hoverPhoto: (id, hovered, related) => this.hoverPhoto(id, hovered, related),
        requestImageReplacement: (id) => this.requestImageReplacement(id)
      };
      const face = new Constructor(node, options);
      const view = new root.MentorJournalPositionedView(node, face, { ...options, layer: this.mediaPlane, onDestroy: (item) => this.mediaViews.delete(item) });
      this.mediaViews.add(view); return view;
    }
    positionable() {
      const selection = this.view?.state.selection;
      return this.editable && selection instanceof pm().NodeSelection && ["journal_image", "journal_symbol", "journal_audio", "journal_video"].includes(selection.node.type.name) ? selection.node : null;
    }
    cancelPlacement() { this.layoutGeneration++; this.placementController.cancel(); }
    renderedScale() {
      const bounds = this.viewport.getBoundingClientRect();
      const logicalWidth = parseFloat(root.getComputedStyle?.(this.viewport)?.width) || this.viewport.clientWidth;
      return bounds.width > 0 && logicalWidth > 0 ? bounds.width / logicalWidth : (this.getScale?.() || 1);
    }
    columnAtScreenX(x, stride = this.geometry.stride) {
      const left = this.viewport.getBoundingClientRect().left;
      return layout().columnAt((x - left) / this.renderedScale(), 0, this.page.shift, stride);
    }
    placementMetrics(view) {
      if (!this.geometry || !this.viewport.clientWidth || !this.viewport.clientHeight) return null;
      const bounds = this.viewport.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return null;
      return { anchorColumn: this.columnAtScreenX(view.dom.getBoundingClientRect().left),
        pageWidth: this.geometry.stride - this.geometry.gap, pageHeight: this.viewport.clientHeight, stride: this.geometry.stride,
        viewportShift: this.page.shift, firstColumn: this.page.startPage - 1, visibleColumns: this.page.visibleColumns };
    }
    placementMinimum(node, metrics) {
      const size = node.type.name === "journal_audio" ? [220, 112] : node.type.name === "journal_video" ? [160, 112] : [80, 72];
      return { minWidth: Math.min(1, size[0] / metrics.pageWidth), minHeight: Math.min(1, size[1] / metrics.pageHeight) };
    }
    initialImagePlacement(view, metrics) {
      if (view.node.attrs.placement) return { ...view.node.attrs.placement, allowOverflow: true,
        rect: pm().Placement.fitPhoto(view.node.attrs.placement.rect, view.node.attrs.placement.rotation || 0, metrics.pageWidth, metrics.pageHeight, root.MentorJournalData.PhotoFrames.get(view.node.attrs.frameKey)) };
      const bounds = view.face.dom.getBoundingClientRect(), viewport = this.viewport.getBoundingClientRect();
      const scale = this.renderedScale();
      const width = Math.min(1, (bounds.width / scale || metrics.pageWidth * .75) / metrics.pageWidth);
      const height = Math.min(1, (bounds.height / scale || width * metrics.pageWidth * 2 / 3) / metrics.pageHeight);
      const x = Math.max(0, Math.min(1 - width, ((bounds.left - viewport.left) / scale + metrics.viewportShift - metrics.anchorColumn * metrics.stride) / metrics.pageWidth));
      const y = Math.max(0, Math.min(1 - height, (bounds.top - viewport.top) / scale / metrics.pageHeight));
      return { mode: "free", rect: pm().Placement.fitPhoto({ x, y, width, height }, 0, metrics.pageWidth, metrics.pageHeight, root.MentorJournalData.PhotoFrames.get(view.node.attrs.frameKey)), aspectRatioLocked: true, allowOverflow: true, reserveFlow: true };
    }
    hoverPhoto(id, hovered, related) {
      const view = [...this.mediaViews].find((item) => item.node.attrs.id === id);
      if (!hovered && related && (view?.face.dom.contains(related) || this.placementController.frame.contains(related))) return;
      if (hovered) this.hoveredPhotoId = id;
      else if (this.hoveredPhotoId === id) this.hoveredPhotoId = null;
      this.placementController.frame.dataset.photoHover = String(this.hoveredPhotoId === this.getSelectedElement()?.nodeId && Boolean(this.hoveredPhotoId));
    }
    startPhotoDrag(id, event, element) {
      if (!this.editable || !this.geometry || this.placementController.active || this.composing || this.view?.composing || event.button > 0 || event.isPrimary === false) return;
      const view = [...this.mediaViews].find((item) => item.node.attrs.id === id);
      if (!view || view.node.attrs.placement?.locked || !this.selectElement(id)) return;
      // Settle the selection's pending layout before starting the pointer session.
      if (this.frame !== null) root.cancelAnimationFrame(this.frame);
      this.frame = null; this.pendingFollow = false; this.measure(false);
      this.hoverPhoto(id, true);
      this.placementController.begin(event, element);
    }
    placementContext() {
      const node = this.positionable(), reference = this.getSelectedElement();
      if (!node || (!node.attrs.placement && node.type.name !== "journal_image") || node.attrs.placement?.locked || !reference || this.composing || this.view.composing) return null;
      const view = [...this.mediaViews].find((item) => item.node.attrs.id === reference.nodeId);
      const metrics = view && this.placementMetrics(view);
      if (!metrics || (view.free && view.portal.hidden)) return null;
      const placement = node.type.name === "journal_image" ? this.initialImagePlacement(view, metrics) : node.attrs.placement.rotation ? { ...node.attrs.placement,
        rect: pm().Placement.fitRotated(node.attrs.placement.rect, node.attrs.placement.rotation, metrics.pageWidth, metrics.pageHeight) } : node.attrs.placement;
      return { ...metrics, ...this.placementMinimum(node, metrics), reference, node, placement, scale: this.renderedScale(),
        owner: this.getMediaContext?.()?.token ?? this.document.journalId, document: this.view.state.doc, generation: this.layoutGeneration };
    }
    projectMedia(preview = null) {
      let selectedBox = null;
      const selected = this.getSelectedElement();
      const order = new Map();
      this.view?.state.doc.descendants((node, at) => { if (node.attrs.placement) order.set(node.attrs.id, { at, z: node.attrs.placement.zIndex ?? 0 }); });
      const ranked = [...order].sort((a, b) => a[1].z - b[1].z || a[1].at - b[1].at).map(([id]) => id);
      const paintOrder = new Map(ranked.map((id, index) => [id, index + 1]));
      this.guides.hidden = true;
      this.mediaViews.forEach((view) => {
        view.portal.style.zIndex = String(paintOrder.get(view.node.attrs.id) || 0);
        const metrics = this.placementMetrics(view); if (!metrics) { view.portal.hidden = true; return; }
        const selectedView = selected?.nodeId === view.node.attrs.id;
        let box = view.project(metrics, selectedView && preview ? preview : view.node.attrs.placement?.rect, selectedView && Boolean(preview));
        if (!box && selectedView && view.node.type.name === "journal_image") {
          box = { ...pm().Placement.project({ ...metrics, ...this.initialImagePlacement(view, metrics) }), kind: "journal_image", rotation: 0 };
        }
        if (selected?.nodeId === view.node.attrs.id && !view.node.attrs.placement?.locked) {
          selectedBox = box;
          if (preview && box?.visible && this.editable && view.node.type.name !== "journal_image") {
            this.guides.hidden = false;
            Object.assign(this.guides.style, { left: `${metrics.anchorColumn * metrics.stride - metrics.viewportShift}px`, top: "0px", width: `${metrics.pageWidth}px`, height: `${metrics.pageHeight}px` });
          }
        }
      });
      this.placementController.render(this.editable ? selectedBox : null);
      this.placementController.frame.dataset.photoHover = String(this.hoveredPhotoId === selected?.nodeId && Boolean(this.hoveredPhotoId));
    }
    placementEntries() {
      const visible = new Set([...this.mediaViews].filter((view) => view.free && !view.portal.hidden).map((view) => view.node.attrs.id));
      const result = [];
      this.view?.state.doc.descendants((node) => { if (visible.has(node.attrs.id)) result.push({ id: node.attrs.id, type: node.type.name, zIndex: node.attrs.placement.zIndex ?? 0, locked: Boolean(node.attrs.placement.locked) }); });
      return result;
    }
    setPosition(reference, values) {
      const node = this.positionable(), current = node?.attrs.placement;
      if (!current || current.locked || node.attrs.id !== reference?.nodeId) return false;
      const names = ["x", "y", "width", "height", "zIndex"];
      if (names.some((name) => typeof values[name] !== "string" || !values[name].trim() || !Number.isFinite(Number(values[name])))) return false;
      const rect = Object.fromEntries(names.slice(0, 4).map((name) => [name, Number(values[name]) / 100]));
      if (current.aspectRatioLocked) rect.height = current.rect.height * rect.width / current.rect.width;
      const view = [...this.mediaViews].find((item) => item.node.attrs.id === reference.nodeId), metrics = view && this.placementMetrics(view);
      if (!metrics) return false;
      const minimum = this.placementMinimum(node, metrics);
      if (rect.width < Math.min(current.rect.width, minimum.minWidth) || rect.height < Math.min(current.rect.height, minimum.minHeight)) return false;
      try { pm().Placement.validateRect(rect, current); return this.setPlacement(reference, { ...current, rect, zIndex: Number(values.zIndex) }); }
      catch (_) { return false; }
    }
    setPlacement(reference, placement) {
      if (!this.editable || !this.view || !this.geometry || !reference || this.composing || this.view.composing) return false;
      try {
        const node = this.positionable();
        if (placement && node?.type.name === "journal_image" && !placement.locked && !node.attrs.placement?.locked) {
          const view = [...this.mediaViews].find((item) => item.node.attrs.id === reference.nodeId), metrics = view && this.placementMetrics(view);
          if (!metrics) return false;
          placement = { ...placement, allowOverflow: true, rect: pm().Placement.fitPhoto(placement.rect, placement.rotation || 0, metrics.pageWidth, metrics.pageHeight, root.MentorJournalData.PhotoFrames.get(node.attrs.frameKey)) };
        } else if (placement?.rotation && !placement.allowOverflow && !placement.locked && !node?.attrs.placement?.locked) {
          const view = [...this.mediaViews].find((item) => item.node.attrs.id === reference.nodeId), metrics = view && this.placementMetrics(view);
          if (!metrics) return false;
          placement = { ...placement, rect: pm().Placement.fitRotated(placement.rect, placement.rotation, metrics.pageWidth, metrics.pageHeight) };
        }
        let accepted = true;
        const changed = pm().elements.setPlacement({ journalId: this.document.journalId, reference, placement })(this.view.state, (tr) => { accepted = this.dispatch(tr); });
        if (changed && accepted) { this.projectMedia(); this.schedule(false); }
        return Boolean(changed && accepted);
      } catch (error) { this.onError(error); return false; }
    }
    placementAction(action, reference) {
      const node = this.positionable();
      if (!node || node.attrs.id !== reference?.nodeId || !this.geometry) return false;
      const placement = node.attrs.placement;
      if (placement && action === "lock") return this.setPlacement(reference, { ...placement, locked: !placement.locked });
      if (placement?.locked) return false;
      if (placement && ["layer-up", "layer-down"].includes(action)) return this.setPlacement(reference, { ...placement, zIndex: Math.max(0, Math.min(1000, (placement.zIndex ?? 0) + (action === "layer-up" ? 1 : -1))) });
      if (placement && action.startsWith("align-")) return this.setPlacement(reference, { ...placement, rect: pm().Placement.align(placement.rect, action.slice(6), placement) });
      if (action === "flow") return this.setPlacement(reference, null);
      if (action === "ratio" && node.attrs.placement) return this.setPlacement(reference, { ...node.attrs.placement, aspectRatioLocked: !node.attrs.placement.aspectRatioLocked });
      if (action !== "free" || node.attrs.placement) return false;
      const view = [...this.mediaViews].find((item) => item.node.attrs.id === reference.nodeId);
      if (!view) return false;
      const metrics = this.placementMetrics(view), bounds = view.face.dom.getBoundingClientRect(), minimum = this.placementMinimum(node, metrics);
      const scale = this.renderedScale();
      const width = Math.min(1, Math.max(minimum.minWidth, (bounds.width / scale || metrics.pageWidth) * .75 / metrics.pageWidth));
      const height = Math.min(1, Math.max(minimum.minHeight, (bounds.height / scale || 160) * .75 / metrics.pageHeight));
      const y = Math.max(0, Math.min(1 - height, (bounds.top - this.viewport.getBoundingClientRect().top) / scale / metrics.pageHeight));
      return this.setPlacement(reference, { mode: "free", rect: { x: (1 - width) / 2, y, width, height }, aspectRatioLocked: node.type.name !== "journal_audio",
        ...(node.type.name === "journal_image" ? { allowOverflow: true, reserveFlow: true } : {}) });
    }
    transformImage(id, action) {
      if (!this.editable || this.composing || this.view?.composing || !["rotate-left", "rotate-right", "shrink", "grow", "move", "remove", "replace", "lock"].includes(action)) return false;
      const view = [...this.mediaViews].find((item) => item.node.attrs.id === id);
      if (!view || view.node.type.name !== "journal_image") return false;
      if (["remove", "replace"].includes(action)) {
        if (!this.selectElement(id)) return false;
        return action === "remove" ? this.elementAction("remove", this.getSelectedElement()) : this.requestImageReplacement(id);
      }
      if (action === "lock" && view.node.attrs.placement) {
        if (!this.selectElement(id)) return false;
        return this.placementAction("lock", this.getSelectedElement());
      }
      if (!this.geometry) return false;
      if (view.node.attrs.placement?.locked) return false;
      const metrics = this.placementMetrics(view); if (!metrics) return false;
      if (this.getSelectedElement()?.nodeId !== id && !this.selectElement(id)) return false;
      const reference = this.getSelectedElement();
      const placement = this.initialImagePlacement(view, metrics);
      const initial = placement.rect;
      let rotation = placement.rotation || 0, rect = initial;
      if (action.startsWith("rotate-")) rotation = ((rotation + (action === "rotate-left" ? -5 : 5) + 540) % 360) - 180;
      else if (!["move", "lock"].includes(action)) {
        const minimum = this.placementMinimum(view.node, metrics);
        const factor = action === "grow" ? 1.1 : Math.min(1, Math.max(.9, Math.min(minimum.minWidth, initial.width) / initial.width, Math.min(minimum.minHeight, initial.height) / initial.height));
        const limit = pm().Placement.PHOTO_MAX_SIZE;
        const scale = Math.min(factor, limit.width / initial.width, limit.height / initial.height);
        const width = Math.min(limit.width, initial.width * scale), height = Math.min(limit.height, initial.height * scale);
        rect = pm().Placement.move({ x: 0, y: 0, width, height }, initial.x + (initial.width - width) / 2, initial.y + (initial.height - height) / 2, placement);
      }
      const changed = this.setPlacement(reference, { ...placement, rect, rotation, ...(action === "lock" ? { locked: true } : {}) });
      if (changed) this.onDirectImageTransform?.();
      return changed;
    }
    requestImageReplacement(id) {
      if (!this.editable || !this.selectElement(id)) return false;
      const reference = this.getSelectedElement();
      if (reference?.type !== "journal_image") return false;
      return this.onReplaceImage?.(reference) || false;
    }
    imageTarget(reference) {
      if (!this.editable || !this.view || !reference || this.document?.journalId !== reference.journalId) return null;
      let found = null, matches = 0;
      this.view.state.doc.descendants((node, position) => {
        if (node.type.name === "journal_image" && node.attrs.id === reference.nodeId && node.attrs.mediaId === reference.mediaId) {
          found = { node, position }; matches++;
        }
      });
      return matches === 1 ? found : null;
    }
    imageReferenceForMedia(mediaId) {
      let found = null;
      this.view?.state.doc.descendants((node) => {
        if (node.type.name === "journal_image" && node.attrs.mediaId === mediaId)
          found = pm().elements.reference(this.document, node.attrs.id);
      });
      return found;
    }
    captureImageEdit(reference) {
      const owner = this.getMediaContext?.(), target = this.imageTarget(reference);
      let revoked = false;
      const isCurrent = () => Boolean(!revoked && owner && this.imageTarget(reference) && this.document?.id === owner.documentId &&
        ["journalId", "documentId", "token"].every((key) => owner[key] === this.getMediaContext?.()?.[key]));
      if (!target || !isCurrent()) return null;
      return { owner, attributes: JSON.parse(JSON.stringify(target.node.attrs)), isCurrent, invalidate() { revoked = true; },
        load: async () => {
          const record = await this.getMedia(owner.journalId, reference.mediaId);
          if (!isCurrent()) throw Object.assign(new Error("Expired photo editor"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
          root.MentorJournalData.MediaPolicy.validateRecord(record);
          if (record.id !== reference.mediaId || record.journalId !== owner.journalId ||
            record.width !== this.imageTarget(reference).node.attrs.intrinsicWidth || record.height !== this.imageTarget(reference).node.attrs.intrinsicHeight)
            throw Object.assign(new Error("Invalid photo editor media"), { code: "JOURNAL_MEDIA_INVALID" });
          return record;
        } };
    }
    async replaceImage(reference, file, options = {}) {
      const owner = this.getMediaContext?.(), documentId = this.document?.id;
      const generation = options.draft ? this.imageReplacementGeneration : ++this.imageReplacementGeneration;
      const current = () => Boolean(owner && this.editable && this.view && this.document.id === documentId &&
        generation === this.imageReplacementGeneration &&
        ["journalId", "documentId", "token"].every((key) => owner[key] === this.getMediaContext?.()?.[key]) &&
        this.imageTarget(reference) &&
        (!options.draft || options.draft.mediaContext.isCurrent()));
      if (!current()) throw Object.assign(new Error("Expired photo replacement"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
      let records;
      if (options.draft) {
        records = options.draft.records;
        if (records.length !== 1 || records[0].blob !== file || records[0].journalId !== owner.journalId)
          throw Object.assign(new Error("Invalid photo editor draft"), { code: "JOURNAL_MEDIA_INVALID" });
        root.MentorJournalData.MediaPolicy.validateRecord(records[0]);
      } else records = await root.MentorJournalImagePreparer.prepare([file], { ...owner, isCurrent: current });
      if (!current()) throw Object.assign(new Error("Expired photo replacement"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
      const record = records[0];
      const selection = this.view.state.selection;
      const target = this.imageTarget(reference);
      const state = this.view.state.apply(this.view.state.tr.setSelection(pm().NodeSelection.create(this.view.state.doc, target.position)));
      const command = pm().elements.replaceImage({ journalId: this.document.journalId, reference,
        image: { mediaId: record.id, intrinsicWidth: record.width, intrinsicHeight: record.height,
          ...(Object.hasOwn(options, "frameKey") ? { frameKey: options.frameKey } : {}) } });
      if (!command(state)) return false;
      if (record.id !== reference.mediaId) this.stageMedia(records, owner);
      let accepted = true;
      const changed = command(state, (transaction) => {
        transaction.setSelection(selection.map(transaction.doc, transaction.mapping));
        accepted = this.dispatch(transaction);
      });
      return Boolean(changed && accepted);
    }
    closeMediaCaptions() { this.mediaViews.forEach((view) => view.closeCaption?.()); }
    pausePlayback() { this.mediaViews.forEach((view) => view.pause?.()); }
    selectElement(id) {
      if (!this.editable || !this.view) return false;
      let position; this.view.state.doc.descendants((node, at) => { if (node.attrs.id === id) position = at; });
      if (position === undefined) return false;
      this.view.dispatch(this.view.state.tr.setSelection(pm().NodeSelection.create(this.view.state.doc, position)));
      if (this.view.state.doc.nodeAt(position)?.type.name === "journal_image") this.onDirectImageTransform?.();
      return true;
    }
    avContext() {
      const context = this.insertionContext, owner = this.getMediaContext?.();
      return { context, owner, isCurrent: () => Boolean(owner && context && this.editable && this.view && this.insertionContext === context &&
        ["journalId", "documentId", "token"].every((key) => owner[key] === this.getMediaContext?.()?.[key])) };
    }
    async importAttachment(blob) {
      const context = this.avContext();
      const assertCurrent = () => { if (!context.isCurrent()) throw Object.assign(new Error("Expired attachment selection"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" }); };
      assertCurrent();
      const policy = root.MentorJournalData.AttachmentPolicy, info = await policy.inspect(blob, blob.name);
      assertCurrent();
      const record = Object.freeze({ id: `journal-media-${root.crypto.randomUUID()}`, kind: "attachment", entityType: "journal", entityId: context.owner.journalId,
        journalId: context.owner.journalId, blob, ...info, createdAt: new Date().toISOString() });
      policy.validateRecord(record);
      const attachment = { mediaId: record.id, filename: record.filename, byteSize: record.byteSize, mimeType: record.mimeType };
      const state = this.view.state.apply(this.view.state.tr.setSelection(context.context.bookmark.resolve(this.view.state.doc)));
      if (!pm().elements.insert("attachment", { attachment })(state)) return false;
      this.stageMedia([record], context.owner); return this.insertElement("attachment", { attachment });
    }
    startRecording() { const state = this.avContext(); return state.isCurrent() ? this.recorder.start(state.isCurrent) : Promise.resolve(false); }
    stopRecording() { return this.recorder.stop(); }
    cancelRecording() { this.recorder.cancel(); }
    async insertRecording() {
      const preview = this.recorder.preview(); if (!preview) return false;
      this.recorder.preparing();
      try { return await this.importAV(preview.blob, "audio", { recordedDuration: preview.recordedDuration, isPreviewCurrent: () => this.recorder.isPreviewCurrent(preview) }); }
      catch (error) { if (this.recorder.isPreviewCurrent(preview)) this.recorder.restorePreview(); throw error; }
    }
    async importAV(blob, kind, recording = {}) {
      const context = this.avContext();
      const current = () => context.isCurrent() && (!recording.isPreviewCurrent || recording.isPreviewCurrent());
      if (!current()) throw Object.assign(new Error("Expired media selection"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
      const record = await root.MentorJournalAVPreparer.prepare(blob, kind, { ...context.owner, isCurrent: current, recordedDuration: recording.recordedDuration });
      if (!current()) throw Object.assign(new Error("Expired media selection"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
      const media = { mediaId: record.id, caption: "", duration: record.duration, durationEstimated: record.durationEstimated,
        ...(kind === "video" ? { intrinsicWidth: record.width, intrinsicHeight: record.height } : {}) };
      const state = this.view.state.apply(this.view.state.tr.setSelection(context.context.bookmark.resolve(this.view.state.doc)));
      if (!pm().elements.insert(kind, { media })(state)) throw Object.assign(new Error("Unsupported insertion"), { code: "JOURNAL_IMAGE_INSERT_UNSUPPORTED" });
      this.stageMedia([record], context.owner); return this.insertElement(kind, { media });
    }
    async importImages(files, frameKey = null, draft = null) {
      const context = this.insertionContext, owner = this.getMediaContext?.();
      const current = () => Boolean(owner && this.editable && this.view && context && this.insertionContext === context &&
        context.journalId === this.document.journalId && context.documentId === this.document.id &&
        ["journalId", "documentId", "token"].every((key) => owner[key] === this.getMediaContext?.()?.[key]));
      if (!current()) throw Object.assign(new Error("Expired image selection"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
      let records;
      if (draft) {
        if (draft.mediaContext.context !== context || !draft.mediaContext.isCurrent() || draft.records.length !== files.length)
          throw Object.assign(new Error("Expired photo draft"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
        records = draft.records;
        records.forEach((record, index) => {
          root.MentorJournalData.MediaPolicy.validateRecord(record);
          if (record.journalId !== owner.journalId || record.blob !== files[index]) throw Object.assign(new Error("Invalid photo draft"), { code: "JOURNAL_MEDIA_INVALID" });
        });
      } else records = await root.MentorJournalImagePreparer.prepare(files, { ...owner, isCurrent: current });
      if (!current()) throw Object.assign(new Error("Expired image selection"), { code: "JOURNAL_MEDIA_CONTEXT_EXPIRED" });
      const images = records.map((record) => ({ mediaId: record.id, caption: "", intrinsicWidth: record.width, intrinsicHeight: record.height, ...(frameKey ? { frameKey } : {}) }));
      const selection = context.bookmark.resolve(this.view.state.doc);
      const state = this.view.state.apply(this.view.state.tr.setSelection(selection));
      if (!pm().elements.insert("image", { images })(state)) throw Object.assign(new Error("Image cannot be inserted here"), { code: "JOURNAL_IMAGE_INSERT_UNSUPPORTED" });
      this.stageMedia(records, owner);
      return this.insertElement("image", { images });
    }
    updateImageCaption(reference, caption) {
      if (!this.editable || !this.view || !reference || reference.journalId !== this.document.journalId) return false;
      try {
        pm().elements.resolve(this.document, reference);
        let accepted = true;
        const result = pm().elements.updateCaption({ journalId: this.document.journalId, reference, caption })(this.view.state, (tr) => { accepted = this.dispatch(tr); });
        return Boolean(result && accepted);
      } catch (error) { this.onError(error); return false; }
    }
    elementAction(action, reference) {
      if (!this.editable || !this.view || !reference || reference.journalId !== this.document.journalId || !["duplicate", "remove"].includes(action)) return false;
      try {
        pm().elements.resolve(this.document, reference);
        let accepted = true;
        const changed = pm().elements[action]({ journalId: this.document.journalId, reference })(this.view.state, (tr) => { accepted = this.dispatch(tr); });
        if (changed && accepted) { this.view.focus(); this.schedule(true); return true; }
        return false;
      } catch (error) { this.onError(error); return false; }
    }
    clearElementSelection(focus = false) {
      if (!this.view || !(this.view.state.selection instanceof pm().NodeSelection) || !["separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"].includes(this.view.state.selection.node.type.name)) return false;
      const $position = this.view.state.doc.resolve(this.view.state.selection.to);
      this.view.dispatch(this.view.state.tr.setSelection(pm().TextSelection.between($position, $position, 1)));
      if (focus) this.view.focus();
      return true;
    }
    execute(name, value) {
      if (!this.view || !this.editable) return false;
      if (!["undo", "redo"].includes(name) && !this.hasActivePageSelection()) return false;
      if (!this.canApplyPageBlocks(name)) return false;
      try {
        const factory = ["heading", "alignment", "fontFamily", "fontSize", "color", "navigationTitle"].includes(name);
        const command = factory ? pm().commands[name](value) : pm().commands[name];
        if (!command) return false;
        const result = command(this.view.state, (transaction) => this.dispatch(["undo", "redo"].includes(name) ? transaction : pm().closeHistory(transaction)), this.view);
        this.view.focus(); this.schedule(!(this.view.state.selection instanceof pm().PageSelection)); this.notify();
        return result;
      } catch (error) { this.onError(error); return false; }
    }
    text() { return this.document ? pm().plainText(this.document, { model: this.model }) : ""; }
    focus() {
      if (!this.view) return;
      if (this.geometry && !this.selectVisibleStartIfNeeded()) return;
      this.view.focus(); this.schedule(true);
    }
    columnFor(position, side = 1) {
      const rectangle = this.view.coordsAtPos(Math.max(0, Math.min(this.view.state.doc.content.size, position)), side);
      return this.columnAtScreenX(rectangle.left);
    }
    handlePageSelectAll(event) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || (event.key.toLowerCase() !== "a" && event.code !== "KeyA") || root.MentorJournalAVViews.isControlEvent(event)) return false;
      const field = event.target.closest?.("input, textarea, select, [contenteditable]");
      if (field && field !== this.view.dom) return false;
      event.preventDefault(); event.stopPropagation();
      if (!this.composing && !this.view.composing && !event.isComposing) this.selectCurrentPage();
      return true;
    }
    hasActivePageSelection() {
      if (!this.geometry || !Number.isInteger(this.activeColumn)) return true;
      const selection = this.view.state.selection;
      if (selection instanceof pm().PageSelection) return selection.column === this.activeColumn;
      try { return this.columnFor(selection instanceof pm().NodeSelection ? selection.from : selection.head) === this.activeColumn; }
      catch (_) { return false; }
    }
    canApplyPageBlocks(name, selection = this.view.state.selection) {
      if (!(selection instanceof pm().PageSelection) || !["paragraph", "heading", "alignment", "quote", "bulletList", "orderedList", "navigationTitle"].includes(name)) return true;
      const structural = ["quote", "bulletList", "orderedList"].includes(name);
      let allowed = !selection.empty;
      const outside = (node, position) => node.isTextblock
        ? position + 1 < selection.from || position + 1 + node.content.size > selection.to
        : node.isAtom && node.isBlock && (position < selection.from || position + node.nodeSize > selection.to);
      this.view.state.doc.nodesBetween(selection.from, selection.to, (node, position) => {
        if (node.isTextblock && outside(node, position)) allowed = false;
        if (structural && ["blockquote", "bullet_list", "ordered_list", "list_item"].includes(node.type.name)) {
          node.descendants((child, offset) => { if (outside(child, position + 1 + offset)) allowed = false; });
        }
      });
      return allowed;
    }
    pageRange(column) {
      if (!this.geometry || !Number.isInteger(column) || column < 0 || column >= this.geometry.columns || !(this.viewport.clientWidth > 0) || !(this.viewport.clientHeight > 0)) return null;
      const pieces = [], doc = this.view.state.doc;
      doc.descendants((node, position) => {
        if (node.isTextblock) {
          const start = position + 1, end = start + node.content.size;
          if (this.columnFor(start, 1) > column || this.columnFor(end, -1) < column) return false;
          let low = start, high = end;
          while (low < high) { const middle = Math.floor((low + high) / 2); if (this.columnFor(middle, 1) < column) low = middle + 1; else high = middle; }
          const from = low;
          low = from; high = end;
          while (low < high) { const middle = Math.ceil((low + high) / 2); if (this.columnFor(middle, -1) > column) high = middle - 1; else low = middle; }
          if (this.columnFor(from, 1) === column && this.columnFor(low, -1) === column) pieces.push({ from, to: low, text: true });
          return false;
        }
        if (node.isAtom && node.isBlock && node.type.name !== "page_break") {
          const rectangle = this.view.nodeDOM(position)?.getBoundingClientRect();
          if (!rectangle || !Number.isFinite(rectangle.left) || !(rectangle.width > 0 || rectangle.height > 0)) throw new Error("Unmeasured page element");
          const owner = this.columnAtScreenX(rectangle.left);
          if (owner === column) pieces.push({ from: position, to: position + node.nodeSize, text: false });
          return false;
        }
      });
      if (!pieces.length) return null;
      const from = pieces[0].from, to = pieces.at(-1).to;
      let crossesBreak = false;
      doc.nodesBetween(from, to, (node) => { if (node.type.name === "page_break") crossesBreak = true; });
      return crossesBreak ? null : { from, to, textStart: pieces.find((piece) => piece.text)?.from };
    }
    selectCurrentPage() {
      if (!this.view) return false;
      this.pendingFollow = false;
      // Refresh stale layout without ever falling through to the document-wide
      // base keymap when a page is blank or cannot be measured safely.
      try {
        this.measure(false);
        const column = this.activeColumn ?? this.columnFor(this.view.state.selection.head);
        const range = this.pageRange(column);
        if (range) {
          const doc = this.view.state.doc;
          const selection = range.from === range.to ? pm().TextSelection.create(doc, range.from) : new (pm().PageSelection)(doc, range.from, range.to, column);
          this.pendingFollow = false;
          this.view.dispatch(this.view.state.tr.setSelection(selection).setMeta("journalActiveColumn", column));
          return true;
        }
      } catch (_) { /* Unknown geometry must never become a whole-book selection. */ }
      const selection = this.view.state.selection;
      if (!selection.empty) {
        const $anchor = this.view.state.doc.resolve(selection.anchor);
        const column = Number.isInteger(this.activeColumn) ? this.activeColumn : this.page.startPage - 1;
        const collapsed = $anchor.parent.inlineContent ? pm().TextSelection.create(this.view.state.doc, selection.anchor)
          : new (pm().PageSelection)(this.view.state.doc, selection.anchor, selection.anchor, column);
        this.view.dispatch(this.view.state.tr.setSelection(collapsed).setMeta("journalActiveColumn", column));
      }
      return true;
    }
    firstPosition(column) {
      let target = null, last = 1;
      this.view.state.doc.descendants((node, position) => {
        if (!node.isTextblock) return;
        const end = position + 1 + node.content.size;
        last = end;
        if (!target && this.columnFor(end) >= column) target = { start: position + 1, end };
      });
      if (!target) return last;
      let low = target.start, high = target.end;
      while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (this.columnFor(middle) < column) low = middle + 1; else high = middle;
      }
      return low;
    }
    firstAnchor(column) {
      const position = this.firstPosition(column);
      let anchor = pm().captureContentAnchor(this.view.state.doc, position);
      if (this.columnFor(position) > column) {
        this.view.state.doc.descendants((node, pos) => {
          if (!["page_break", "separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"].includes(node.type.name)) return;
          const dom = this.view.nodeDOM(pos), rect = dom?.getBoundingClientRect();
        if (rect && this.columnAtScreenX(rect.left) === column) anchor = { nodeId: node.attrs.id, offset: 0, affinity: "before" };
        });
      }
      return anchor;
    }
    derivedSpreads() {
      const pairs = layout().spreads(this.geometry.columns);
      this.view.state.doc.descendants((node, position) => {
        if (!node.isTextblock) return;
        const title = node.attrs.navigationTitle || (node.type.name === "heading" ? node.textContent.trim().slice(0, 120) : "");
        if (!title) return;
        const first = Math.floor(this.columnFor(position + 1) / 2);
        const last = Math.min(pairs.length - 1, Math.floor(this.columnFor(position + 1 + node.content.size) / 2));
        for (let index = first; index <= last; index++) {
          if (!pairs[index].title || (!pairs[index].explicit && node.attrs.navigationTitle)) Object.assign(pairs[index], { title, explicit: Boolean(node.attrs.navigationTitle) });
        }
      });
      return pairs;
    }
    setNavigationTitle(value) {
      if (!this.editable || !this.view) return false;
      if (!this.canApplyPageBlocks("navigationTitle")) return false;
      const position = this.firstPosition(this.page.startPage - 1);
      const firstColumn = this.columnFor(position), startColumn = this.page.startPage - 1;
      if (firstColumn < startColumn || firstColumn >= startColumn + this.page.visibleColumns) return false;
      const $position = this.view.state.doc.resolve(position), node = $position.parent;
      if (!node.isTextblock || !["paragraph", "heading"].includes(node.type.name) || typeof value !== "string" || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(value) || value.trim().length > 120) return false;
      this.dispatch(pm().closeHistory(this.view.state.tr.setNodeMarkup($position.before(), undefined, { ...node.attrs, navigationTitle: value.trim() || null })));
      this.schedule(false); return true;
    }
    selectVisibleStartIfNeeded(targetColumn = null) {
      const start = this.page.startPage - 1;
      try {
        const column = this.columnFor(this.view.state.selection.head);
        const target = targetColumn ?? (Number.isInteger(this.activeColumn) && this.activeColumn >= start && this.activeColumn < start + this.page.visibleColumns ? this.activeColumn : column >= start && column < start + this.page.visibleColumns ? column : start);
        this.activeColumn = target;
        if (this.view.state.selection.empty && column === target) return true;
        const first = this.firstPosition(target);
        if (this.columnFor(first) !== target) return false;
        const $first = this.view.state.doc.resolve(first);
        const selection = pm().TextSelection.between($first, $first, 1);
        this.view.dispatch(this.view.state.tr.setSelection(selection).setMeta("journalActiveColumn", target));
        return true;
      } catch (_) { return false; /* Zero geometry is not a measured page. */ }
    }
    show(index, select = this.editable, preserveAnchor = false) {
      if (!this.geometry) return;
      if (index !== this.page.index) this.cancelPlacement();
      if (index !== this.page.index) this.pausePlayback();
      this.page = layout().windowAt(index, this.geometry);
      if (!Number.isInteger(this.activeColumn) || this.activeColumn < this.page.startPage - 1 || this.activeColumn >= this.page.endPage) {
        const previousColumn = this.activeColumn;
        this.activeColumn = this.page.startPage - 1;
        if (this.editable && Number.isInteger(previousColumn) && this.activeColumn !== previousColumn) this.leaveActivePage();
      }
      this.view.dom.style.transform = `translateX(${-this.page.shift}px)`;
      try {
        this.anchor = this.firstPosition(this.page.startPage - 1);
        if (!preserveAnchor || pm().resolveContentAnchor(this.view.state.doc, this.readingAnchor) === null) this.readingAnchor = this.firstAnchor(this.page.startPage - 1);
        this.onAnchor(this.readingAnchor);
        const pairs = this.derivedSpreads(), spreadIndex = Math.floor((this.page.startPage - 1) / 2);
        const $first = this.view.state.doc.resolve(this.anchor);
        const firstColumn = this.columnFor(this.anchor), startColumn = this.page.startPage - 1;
        const visibleText = firstColumn >= startColumn && firstColumn < startColumn + this.page.visibleColumns;
        Object.assign(this.page, { journalId: this.document.journalId, spreads: pairs, spreadIndex, titleNodeId: visibleText ? $first.parent.attrs.id : null, navigationTitle: visibleText ? $first.parent.attrs.navigationTitle || "" : "" });
      } catch (_) { /* Layout is not available in unmeasured DOM environments. */ }
      if (select && this.selectVisibleStartIfNeeded()) this.view.focus();
      this.onLayout({ ...this.page });
      this.projectMedia(); this.notify();
    }
    turn(delta) { this.pendingFollow = false; this.show(this.page.index + delta); }
    goSpread(index) { this.pendingFollow = false; this.show(Math.floor(index * 2 / this.page.visibleColumns)); }
    selectPage(side) {
      this.pendingFollow = false;
      const column = Math.floor((this.page.startPage - 1) / 2) * 2 + (side === "right" ? 1 : 0);
      if (!this.geometry || column >= this.geometry.columns) return;
      if (this.editable && Number.isInteger(this.activeColumn) && this.activeColumn !== column) this.leaveActivePage();
      this.activeColumn = column;
      this.show(Math.floor(column / this.page.visibleColumns));
      if (this.editable && this.selectVisibleStartIfNeeded(column)) this.view.focus();
    }
    settleComposition() {
      if (!this.view) return;
      if (this.view.composing) {
        this.compositionTimer = root.setTimeout(() => this.settleComposition(), 20);
        return;
      }
      this.compositionTimer = null;
      this.schedule(this.pendingFollow);
    }
    schedule(follow) {
      this.pendingFollow ||= Boolean(follow);
      if (this.frame !== null) return;
      this.frame = root.requestAnimationFrame(() => {
        this.frame = null;
        if (!this.view) return;
        if (this.composing || this.view.composing) return; // compositionend consumes pendingFollow.
        const shouldFollow = this.pendingFollow; this.pendingFollow = false;
        this.measure(shouldFollow && this.editable);
      });
    }
    measure(follow = false) {
      if (!this.view) return;
      this.cancelPlacement();
      if (!(this.viewport.clientWidth > 0) || !(this.viewport.clientHeight > 0)) return;
      const style = root.getComputedStyle(this.viewport);
      // Computed pixels retain fractional column sizes without including zoom.
      const width = style.width.endsWith("px") ? parseFloat(style.width) : this.viewport.clientWidth;
      const height = style.height.endsWith("px") ? parseFloat(style.height) : this.viewport.clientHeight;
      if (!(width > 0) || !(height > 0)) return;
      const columns = this.isSinglePage?.() ? 1 : 2;
      const gap = parseFloat(this.stage.style.getPropertyValue("--journal-content-gap")) || (columns === 1 ? 16 : this.stage.clientWidth * .07);
      this.view.dom.style.setProperty("--journal-image-block-height", `${Math.max(48, Math.min(220, height * .72))}px`);
      this.view.dom.style.columnCount = String(columns);
      this.view.dom.style.columnGap = `${gap}px`;
      const geometry = layout().measure(width, gap, columns, this.view.dom.scrollWidth);
      if (!geometry) return;
      this.geometry = geometry;
      let column = (this.page.startPage || 1) - 1;
      try {
        const position = follow ? this.view.state.selection.head : pm().resolveContentAnchor(this.view.state.doc, this.readingAnchor) ?? this.anchor;
        const anchored = this.readingAnchor && !follow ? this.view.state.doc.nodeAt(Math.max(0, position)) : null;
        if (["page_break", "separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"].includes(anchored?.type.name) && this.readingAnchor.affinity === "before") {
          const rect = this.view.nodeDOM(position)?.getBoundingClientRect();
          column = rect ? this.columnAtScreenX(rect.left, geometry.stride) : this.columnFor(position);
        } else column = this.columnFor(position);
      } catch (_) {}
      this.show(Math.floor(column / columns), false, !follow);
    }
    destroy() {
      this.destroyed = true;
      this.placementController.destroy();
      this.recorder.destroy();
      if (this.compositionTimer) root.clearTimeout(this.compositionTimer);
      if (this.frame !== null) root.cancelAnimationFrame(this.frame);
      this.observer?.disconnect();
      if (!this.observer) root.removeEventListener("resize", this.resize);
      root.document.fonts?.removeEventListener("loadingdone", this.resize);
      this.view?.destroy(); this.view = null;
      this.layer.remove();
    }
  }
  root.MentorJournalRichEditor = JournalRichEditor;
})(window);
