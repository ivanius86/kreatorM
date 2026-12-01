(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MentorJournalBackground = api.create(root);
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  const SOURCE = "assets/journal/backgrounds/sunset-library-study.png?v=20261201-library-image-10";
  const TRAVEL_SCALE = 1.32;
  function responsiveLibrary(width, height, minimumTableY = 0) {
    const contain = Math.min(width / 1672, height / 941);
    const zoom = Math.max(1.2, Math.max(width / 1672, height / 941) / contain);
    const tableY = height / 2 + (620 - 941 / 2) * contain * zoom;
    const y = Math.max(0, minimumTableY - tableY);
    return { zoom, x: 10, y, tableX: width / 2 + 10, tableY: tableY + y };
  }
  function closedBookTarget({ width, top, scale, direct, closedWidth, heightLimit, slotTop }) {
    const layoutWidth = direct ? Math.min(width * .85, 476) : Math.min(width, 1200, closedWidth, heightLimit);
    const layoutHeight = layoutWidth * 850 / 1280;
    return { top: top + slotTop * scale + layoutHeight * scale * .1,
      width: layoutWidth * scale * .8, height: layoutHeight * scale * .8 };
  }
  function create(win) {
    const document = win.document;
    const layer = document.createElement("div"), scene = document.createElement("div");
    layer.className = "journal-background"; layer.dataset.panel = "journal-background";
    layer.setAttribute("aria-hidden", "true"); layer.inert = true; layer.hidden = true;
    scene.className = "journal-background-scene"; scene.dataset.panel = "journal-background-scene";
    layer.append(scene); document.body.prepend(layer);
    const media = win.matchMedia("(prefers-reduced-motion: reduce)");
    let active = false, phase = "hidden", generation = 0, animation = null, atmosphere = null, loaded = false;
    function syncLayout() {
      if (!active) return;
      const stage = document.querySelector('[data-panel="journal-book-stage"]');
      const properties = ["--journal-library-responsive-zoom", "--journal-library-responsive-x", "--journal-library-responsive-y"];
      // The requested full desktop composition remains exactly as authored.
      if (win.innerWidth >= 1920) {
        properties.forEach((name) => layer.style.removeProperty(name));
        stage?.style.removeProperty("--journal-closed-desk-offset-y");
        return;
      }
      const state = stage?.dataset.bookState;
      const transitioning = state === "closing" || (state === "closed" && stage.getAnimations?.().some((effect) =>
        effect.playState === "running" && ["width", "scale", "translate"].includes(effect.transitionProperty)));
      let book = state === "closed" ? stage.getBoundingClientRect() : null;
      if (transitioning) {
        const workspace = stage.closest('[data-panel="journal-book-workspace"]');
        if (workspace) book = closedBookTarget({
          width: parseFloat(workspace.style.getPropertyValue("--journal-workspace-width")) || workspace.clientWidth,
          top: workspace.getBoundingClientRect().top,
          scale: parseFloat(workspace.style.getPropertyValue("--journal-workspace-scale")) || 1,
          direct: workspace.dataset.journalLayout === "direct",
          closedWidth: parseFloat(stage.style.getPropertyValue("--journal-book-closed-width")) || 950,
          heightLimit: parseFloat(stage.style.getPropertyValue("--journal-book-height-limit")) || 10000,
          slotTop: parseFloat(win.getComputedStyle(workspace).paddingTop) || 0
        });
      }
      const navbar = win.innerWidth <= 760 ? document.getElementById("mentorSidebar")?.getBoundingClientRect() : null;
      // Body contact, rather than the hanging bookmark, rests on the table.
      // Reserve room below a stacked mobile navbar before fixing that anchor.
      const minimumTableY = book && navbar ? navbar.bottom + book.height * (685 - 77) / 850 + 27 : 0;
      const geometry = responsiveLibrary(layer.clientWidth || win.innerWidth, layer.clientHeight || win.innerHeight, minimumTableY);
      layer.style.setProperty(properties[0], String(geometry.zoom));
      layer.style.setProperty(properties[1], `${geometry.x}px`);
      layer.style.setProperty(properties[2], `${geometry.y}px`);
      layer.style.setProperty("--journal-tabletop-x", `${geometry.tableX}px`);
      layer.style.setProperty("--journal-tabletop-y", `${geometry.tableY}px`);
      if (book && book.width > 0 && book.height > 0) {
        const previous = parseFloat(stage.style.getPropertyValue("--journal-closed-desk-offset-y")) || 0;
        // A closing transition needs its FINAL position as its CSS target.
        // Reading the interpolated box would change that target every frame.
        const unshiftedContact = book.top - (transitioning ? 0 : previous) + book.height * 685 / 850;
        const next = geometry.tableY - 11 - unshiftedContact;
        if (Math.abs(next - previous) > .02) stage.style.setProperty("--journal-closed-desk-offset-y", `${next}px`);
      } else stage?.style.removeProperty("--journal-closed-desk-offset-y");
    }
    const setPhase = (value) => { phase = value; layer.dataset.backgroundState = value; };
    const stop = () => { animation?.cancel(); atmosphere?.cancel(); animation = null; atmosphere = null; };
    const settle = () => {
      stop(); scene.style.transform = "none"; layer.style.filter = "none"; layer.style.opacity = "1";
      layer.hidden = !active || !loaded; syncLayout();
      setPhase(layer.hidden ? "hidden" : "visible");
    };
    const run = (entering, token) => {
      if (token !== generation) return;
      const currentTransform = !layer.hidden && animation ? win.getComputedStyle(scene).transform : null;
      const currentAtmosphere = !layer.hidden && atmosphere ? win.getComputedStyle(layer) : null;
      const currentOpacity = currentAtmosphere?.opacity, currentFilter = currentAtmosphere?.filter;
      stop(); layer.hidden = false; syncLayout();
      if (media.matches || typeof scene.animate !== "function") { settle(); return; }
      setPhase(entering ? "entering" : "leaving");
      const frames = [
        { transform: currentTransform && currentTransform !== "none" ? currentTransform : `scale(${entering ? TRAVEL_SCALE : 1})` },
        { transform: `scale(${entering ? 1 : TRAVEL_SCALE})` }
      ];
      const options = { duration: entering ? 560 : 240,
        easing: entering ? "cubic-bezier(.35,.05,.35,1)" : "cubic-bezier(.22,.61,.36,1)", fill: "forwards" };
      const running = animation = scene.animate(frames, options);
      // Blur the bounded viewport plane, never a magnified artwork texture.
      // A brief handoff exposes the fixed landscape without removing a frame.
      atmosphere = layer.animate([
        { opacity: currentOpacity || String(entering ? 0 : 1), filter: currentFilter || "blur(0px)" },
        { opacity: entering ? "1" : ".35", filter: entering ? "blur(3px)" : "blur(2px)", offset: .5 },
        { opacity: String(entering ? 1 : 0), filter: "blur(0px)" }
      ], options);
      atmosphere.finished.catch(() => {});
      running.finished.then(() => { if (token === generation && animation === running) settle(); }, () => {});
    };
    const image = new win.Image();
    const ready = new Promise((resolve) => {
      image.onload = () => { loaded = true; resolve(true); };
      image.onerror = () => resolve(false);
    });
    image.src = SOURCE;
    function setView(viewName) {
      const next = viewName === "journal";
      if (next === active) return;
      active = next; const token = ++generation;
      if (!next) {
        if (layer.hidden || !loaded || media.matches) settle();
        else run(false, token);
        return;
      }
      if (loaded) run(true, token);
      else {
        setPhase("loading");
        ready.then((ok) => { if (token !== generation) return; if (ok) run(true, token); else settle(); });
      }
    }
    const motionChange = () => { if (phase !== "loading") { ++generation; settle(); } };
    const resize = () => { syncLayout(); if (animation) run(active, generation); };
    let scrollFrame = null;
    const scroll = () => {
      if (!active || scrollFrame !== null) return;
      scrollFrame = win.requestAnimationFrame(() => { scrollFrame = null; syncLayout(); });
    };
    win.addEventListener("resize", resize);
    win.addEventListener("scroll", scroll, { passive: true });
    media.addEventListener?.("change", motionChange);
    setPhase("hidden");
    return Object.freeze({ setView, syncLayout, getSnapshot: () => ({ active, phase, loaded }),
      destroy() { ++generation; stop(); if (scrollFrame !== null) win.cancelAnimationFrame(scrollFrame); win.removeEventListener("resize", resize); win.removeEventListener("scroll", scroll); media.removeEventListener?.("change", motionChange); layer.remove(); } });
  }
  return Object.freeze({ create, responsiveLibrary, closedBookTarget });
});
