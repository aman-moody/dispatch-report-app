// Builds one self-contained HTML file (dist/Dispatch-Reports-Offline.html)
// that works with no internet: CSS, app code and libraries are all inlined.
import { readFileSync, writeFileSync } from "node:fs";
const dist = new URL("../dist/", import.meta.url);
let html = readFileSync(new URL("index.html", dist), "utf8");
const safe = (s) => s.replace(/<\/script/gi, "<\\/script");
html = html.replace(/<link rel="stylesheet"[^>]*href="\/assets\/([^"]+\.css)"[^>]*>/, (_, f) =>
  `<style>${readFileSync(new URL("assets/" + f, dist), "utf8")}</style>`);
html = html.replace(/<script src="\/vendor\/([^"]+)"><\/script>/g, (_, f) =>
  `<script>${safe(readFileSync(new URL("vendor/" + f, dist), "utf8"))}</script>`);
let mod = "";
html = html.replace(/<script type="module" crossorigin src="\/assets\/([^"]+\.js)"><\/script>/, (_, f) => {
  mod = readFileSync(new URL("assets/" + f, dist), "utf8"); return ""; });
if (!mod) throw new Error("app script not found in dist/index.html");
const end = html.lastIndexOf("</body>");
html = html.slice(0, end) + `<script type="module">${safe(mod)}</script>\n` + html.slice(end);
html = html.replace(/<link rel="preconnect"[^>]*>\n?/, "");
writeFileSync(new URL("Dispatch-Reports-Offline.html", dist), html);
console.log("dist/Dispatch-Reports-Offline.html", Math.round(html.length / 1024) + " KB");
