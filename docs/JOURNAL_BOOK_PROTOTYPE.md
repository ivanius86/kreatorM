# Journal — multimedia MVP, final code QA 2026-11-19

The book is available in **Dnevnik / Journal**. The multimedia MVP combines the
existing book artwork with rich writing, page navigation, images/symbols,
audio/video, drawing-to-PNG, PDF/TXT attachments, manual placement/layers/locks,
autosave, explicit recovery and complete ZIP backup. Closed, Reading and Editor
use one stable editor. The previous static Journal form remains removed.

See [Phase 2 report](JOURNAL_MULTIMEDIA_PHASE_2.md) for storage, safety,
and [Phase 3 report](JOURNAL_MULTIMEDIA_PHASE_3.md) for view modes.
The [final Phase 14 report](JOURNAL_MULTIMEDIA_PHASE_14.md) contains the technical
map, test matrix, exact code results, remaining limits and final manual plan.
Earlier phase reports describe historical implementation and acceptance steps.
Code QA is complete for Journal; physical/browser acceptance remains with the
user. The separate Research suite has nine failing tests, recorded in that report.

## Current behavior

Footer removal (2026-11-25): the normal bottom controls are hidden and inert in
every mode, including Open/Close, Edit/Done, Stop and Download text. Existing
compatibility handlers remain internal. Open by clicking the closed book, close
with the right clasp, and enter/exit editing with the pen. Pages navigation is
unchanged. Focus uses the stage during transitions, then the visible cover or
pen; it never returns to a hidden footer control. Retry actions are separate
and appear only for image-loading/save problems.

Verification: **34/34 transition, persistence, cover-tool and UI-polish checks
passed**, including hidden/inert footer, Pages visibility, focus return and
saved text. Syntax checks passed. Mini manual plan: refresh, open via the book,
edit via the pen, browse Pages and close via the clasp; confirm no bottom button
row appears. Changed files: `js/journal/prototype/book-prototype.js`,
`index.html`, `lazyLoader.js`, `tests/journal/book-transition-ui.test.js`,
`book-persistence-ui.test.js` and this document.

Book clasp close control (2026-11-25): a transparent native button follows the
gold leather clasp on the right of the open artwork. Hover or keyboard focus
shows a gentle gold glow around the clasp and a small localized "Close book"
tooltip. Clicking uses the existing main close path: pause media, preserve/flush
the draft, reset tools and run the quick soft closing transition. The control
is hidden during transitions, when closed, or if the open artwork is unavailable.
The bottom control is now hidden. Reduced motion keeps a static
highlight instead of a pulse.

Visual follow-up: removed the clasp border/focus outline and strengthened the
soft outer/inset golden glow. Hover and keyboard focus keep the same highlight
and tooltip. Changed files: `js/journal/prototype/book-prototype.css`,
`index.html` (CSS version) and this document. This is a CSS-only adjustment;
manual check: refresh and hover the clasp to verify stronger glow without a line.

Verification: **28/28 transition, persistence and pen/cover checks passed**,
including clasp activation, SR/EN labels, hidden states, saved text and stable
editor DOM. Syntax checks passed; physical hover/position testing remains with
the user. Mini manual plan: refresh, open the book, hover the right clasp for
"Zatvori knjigu", click it in Reading and Edit, then reopen and compare text.
Files changed: `js/journal/prototype/book-prototype.js`, `book-prototype.css`,
`index.html`, `lazyLoader.js`, `tests/journal/book-transition-ui.test.js` and
this document.

Two-image book transition update (2026-11-25): only closed/open artwork is
loaded. A 200ms continuous blend with soft timing replaces the middle-frame
switch and blur. Closing now animates too; the previous instant-close behavior
is superseded. The pen's separate subtle motion is unchanged.

Code verification: **60/60 focused tests passed** across animation, transition
painting/fallback, persistence, cover tools, spreads, UI polish and final
integration. Syntax checks passed. Paint tests verify both alpha endpoints,
reversal, stable editor DOM and saved text; they do not judge visual smoothness.
The browser-check script's expectations were updated but it was not run.

Mini manual plan: refresh, open/close several times, reverse direction midway,
and check the soft start/finish with no middle image or blur. Write a short
entry, close, reopen and reload to compare. Check sidebar/window resizing and
the operating system's reduced-motion setting.

