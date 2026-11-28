import { readFileSync, writeFileSync } from "node:fs";

const shared = {
  "swap": "swap", "sdb": "sdb", "feed": "feed", "evening": "evening", "badge": "badges",
  "shop": "shop", "receipt": "receipt", "fridge": "fridge", "assistant": "assistant"
};
const index = new URL("../public/index.html", import.meta.url);
const before = readFileSync(index, "utf8");
let html = before;
for (const [tag, module] of Object.entries(shared)) {
  const source = readFileSync(new URL(`../lib/${module}.js`, import.meta.url), "utf8");
  const browserCode = source.split("\n").filter(line => !/^import |^export \{.*\};$/.test(line)).map(line => line.replace(/^export /, "")).join("\n").trim();
  const start = `// <${tag}-logic>\n`, end = `\n// </${tag}-logic>`;
  if (html.split(start).length !== 2 || html.split(end).length !== 2 || html.indexOf(end) < html.indexOf(start))
    throw new Error("Bloc de logique introuvable ou ambigu : " + tag);
  const a = html.indexOf(start) + start.length;
  html = html.slice(0, a) + browserCode + html.slice(html.indexOf(end));
}
if (process.argv.includes("--check")) {
  if (before !== html) {
    console.error("La logique commune a changé. Lance npm run browser:sync.");
    process.exitCode = 1;
  }
} else {
  writeFileSync(index, html);
}
