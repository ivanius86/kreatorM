(function (root) {
  "use strict";
  const namespace = root.MentorJournalData = root.MentorJournalData || {};
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const isId = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9._:-]{0,159}$/i.test(value);
  const isDate = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
  const RICH_FONTS = Object.freeze(["Georgia", "Times New Roman", "Arial", "Verdana", "Inter"]);
  const RICH_ALIGNMENT = Object.freeze(["left", "center", "right", "justify"]);
  function fail(code, message) {
    const error = new Error(message);
    error.code = code;
    throw error;
  }
  function requireValue(condition, message) {
    if (!condition) fail("JOURNAL_DATA_INVALID", message);
  }
  function validateJson(value, ancestors = new Set()) {
    if (value === null || typeof value === "string" || typeof value === "boolean") return;
    if (typeof value === "number" && Number.isFinite(value)) return;
    requireValue(typeof value === "object" && !ancestors.has(value), "Journal data must contain finite, acyclic JSON values.");
    const prototype = Object.getPrototypeOf(value);
    requireValue(Array.isArray(value) || (Object.prototype.toString.call(value) === "[object Object]" && (prototype === null || Object.getPrototypeOf(prototype) === null)), "Journal documents cannot embed binary or runtime objects.");
    ancestors.add(value);
    Object.entries(value).forEach(([key, item]) => {
      requireValue(!["__proto__", "constructor", "prototype"].includes(key), "Unsafe Journal data property.");
      validateJson(item, ancestors);
    });
    ancestors.delete(value);
  }
  function validateReadingAnchor(anchor) {
    onlyKeys(anchor, ["nodeId", "offset", "affinity"], "Reading anchor");
    requireValue(isId(anchor.nodeId) && Number.isSafeInteger(anchor.offset) && anchor.offset >= 0 && ["before", "after"].includes(anchor.affinity), "Reading anchor is invalid.");
    return anchor;
  }
  function validateJournal(journal) {
    validateJson(journal);
    requireValue(isObject(journal) && isId(journal.id) && journal.schemaVersion === 1, "Journal identity or version is invalid.");
    requireValue(typeof journal.title === "string" && Boolean(journal.title.trim()), "Journal title is required.");
    requireValue(journal.description === undefined || typeof journal.description === "string", "Journal description must be text.");
    requireValue(journal.categoryId === null || journal.categoryId === undefined || isId(journal.categoryId), "Journal category is invalid.");
    requireValue(isObject(journal.coverConfig) && isDate(journal.createdAt) && isDate(journal.updatedAt), "Journal presentation or dates are invalid.");
    if (journal.presentation?.readingAnchor !== undefined && journal.presentation.readingAnchor !== null) validateReadingAnchor(journal.presentation.readingAnchor);
    return journal;
  }
  function onlyKeys(value, keys, label) {
    requireValue(isObject(value) && Object.keys(value).every((key) => keys.includes(key)), `${label} contains unsupported properties.`);
  }
  function validateRichFlow(flow) {
    const nodes = new Map();
    const inline = new Set(["text", "hard_break"]);
    const blocks = new Set(["paragraph", "heading", "blockquote", "bullet_list", "ordered_list", "page_break", "separator", "journal_image", "journal_symbol", "journal_audio", "journal_video", "journal_attachment"]);
    function mark(value) {
      onlyKeys(value, ["type", "attrs"], "Rich mark");
      requireValue(["strong", "em", "underline", "textStyle"].includes(value.type), "Unsupported rich mark.");
      if (value.type !== "textStyle") {
        requireValue(value.attrs === undefined || (isObject(value.attrs) && !Object.keys(value.attrs).length), "This mark has no attributes.");
        return;
      }
      onlyKeys(value.attrs, ["fontFamily", "fontSize", "color"], "Text style");
      const { fontFamily, fontSize, color } = value.attrs;
      requireValue(fontFamily == null || RICH_FONTS.includes(fontFamily), "Unsupported font family.");
      requireValue(fontSize == null || (Number.isInteger(fontSize) && fontSize >= 12 && fontSize <= 36), "Unsupported font size.");
      requireValue(color == null || (typeof color === "string" && /^#[a-f0-9]{6}$/i.test(color)), "Unsupported text color.");
    }
    function visit(node, parentType) {
      onlyKeys(node, ["type", "attrs", "content", "marks", "text"], "Rich node");
      const type = node.type;
      requireValue(inline.has(type) || blocks.has(type) || type === "list_item", "Unsupported rich node type.");
      if (parentType === "paragraph" || parentType === "heading") requireValue(inline.has(type), "Text blocks only accept inline content.");
      else if (parentType === "bullet_list" || parentType === "ordered_list") requireValue(type === "list_item", "Lists only accept list items.");
      else requireValue(blocks.has(type), "This container only accepts blocks.");
      if (type === "text") {
        requireValue(typeof node.text === "string" && node.text.length > 0 && node.attrs === undefined && node.content === undefined, "Rich text nodes must contain text only.");
      } else {
        const allowed = ["id"];
        if (type === "paragraph" || type === "heading") allowed.push("align", "navigationTitle");
        if (type === "heading") allowed.push("level");
        if (type === "ordered_list") allowed.push("order");
        if (type === "hard_break") allowed.push("lineEnding");
        if (type === "journal_image") allowed.push("mediaId", "caption", "intrinsicWidth", "intrinsicHeight", "frameKey");
        if (type === "journal_symbol") allowed.push("symbolKey");
        if (type === "journal_audio" || type === "journal_video") allowed.push("mediaId", "caption", "duration", "durationEstimated");
        if (type === "journal_video") allowed.push("intrinsicWidth", "intrinsicHeight");
        if (type === "journal_attachment") allowed.push("mediaId", "filename", "byteSize", "mimeType");
        if (["journal_image", "journal_symbol", "journal_audio", "journal_video"].includes(type)) allowed.push("placement");
        onlyKeys(node.attrs, allowed, "Rich node attributes");
        requireValue(isId(node.attrs.id) && !nodes.has(node.attrs.id), "Rich nodes require globally unique stable IDs.");
        requireValue(node.text === undefined, "Block nodes cannot embed legacy text fields.");
        if (type === "paragraph" || type === "heading") requireValue(RICH_ALIGNMENT.includes(node.attrs.align), "Unsupported block alignment.");
        if (type === "paragraph" || type === "heading") requireValue(node.attrs.navigationTitle == null || (typeof node.attrs.navigationTitle === "string" && node.attrs.navigationTitle.length <= 120 && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(node.attrs.navigationTitle)), "Invalid section navigation title.");
        if (type === "heading") requireValue(Number.isInteger(node.attrs.level) && node.attrs.level >= 1 && node.attrs.level <= 6, "Unsupported heading level.");
        if (type === "ordered_list") requireValue(Number.isSafeInteger(node.attrs.order) && node.attrs.order >= 1 && node.attrs.order <= 1000000, "Invalid ordered list start.");
        if (type === "hard_break") requireValue(["\n", "\r\n", "\r"].includes(node.attrs.lineEnding), "Invalid line ending.");
        if (type === "journal_image") {
          requireValue(Boolean(namespace.MediaPolicy), "Image policy is unavailable.");
          namespace.MediaPolicy.validateImageAttributes(node.attrs);
        }
        if (type === "journal_symbol") requireValue(Boolean(namespace.MediaPolicy) && Object.hasOwn(namespace.MediaPolicy.SYMBOLS, node.attrs.symbolKey), "Unknown journal symbol.");
        if (["journal_image", "journal_symbol", "journal_audio", "journal_video"].includes(type) && node.attrs.placement != null) {
          requireValue(Boolean(namespace.Placement), "Placement validation is unavailable.");
          namespace.Placement.validate(node.attrs.placement);
          requireValue(type === "journal_image" || (!node.attrs.placement.allowOverflow && !node.attrs.placement.reserveFlow), "Only photos can use photo placement options.");
        }
        if (type === "journal_audio" || type === "journal_video") {
          requireValue(Boolean(namespace.AVPolicy), "Audio/video policy is unavailable.");
          namespace.AVPolicy.validateAttributes(type === "journal_audio" ? "audio" : "video", node.attrs);
        }
        if (type === "journal_attachment") {
          requireValue(Boolean(namespace.AttachmentPolicy), "Attachment policy is unavailable.");
          namespace.AttachmentPolicy.validateAttributes(node.attrs);
        }
        nodes.set(node.attrs.id, node);
      }
      if (node.marks !== undefined) {
        requireValue(inline.has(type) && Array.isArray(node.marks), "Only inline nodes support marks.");
        const seen = new Set();
        node.marks.forEach((value) => { mark(value); requireValue(!seen.has(value.type), "Duplicate rich mark."); seen.add(value.type); });
      }
      if (type === "text" || type === "hard_break" || type === "page_break" || type === "separator" || type === "journal_image" || type === "journal_symbol" || type === "journal_audio" || type === "journal_video" || type === "journal_attachment") {
        requireValue(node.content === undefined, "Inline leaf nodes cannot contain children.");
        return;
      }
      requireValue(node.content === undefined || Array.isArray(node.content), "Rich content must be an array.");
      const content = node.content || [];
      if (["blockquote", "bullet_list", "ordered_list", "list_item"].includes(type)) requireValue(content.length > 0, "Rich containers cannot be empty.");
      if (type === "list_item") requireValue(content[0]?.type === "paragraph", "List items must begin with a paragraph.");
      content.forEach((child) => visit(child, type));
    }
    requireValue(Array.isArray(flow) && flow.length > 0, "Rich flow requires at least one block.");
    flow.forEach((node) => visit(node, "doc"));
    return nodes;
  }
  function richInlineText(node) {
    if (node.type === "text") return node.text;
    if (node.type === "hard_break") return node.attrs.lineEnding;
    return (node.content || []).map(richInlineText).join("");
  }
  function validateLegacyCapture(capture, document) {
    onlyKeys(capture, ["version", "documentId", "journalId", "sourceRevision", "leftRaw", "rightRaw", "nodeIds", "continuous"], "Legacy capture");
    requireValue(capture.version === 1 && capture.documentId === document.id && capture.journalId === document.journalId, "Legacy capture identity is invalid.");
    requireValue(Number.isSafeInteger(capture.sourceRevision) && capture.sourceRevision >= 0 && typeof capture.leftRaw === "string" && typeof capture.rightRaw === "string", "Legacy capture text or revision is invalid.");
    requireValue(Array.isArray(capture.nodeIds) && capture.nodeIds.every(isId) && new Set(capture.nodeIds).size === capture.nodeIds.length, "Legacy capture IDs are invalid.");
    requireValue(typeof capture.continuous === "boolean", "Legacy fragment boundary must be explicit.");
  }
  function assertLegacyCaptureUnchanged(previous, next) {
    if (previous.schemaVersion === 2) requireValue(next.schemaVersion === 2, "Rich documents cannot be downgraded to prototype text.");
    if (previous.schemaVersion === 1 && next.schemaVersion === 2) {
      const source = previous.prototypeText;
      const expected = {
        version: 1, documentId: previous.id, journalId: previous.journalId, sourceRevision: previous.revision,
        leftRaw: source ? source.leftRaw : previous.flow.map((node) => node.text).join("\n"),
        rightRaw: source ? source.rightRaw : "",
        nodeIds: source ? [...source.nodeIds] : previous.flow.map((node) => node.id), continuous: Boolean(source)
      };
      requireValue(JSON.stringify(expected) === JSON.stringify(next.legacyCapture), "Legacy conversion must retain the exact original text.");
    }
    const before = previous.schemaVersion === 2 ? previous.legacyCapture : undefined;
    if (before !== undefined) requireValue(JSON.stringify(before) === JSON.stringify(next.legacyCapture), "Original legacy capture is read-only provenance.");
  }
  function validateDocument(document, journalId) {
    validateJson(document);
    requireValue(isObject(document) && isId(document.id) && isId(document.journalId) && [1, 2].includes(document.schemaVersion), "Journal document identity or version is invalid.");
    if (journalId !== undefined && document.journalId !== journalId) fail("JOURNAL_OWNERSHIP_MISMATCH", "Document belongs to another journal.");
    requireValue(Number.isSafeInteger(document.revision) && document.revision >= 0, "Document revision is invalid.");
    requireValue(isDate(document.createdAt) && isDate(document.updatedAt), "Document dates are invalid.");
    requireValue(Array.isArray(document.flow) && Array.isArray(document.positionedObjects), "Document flow and objects are required.");
    const nodes = new Map();
    if (document.schemaVersion === 2) {
      onlyKeys(document, ["id", "journalId", "schemaVersion", "revision", "flow", "positionedObjects", "createdAt", "updatedAt", "legacyCapture"], "Rich document");
      validateRichFlow(document.flow).forEach((node, id) => nodes.set(id, { ...node, text: ["paragraph", "heading"].includes(node.type) ? richInlineText(node) : "" }));
      if (document.legacyCapture !== undefined) validateLegacyCapture(document.legacyCapture, document);
    } else document.flow.forEach((node) => {
      requireValue(isObject(node) && isId(node.id) && !nodes.has(node.id), "Flow nodes need unique identities.");
      requireValue(["paragraph", "pageBreak"].includes(node.type), "Unsupported flow node type.");
      if (node.type === "paragraph") {
        requireValue(typeof node.text === "string", "Paragraph text is required.");
        requireValue(node.marks === undefined || Array.isArray(node.marks), "Paragraph marks must be an array.");
        requireValue(node.attributes === undefined || isObject(node.attributes), "Paragraph attributes must be an object.");
      }
      nodes.set(node.id, node);
    });
    const objects = new Set();
    document.positionedObjects.forEach((object) => {
      if (document.schemaVersion === 2) {
        onlyKeys(object, ["id", "journalId", "type", "mediaId", "anchor", "layoutMode", "rect", "zIndex", "locked", "aspectRatioLocked"], "Positioned object");
        onlyKeys(object.anchor, ["nodeId", "offset", "affinity"], "Object anchor");
        onlyKeys(object.rect, ["x", "y", "width", "height"], "Object rect");
      }
      requireValue(isObject(object) && isId(object.id) && !objects.has(object.id), "Positioned objects need unique identities.");
      if (object.journalId !== document.journalId) fail("JOURNAL_OWNERSHIP_MISMATCH", "Object belongs to another journal.");
      requireValue(["image", "audio", "video", "drawing"].includes(object.type) && isId(object.mediaId), "Object type or media reference is invalid.");
      const node = nodes.get(object.anchor?.nodeId);
      requireValue(node && Number.isSafeInteger(object.anchor.offset) && object.anchor.offset >= 0 && object.anchor.offset <= (node.text || "").length, "Object anchor is invalid.");
      requireValue(["before", "after"].includes(object.anchor.affinity), "Object anchor affinity is invalid.");
      requireValue(["free", "inline"].includes(object.layoutMode), "Object layout mode is invalid.");
      const rect = object.rect;
      requireValue(isObject(rect) && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 && rect.x + rect.width <= 1 && rect.y + rect.height <= 1, "Object rect must fit normalized logical page bounds.");
      requireValue(Number.isSafeInteger(object.zIndex) && typeof object.locked === "boolean" && typeof object.aspectRatioLocked === "boolean", "Object presentation flags are invalid.");
      objects.add(object.id);
    });
    if (document.prototypeText !== undefined) {
      const capture = document.prototypeText;
      requireValue(isObject(capture) && capture.version === 1 && typeof capture.leftRaw === "string" && typeof capture.rightRaw === "string", "Prototype text capture is invalid.");
      requireValue(Array.isArray(capture.nodeIds) && capture.nodeIds.length === 2 && capture.nodeIds[0] !== capture.nodeIds[1], "Prototype text mapping is invalid.");
      capture.nodeIds.forEach((id, index) => {
        const node = nodes.get(id);
        requireValue(node?.type === "paragraph" && node.text === (index === 0 ? capture.leftRaw : capture.rightRaw), "Prototype capture must match canonical text.");
      });
    }
    return document;
  }
  function validateStores(stores) {
    requireValue(Array.isArray(stores.journals) && Array.isArray(stores.journalDocuments), "Journal collections are required.");
    const journals = new Map();
    stores.journals.forEach((journal) => {
      validateJournal(journal);
      requireValue(!journals.has(journal.id), "Duplicate journal identity.");
      journals.set(journal.id, journal);
    });
    const owners = new Set(), ids = new Set();
    stores.journalDocuments.forEach((document) => {
      validateDocument(document);
      requireValue(journals.has(document.journalId) && !owners.has(document.journalId) && !ids.has(document.id), "Orphan or duplicate Journal document.");
      owners.add(document.journalId); ids.add(document.id);
      mediaReferences(document).forEach((reference) => {
        const records = (stores.media || []).filter((record) => record.id === reference.mediaId);
        requireValue(records.length === 1, "Image requires one stored media record.");
        const media = records[0];
        validateMediaRecord(media);
        requireValue(media.journalId === document.journalId && media.kind === reference.kind, "Media owner or kind does not match its document.");
        if (["image", "video"].includes(reference.kind)) requireValue(media.width === reference.intrinsicWidth && media.height === reference.intrinsicHeight, "Media dimensions do not match its document.");
        if (["audio", "video"].includes(reference.kind)) requireValue(media.duration === reference.duration && (media.durationEstimated ?? false) === reference.durationEstimated, "Media duration does not match its document.");
        if (reference.kind === "attachment") requireValue(media.filename === reference.filename && media.mimeType === reference.mimeType && media.byteSize === reference.byteSize, "Attachment metadata does not match its document.");
      });
      document.positionedObjects.forEach((object) => {
        const media = (stores.media || []).find((record) => record.id === object.mediaId);
        requireValue(media?.entityType === "journal" && media.entityId === document.journalId && (media.journalId === undefined || media.journalId === document.journalId), "Journal media ownership is invalid.");
      });
    });
    requireValue(owners.size === journals.size, "Every journal requires one document.");
    return true;
  }
  function validateMediaRecord(record) {
    if (record?.kind === "attachment") {
      requireValue(Boolean(namespace.AttachmentPolicy), "Attachment policy is unavailable.");
      return namespace.AttachmentPolicy.validateRecord(record);
    }
    if (record?.kind === "image") {
      requireValue(Boolean(namespace.MediaPolicy), "Image policy is unavailable.");
      return namespace.MediaPolicy.validateRecord(record);
    }
    requireValue(Boolean(namespace.AVPolicy), "Audio/video policy is unavailable.");
    return namespace.AVPolicy.validateRecord(record);
  }
  function mediaReferences(document) {
    const result = [];
    function visit(nodes) {
      (nodes || []).forEach((node) => {
        if (["journal_image", "journal_audio", "journal_video", "journal_attachment"].includes(node.type)) {
          const kind = node.type.slice("journal_".length);
          result.push({ nodeId: node.attrs.id, mediaId: node.attrs.mediaId, kind,
            ...(["image", "video"].includes(kind) ? { intrinsicWidth: node.attrs.intrinsicWidth, intrinsicHeight: node.attrs.intrinsicHeight } : {}),
            ...(["audio", "video"].includes(kind) ? { duration: node.attrs.duration, durationEstimated: node.attrs.durationEstimated ?? false } : {}),
            ...(kind === "attachment" ? { filename: node.attrs.filename, byteSize: node.attrs.byteSize, mimeType: node.attrs.mimeType } : {}) });
        }
        visit(node.content);
      });
    }
    if (document.schemaVersion === 2) visit(document.flow);
    return result;
  }
  function imageReferences(document) {
    return mediaReferences(document).filter((reference) => reference.kind === "image").map(({ kind, ...reference }) => reference);
  }
  function createDocument(journalId, options = {}) {
    const timestamp = options.now || new Date().toISOString();
    const document = {
      id: options.id || `document:${journalId}`,
      journalId,
      schemaVersion: 1,
      revision: 0,
      flow: [],
      positionedObjects: [],
      createdAt: timestamp,
      updatedAt: timestamp
    };
    validateDocument(document, journalId);
    return document;
  }
  function withPrototypeText(document, values) {
    validateDocument(document);
    if (document.schemaVersion !== 1) fail("JOURNAL_PROJECTION_UNAVAILABLE", "Rich content cannot be projected into the prototype fields.");
    requireValue(typeof values?.leftRaw === "string" && typeof values?.rightRaw === "string", "Both original text values are required.");
    const next = clone(document);
    if (!next.prototypeText && next.flow.length) fail("JOURNAL_PROJECTION_UNAVAILABLE", "Existing canonical content requires an explicit editor adapter.");
    if (next.prototypeText) assertPrototypeProjection(next);
    if (next.positionedObjects.length) fail("JOURNAL_PROJECTION_UNAVAILABLE", "Positioned content requires an explicit editor adapter.");
    const ids = next.prototypeText?.nodeIds || [`${next.id}:text-a`, `${next.id}:text-b`];
    if (!next.prototypeText) next.flow = ids.map((id) => ({ id, type: "paragraph", text: "", marks: [] }));
    next.flow.find((node) => node.id === ids[0]).text = values.leftRaw;
    next.flow.find((node) => node.id === ids[1]).text = values.rightRaw;
    next.prototypeText = { version: 1, leftRaw: values.leftRaw, rightRaw: values.rightRaw, nodeIds: ids };
    validateDocument(next);
    return next;
  }
  function assertPrototypeProjection(document) {
    const ids = document.prototypeText.nodeIds;
    if (document.positionedObjects.length || document.flow.length !== 2 ||
        document.flow.some((node, index) => node.id !== ids[index])) {
      fail("JOURNAL_PROJECTION_UNAVAILABLE", "Canonical content is not fully represented by the prototype editor.");
    }
  }
  function toPrototypeText(document) {
    validateDocument(document);
    if (document.schemaVersion !== 1) fail("JOURNAL_PROJECTION_UNAVAILABLE", "Rich content cannot be projected into the prototype fields.");
    if (document.prototypeText) {
      assertPrototypeProjection(document);
      return { leftRaw: document.prototypeText.leftRaw, rightRaw: document.prototypeText.rightRaw };
    }
    if (!document.flow.length && !document.positionedObjects.length) return { leftRaw: "", rightRaw: "" };
    fail("JOURNAL_PROJECTION_UNAVAILABLE", "Existing canonical content requires an explicit editor adapter.");
  }
  namespace.Model = Object.freeze({ createDocument, withPrototypeText, toPrototypeText, validateJournal, validateReadingAnchor, validateDocument, validateStores, validateRichFlow, assertLegacyCaptureUnchanged, richInlineText, imageReferences, mediaReferences, validateMediaRecord, RICH_FONTS, RICH_ALIGNMENT });
})(typeof window !== "undefined" ? window : globalThis);