Files changed for this transition: `js/journal/prototype/book-animation.js`,
`book-prototype.js`, `book-prototype.css`, `index.html`, `lazyLoader.js`,
`tests/journal/book-animation.test.js`, `book-transition-ui.test.js`,
`final-integration.test.js`, `browser-check.js` and this document.

Content follow-up: the opening width settles in the first 120ms, then text and
all image/positioned-media layers appear together in the final 60ms. This avoids
showing line/column reflow as the book changes width. On closing, content fades
first, before width contraction begins; both finish within the 200ms transition.
The same mounted surface is measurable during the transition, so pagination can
prepare early. It remains inert/read-only until fully open; controls and editing
still follow the existing view state. Closed content is hidden with zero opacity.
Mobile reserves the below-book content space for the duration of both directions.
No content copies, extra timers or document changes are introduced.

Verification for this timing follow-up: **34/34 transition, persistence and spread
checks passed**, including phased content opacity, disabled interaction,
stable DOM and saved text after close. Syntax checks passed. Manual check:
refresh and open a populated book; text/photos should appear as a whole without
visible letter reflow, then disappear before contraction. Check a quick reversal
and a narrow viewport. Physical/browser verification remains with the user.
Changed files: `js/journal/prototype/book-prototype.js`, `book-prototype.css`,
`index.html`, `lazyLoader.js`, `tests/journal/book-transition-ui.test.js` and
this document.

Pen and additional cover update (2026-11-25): the pen appears only with the
fully open book, in Reading and Editor. Clicking it enters Editor, moves it left
and reveals the extended cover behind the book's left edge. Clicking again or
pressing Escape outside text controls/panels folds it and uses the existing
save-before-Reading exit. Save failure keeps the draft and reopens the controls.
Main close and module exit reset the accessory; save and language changes keep
it open. Manual Done folds it after a successful exit. The accessory itself
introduces no document fields or storage schema changes.
The existing reduced-motion rule covers this transition. Left movement is
limited by the available space beside the sidebar without moving the book.

The current artwork uses `Ornate Extended Leather Cover Panel.png` from
`Downloads/Olovka`, copied unchanged as `extended-leather-cover-panel.png`.
The earlier plaque is no longer displayed. The resting pen is 10 px farther
right; when expanded it is centered vertically on the cover's left edge,
with clearance for its half-width beside the sidebar. The follow-up passed
20/20 focused pen, spread and integration tests.

Motion correction: pen and cover slide horizontally together; the cover stays
flat. Only the pen has a small lift (up to 3px) and tilt (up to 1.5 degrees).
Opening takes 620ms with gradual acceleration.
Closing takes 900ms, with most travel early and a slower final tuck. The curve
controls the slide's timing; save/locale updates do not restart the transition.
Reduced motion still disables all movement. The cover extends to its full width
with 8px tucked behind the book, limited only by sidebar clearance. Focused pen
and spread checks passed 18/18 after this correction. Manual check: toggle both
ways and confirm they travel together, then check the extended cover at desktop
and narrow widths. Also check the flat cover, subtle pen tilt, slow final close and
rapid reversal. After limiting the tilt to the pen, 3/3 focused accessory tests
and JavaScript syntax checks passed; physical animation remains a manual check. It changes
`js/journal/prototype/book-prototype.css`, `book-prototype.js`, `index.html`,
`lazyLoader.js` and this document.

Both current PNGs were copied unchanged from `Downloads/Olovka`; SVG viewBoxes remove
their transparent margins for display. The cover sits behind the book canvas,
while the pen remains a keyboard-accessible button above it.

Cover content tools: the nine symbols from `Ornate Golden Vintage Icon
Collection.png` now sit inside the extended cover. Each SVG viewport crops one
symbol using its alpha bounds; the shared PNG is copied unchanged. Four rows
contain two icons each (heading/photo, audio/video, symbols/quote,
drawing/attachment), with a centered full-row separator beneath. The grid scales
with the cover and travels behind the book with it. Each is a native button
using the same `JournalEditorShell.openTool` path as the existing + chooser.
Photo opens the native file picker synchronously; other icons open the existing
tool context and keep its Apply/Insert behavior. Pointerdown preserves the
editor selection, and closing a context returns keyboard focus to its icon.
Collapsed or pending-exit controls are disabled/inert and hidden from assistive
technology. Existing SR/EN keys supply button labels and small above-icon
tooltips. Hover adds a short gentle shake and golden highlight, with
reduced-motion support. Keyboard focus keeps a separate outline. Escape/close
dismisses the returned icon's feedback even if the pointer is still over it;
fresh pointer entry restores normal hover behavior. Focus alone cannot pin a
tooltip or highlight. No duplicate forms, import paths or storage are added.
The returned icon's outline is also suppressed after Escape/close; a fresh
keyboard navigation focus keeps the normal visible outline. This small follow-up
changes `js/journal/prototype/book-prototype.css`, `index.html`,
`tests/journal/pen-cover-ui.test.js` and this document. All 9 focused accessory
checks passed, including computed outline/shadow suppression after Escape.

