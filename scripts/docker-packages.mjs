// Used only while building the Docker image. It edits the image's own copy of package.json and package-lock.json so that
// npm downloads what the build needs and nothing else. Versions and checksums stay exactly as locked.
import { readFileSync, writeFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("package.json", "utf8")), lock = JSON.parse(readFileSync("package-lock.json", "utf8")), all = lock.packages;
// Test tools are not needed to build or run the app.
for (const name of ["playwright-core", "tsx", "vitest"]) { delete pkg.devDependencies?.[name]; delete all[""].devDependencies?.[name]; }

// Keep only what the remaining packages can reach.
const keep = new Set([""]), queue = [""];
const find = (from, name) => { for (let at = from; ; ) { const k = `${at ? `${at}/` : ""}node_modules/${name}`; if (all[k]) return k; if (!at) return null; at = at.includes("/node_modules/") ? at.slice(0, at.lastIndexOf("/node_modules/")) : ""; } };
while (queue.length) {
  const at = queue.pop(), p = all[at], names = { ...p.dependencies, ...p.optionalDependencies, ...p.peerDependencies, ...(at === "" ? p.devDependencies : {}) };
  for (const name of Object.keys(names)) { const k = find(at, name); if (k && !keep.has(k)) { keep.add(k); queue.push(k); } }
}
for (const k of Object.keys(all)) if (!keep.has(k)) delete all[k];

// Optional add-ons this image can't use: builds for another C library, and the picture resizer, which the app never calls.
const musl = !process.report.getReport().header.glibcVersionRuntime;
for (const [k, p] of Object.entries(all)) if (p.optional && ((musl ? /-gnu$/ : /-musl$|linuxmusl/).test(k) || /node_modules\/(sharp|@img\/.+|@next\/safe-image-optimization.*)$/.test(k))) p.os = ["none"];

writeFileSync("package.json", JSON.stringify(pkg, null, 2)); writeFileSync("package-lock.json", JSON.stringify(lock, null, 2));
