"use strict";
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const root = path.resolve(__dirname, "..");
const output = path.join(root, "js/vendor/journal-richtext.bundle.js");
const result = esbuild.buildSync({
  absWorkingDir: root,
  entryPoints: ["js/journal/richtext/index.js"],
  outfile: output,
  bundle: true,
  format: "iife",
  globalName: "MentorJournalRichText",
  platform: "browser",
  target: ["es2022"],
  legalComments: "inline",
  minify: false,
  metafile: true,
  write: false,
  charset: "utf8",
  banner: { js: "/* Built locally by scripts/build-journal.cjs. Third-party MIT notices: journal-richtext.LICENSE.txt. */" }
});
const names = [...new Set(Object.keys(result.metafile.inputs).filter((name) => name.startsWith("node_modules/")).map((name) => {
  const parts = name.split("/");
  return parts[1].startsWith("@") ? parts.slice(1, 3).join("/") : parts[1];
}))].sort();
const notices = names.map((name) => {
  const folder = path.join(root, "node_modules", name);
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8"));
  if (manifest.license !== "MIT") throw new Error(`Review required for ${name} license: ${manifest.license}`);
  const license = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENSE-MIT", "COPYING"].find((file) => fs.existsSync(path.join(folder, file)));
  if (!license) throw new Error(`License text missing for ${name}`);
  return `${name}@${manifest.version}\n${fs.readFileSync(path.join(folder, license), "utf8").trim()}\n`;
}).join("\n------------------------------------------------------------\n\n");
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, result.outputFiles[0].contents);
fs.writeFileSync(path.join(path.dirname(output), "journal-richtext.LICENSE.txt"), notices);
console.log(`Built ${path.relative(root, output)} (${result.outputFiles[0].contents.length} bytes), ${names.length} MIT packages.`);
