// Folds the finished build into one HTML file that works anywhere, even from disk.
const fs = require("node:fs");
const path = require("node:path");
const dist = path.join(__dirname, "..", "dist");
const read = (href) => fs.readFileSync(path.join(dist, href), "utf8");
let html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => `<style>${read(href)}</style>`);
let script = "";
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, (_, src) => {
  script = read(src).replace(/\/\/# sourceMappingURL.*$/m, "").replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "\\x3C!--");
  return "";
});
if (!script) throw new Error("No script found in the build");
html = html.replace("</body>", () => `<script type="module">${script}</script></body>`);
if (/(src|href)="\.?\/?assets/.test(html)) throw new Error("Something was left outside the single file");
fs.writeFileSync(path.join(dist, "arc-core-3d.html"), html);
const gzip = require("node:zlib").gzipSync(html).length;
console.log(`dist/arc-core-3d.html  ${(html.length / 1024).toFixed(0)} KB, ${(gzip / 1024).toFixed(0)} KB gzipped`);
if (gzip > 300 * 1024) throw new Error("Over the 300 KB budget in docs/SPEC.md");