Exit completion is guarded by the pen intent, main book state and active module:
a late failed save cannot reopen a cover after a newer close/reopen. Reopening
the pen during a pending exit keeps the newer Editor intent.

Code checks for the connected tools: 97 distinct checks passed across pen,
persistence, UI polish, spreads, elements, final integration, images, AV and
creative UI tests (including 8 focused accessory tests). JavaScript syntax
checks passed. Physical/browser testing remains with the user.

Mini manual plan: refresh, open the book and click the pen; check that Edit tools
appear. Hover each icon for its localized tooltip, glow and slight shake; test
all nine tools and the direct photo picker. Write text, close the pen, wait for
save, reload and compare. Check quick close/reopen, keyboard Escape/Tab, and
tooltip visibility at narrow widths where the main book overlaps the cover.

Files changed for this connection: `js/journal/prototype/book-prototype.js`,
`book-prototype.css`, `js/journal/services/journal-editor-shell.js`, `index.html`,
`lazyLoader.js`, `tests/journal/pen-cover-ui.test.js` and this document.

Tooltip follow-up: 15/15 focused accessory/UI-polish checks passed, including
Escape feedback dismissal, pointer leave/re-entry, preserved keyboard focus,
locale updates and reopening the tool. Manual check: open any cover tool,
press Escape, then move out and back over the icon; the label should disappear
on dismissal and appear only on a fresh hover. The changed-file list above
also applies to this follow-up.

Earlier verification: **42/42 focused code tests passed** (pen cover, spread navigation,
UI polish, persistence and final integration); JavaScript syntax checks passed
and both copied assets match their original SHA-256 hashes. Physical/browser
appearance and animation remain for the user to check.

Mini manual plan: refresh, confirm no pen beside the closed book, open it, click
the pen and check that the plaque emerges from behind the left edge. Click again
and test Escape; repeat in Edit. Collapse/expand the sidebar and narrow the
window to check clearance. Write, save, reload and confirm the text remains.

Files changed for this update:
- `assets/journal/accessories/golden-lotus-fountain-pen.png` and
  `assets/journal/accessories/extended-leather-cover-panel.png`: current artwork.
- `js/journal/prototype/book-prototype.js` and `book-prototype.css`: accessory
  markup, independent toggle/reset state, layering and motion.
- `js/journal/services/journal-editor-shell.js`: available left-space limits.
- `js/i18n/journal-book-prototype.js`: Serbian/English accessible button labels.
- `index.html` and `lazyLoader.js`: refreshed Journal resource versions.
- `tests/journal/pen-cover-ui.test.js`, `spread-ui.test.js` and
  `final-integration.test.js`: state, event, layout and asset regression checks.
- `docs/JOURNAL_BOOK_PROTOTYPE.md`: behavior, checks and manual plan.

Centering update (2026-11-19): 21/21 navigation/layout/UI code tests passed;
syntax checks passed. Manual check: refresh, open/close the book, collapse/expand
the sidebar and resize the window; the book/toolbar should stay centered in the
space to the right of the sidebar. No browser/physical check was run by Codex.
Changed files: `js/journal/prototype/book-prototype.css`,
`js/journal/prototype/editor-shell.css`,
`js/journal/services/journal-editor-shell.js`, `index.html`, `lazyLoader.js`,
`tests/journal/spread-ui.test.js` and `docs/JOURNAL_BOOK_PROTOTYPE.md`.

- Artwork in `assets/journal/book-prototype/knjigice/` uses only `closed.png`
  from `Downloads/knjigice` and the default open book,
  `open-leather-gold.png`, copied unchanged from
  `Downloads/Open Leather Journal with Gold Accents.png`.
  Earlier source artwork remains unused and untouched.
