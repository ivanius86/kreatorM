(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  (root.MentorJournalData = root.MentorJournalData || {}).PhotoFrames = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  const legacy = { key: "vintage-tape", src: "assets/journal/frames/vintage-torn-tape.png", aspect: 3 / 2,
    window: { x: .145, y: .135, width: .7, height: .685 } };
  const apertures = [[140,175,1310,930], [136,180,1310,987], [158,153,1280,925], [184,157,1263,926],
    [143,206,1305,911], [138,142,1305,938], [162,176,1288,921], [132,142,1315,920], [183,165,1263,872]];
  const entries = [legacy, ...apertures.map(([left, top, right, bottom], index) => ({
    key: `frame-${index + 1}`, src: `assets/journal/frames/catalog/frame-${index + 1}.png`, aspect: 4 / 3,
    bounds: Object.freeze({ x: 0, y: 0, width: 1, height: 1 }),
    window: { x: (left - 3) / 1448, y: (top - 3) / 1086, width: (right - left + 6) / 1448, height: (bottom - top + 6) / 1086 }
  }))].map((entry) => Object.freeze({ ...entry, window: Object.freeze(entry.window) }));
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  return Object.freeze({ entries: Object.freeze(entries), has: (key) => byKey.has(key), get: (key) => byKey.get(key) || byKey.get("vintage-tape") });
});