- Opening and closing take 200ms, blending the two endpoint images continuously
  with an ease-in-out timing curve. No middle image, blur, tilt or motion overlay
  is loaded. Opening geometry settles before content appears; closing geometry
  contracts after content fades. Timing follows remaining progress on reversal.
  Frame painting does not rerender the editor/shell.
  Reduced motion, missing artwork or unavailable canvas use immediate endpoints;
  a single available image stays fully opaque. Loading remains bounded with retry.
  Older source artwork, including `half-open.png`, stays unused on disk.
  Content fades as one surface during transitions, remains noninteractive
  until fully open, and is hidden only when fully closed.
  Focus stays on the visible toggle during closing, then returns to the cover.
- One ProseMirror contenteditable view overlays the open artwork. Its DOM identity stays
  stable during saves, animation, language changes and module navigation.
  The gold open-book writing/media area extends from 14% to 85% across the stage,
  starts at 14%, with guards for the header and bottom page numbers.
  Gold icon-only page controls sit in the upper outer corners, with curved
  handwritten arrows, hover lift/scale and a stronger arrow stroke.
  Book-style italic numbers are centered at each page's bottom, 1 px larger.
  Mobile retains both controls and shows the current single page number below
  the existing 300 px writing area. Accessible labels remain translated.
  The book starts Closed and opens into Reading: text is read-only and can be
  selected/copied. “Uredi” / “Edit” enables Editor mode. The empty left field
  then shows “Počni ovde” / “Start here”. There is no dashed writing outline or
  visible scrollbar. Switching Reading/Editor does not animate or resize the book.
- “Izađi iz uređivanja” / “Done editing” waits for confirmed saving before
  returning to Reading. During that wait, writing is locked; failure retains
  the draft in Editor. Main close pauses playback and flushes the draft while
  animating closed. Reopening always enters Reading.
- Editor shows the centered +/formatting group and explicit page navigation.
  The + chooser, tool context menus and selection of existing pages work.
  Paragraphs, headings, bold/italic/underline, alignment, lists, quote, fonts,
  size, color and undo/redo work on the actual document. Photos and symbols now
  work, along with local audio/video. Search, dates and tags remain unavailable.
  No sample content is created.
  The shell has a constant 56 px tools slot and no page heading. Measured free
  margins place the right page dropdown; compact panels float above the book with
  bounded internal lists. The book and top toolbar are centered between the
  measured right edge of the desktop sidebar and the visible viewport's right
  edge. The old 100 px page shift and additional 50 px book shift are removed.
  Sidebar collapse/expand and stage/workspace resize update that center; page
  controls keep their existing positions relative to the book.
- A derived column viewport flows text across the two visible parchment areas
  and reveals the next pair as the caret advances. Previous/next controls expose
  existing content. These are layout projections of one document, not stored
  page records. Phase 6 adds a real pair list in Reading/Editor, optional section
  names, manual page breaks (button or Ctrl/Cmd+Enter) and stored reading position.
  Names follow content when pages reflow. Alt+PageUp/PageDown works outside text
  controls. A narrow viewport displays single pages while retaining logical pairs.
- Uploaded photos use `assets/journal/frames/vintage-torn-tape.png`, copied
  unchanged from `Downloads/Vintage Torn Paper Frame with Tape.png`. The original
  photo appears behind its transparent opening; source Blobs and captions stay intact.
  Hover a photo in Editor to show rotate-left/right, shrink/grow, lock, replace
  and delete symbols along its frame; mouse-out hides them. Move symbols are
  removed: drag the photo itself. A click/double-click never creates placement;
  a drag previews without writing and commits once on release. Escape/cancel/lost
  pointer capture rolls the preview back, including for a newly inserted flow photo.
  There is
  no photo selection rectangle or photo form. Adding a photo opens the native
  file picker immediately; double-click or the edit icon replaces the selected
  photo while preserving its stable node ID, caption, frame, position and angle.
  Cancelled replacement decoding cannot revive after close/reopen or reselect.
  The first transform moves a flowing photo into existing free placement; frame
  and photo share corner resize handles, position, rotation, lock and undo/redo.
  Reading hides the controls.
  Rotation is optional in `placement` (absent means zero); no IndexedDB schema or
  content migration runs on load. Saves, recovery and complete ZIP retain it.
  The inner photo always stays inside its owning writing/media page. Only the
  solid paper/tape frame can cross an edge, by at most 20 CSS px, including when
  rotated. One aperture/frame geometry is used for preview, commit and projection.
  Transparent PNG padding is excluded from the frame limit. The aperture values
  also supply the photo CSS coordinates. Older overflow records are fitted only
  for display on load; their stored coordinates remain intact until a user edit.
  Grow and corner resize allow the transparent PNG canvas to exceed a page's
  normalized size, so a freshly uploaded full-width image can immediately grow.
  The visible photo/frame limits above remain the final size constraint.
  New flow-to-free placements use optional `placement.reserveFlow` with a spacer
  styled identically to the original flow photo, so dragging/resizing does not
  remove the footprint that kept the photo on its page. This survives reload.
  The shared media layer lives beside the clipped writing viewport within the same
  book surface, so the permitted frame bleed remains visible. Other media retain
  their existing page bounds. Pagination remains derived from content and layout.
- On narrow screens, the same editor appears below the artwork with one column
  and page navigation. This retains the previously accepted prototype mobile layout.
- **+ → Separator → Insert** adds a real flowing separator without deleting
  selected text. Heading/quote use the same registry-backed insertion path.
  Clicking a separator in Editor selects it and exposes Duplicate/Delete. Escape
  returns to text; Delete/Backspace, undo and redo operate on the selected element.
  Reading hides those actions and editing outline. No placeholder media data is
  written. Text export represents a separator as `---`.
- **+ → Photo → Choose photos** imports local PNG/JPEG/WebP, up to 8 files in order.
  Files and references save atomically. The image context supports a caption,
  Duplicate/Delete and undo/redo. Copies share the immutable Blob. Reading can
  open the full caption. **+ → Symbols** inserts one of six curated Unicode decorations.
  Each image/caption uses a fixed bounded frame; browser column fit remains for
  manual acceptance. Limits and the test plan are in the Phase 8 report.
- **+ → Audio/Video** imports local media with native playback controls. Audio
  supports explicit microphone recording: Start → Stop/Preview → Insert recording.
  Stop alone never inserts content. Cancel/close/Done/module exit stops tracks;
  playback is paused on exit. Captions, duplicate/delete, undo/redo and local ZIP
  persistence use the same media foundation. Playback position/state is transient.
  Estimated own-recording duration is marked ≈; codec/microphone acceptance remains
  for user browser checks. Limits and the current mini plan are in the Phase 9 report.
- Typing schedules local autosave after a 300 ms pause. “Sačuvano” / “Saved”
  appears only after a successful IndexedDB commit. Reload restores text and
  formatting, including Unicode, newlines, whitespace and intentional deletion.
  The book starts closed; opening it reveals the restored text.
- Close, module exit and hiding the document also request a save. Failed
  module-exit saves block navigation and retain the draft. Loading errors keep
  fields read-only and expose retry, without replacing stored content with an
  empty document. Save errors retain the editable in-memory draft.
- Conflicting revisions are rejected, preserving the draft. Download text
  before reloading to resolve a conflict. There is no automatic merge.
- The previous UTF-8 text-download handler is retained internally without a
  footer button. A beforeunload guard applies only
  while changes are unsaved; browsers control whether that prompt is shown.
  A confirmed recovery checkpoint can retain unsaved rich content and referenced
  media. A forced shutdown before its IDB transaction completes can still lose
  recent input; the RAM drawing canvas before PNG insertion is temporary.

## Storage and architecture

Existing vanilla JavaScript, lazy loading, SR/EN and the existing IndexedDB
database are retained. `SchemaV1` is unchanged; additive `SchemaV2` introduces
`journals` and `journalDocuments`. The repository uses atomic revision-checked
writes and the existing cross-tab, freeze and restore epoch protections.

Metadata and canonical document content are separate. `flow` has stable node
IDs; positioned objects are separate from flowing text. Physical pages will
be derived from content and layout, rather than becoming storage identities.
Journal document version 2 stores typed rich blocks and marks. Version 1 remains
readable. Opening does not save a conversion; the first actual edit uses normal
revision-safe saving. Immutable `legacyCapture` retains both original raw strings
and their IDs. A former visual split does not introduce a fake paragraph. The
old `prototypeText` API refuses to overwrite rich content.

New backups include Journal data. Strictly validated v1 archives can be
normalized to v2 with empty Journal stores. Full restore replaces the whole
database and retains the existing pre-action backup; it does not merge books.

The repository supports multiple isolated journals programmatically. Only the
default journal is exposed in this prototype. Library UI and reflection tools
are later phases. Phase 10 adds free positioning and four-corner resizing for
images, symbols, audio and video, using optional PM placement attributes and
the existing history/save/backup. Objects stay within their anchor page; text
does not wrap around free objects. Return to text flow restores the original
flow representation. Reading position uses a separate metadata
queue and does not increment document revision or content dates. Stale anchors
fall back safely; metadata failures have a separate retry and do not block text.
Images are separate immutable Blob records in the existing media store, while
document JSON contains only refs/captions/dimensions. Delete/undo retains the Blob
for redo and other copies. There is no automatic media garbage collection.

Phase 11 adds layer levels, geometry locks, percentage position controls and
page alignment/guides. A fixed-size drawing composer inserts a PNG through the
existing image pipeline; stroke editing is available only before insertion.
PDF/UTF-8 TXT attachments up to 10 MiB use the existing media store and a typed
flow card with explicit download. No inline attachment preview or migration.

Phase 12 adds durable recovery checkpoints in the existing meta store, including
referenced staged Blobs. Recovery is explicit and revision/epoch/owner guarded;
older or imported drafts cannot overwrite canonical content. Complete ZIP backup
includes recovery records, global admin export/import flush Journal before the
freeze, and restored draft records are quarantined. This does not add a new
database version or a parallel restore system.

Phase 13 polishes keyboard panel closing, + expansion semantics, focused form
controls and mobile/coarse-pointer form usability. Routine save/checkpoint work
avoids redundant media language rendering and unchanged live-label replacement.
The accepted book/toolbar/navigation geometry and quiet recovery behavior remain.

## Checks

Phase 14 code verification: **327/327 passing**. Results and its manual plan are recorded in
[the Phase 14 report](JOURNAL_MULTIMEDIA_PHASE_14.md), covering storage, Journal
animation/session/UI contracts and shared shell navigation. Tests use isolated
real ProseMirror state/view, Node/jsdom, VM doubles and `fake-indexeddb`, not the
user's browser database. jsdom does not verify physical column geometry.

```powershell
& '.\.tools\node-v24.22.1-win-x64\node.exe' --test --test-isolation=none tests/storage/*.test.js tests/journal/*.test.js tests/mentor/floating-chat.test.js
```

The separate `tests/journal/browser-check.js` expectations were updated for
persistence, formatting/history, soft close, view modes and derived columns,
but **the browser check was not run**. Physical,
visual and blackbox acceptance remain with the user.

Manual smoke check: open the book in Reading, choose Edit, write on both pages,
exit editing and wait for “Sačuvano”, reload, reopen and compare. Check soft
close, unchanged opening, formatting, undo/redo, long-text navigation, SR/EN,
module navigation and direct book/clasp/pen controls. Add page-break/section-name/history,
Reading pair selection, repeated resize and restore of the last reading location.
Also check separator insertion/selection/duplicate/delete/history and reload.
Check photo/symbol insertion, caption/CRUD/history, local Blob reload and backup.
Check local AV import/player controls, recording permission/preview/cancel/insert,
microphone shutdown and playback after reload. The full manual plan and
changed-file list are in the Phase 14 report. Select a supported element in Edit,
choose Free position, drag its move handle and four corners, toggle Keep
proportions, then check undo/redo, Escape cancellation and reload. Check touch,
single-page mobile layout, audio/video controls and Return to text flow.
Also check overlapping layer selection, geometry lock/unlock, numeric Apply,
alignment and ephemeral guides; drawing Undo/Clear/Cancel/PNG Insert; and local
PDF/TXT import/download/reload plus ZIP restore in a separate test database.
Check explicit recovery Keep/Restore/Text/Discard, distinct checkpoint/canonical
save status, and a complete backup made with recent Journal changes. Import and
pre-action backup checks belong in a separate test profile; imported drafts stay
quarantined and valid text remains exportable.
Check wide/compact Pages Escape and focus return, native input/player Escape,
tool expansion states, mobile form readability and touch targets. Verify the
same editor/media DOM remains stable during normal save notifications and that
routine checkpoint/ZIP notices stay hidden.

## Local editor build

Runtime uses the committed local `js/vendor/journal-richtext.bundle.js` and its
MIT notices. No CDN or runtime package fetching is used. After editing the
CommonJS source under `js/journal/richtext/`, rebuild with `npm run build:journal`
or the bundled Node executable plus `scripts/build-journal.cjs`. Dependencies
are pinned in package.json/package-lock.json. Esbuild is build-only; jsdom is
test-only. The rest of the app does not require a new build process.
