import { readFileSync, writeFileSync } from "node:fs";
import { COLOC } from "../public/household.mjs";

const manifest = new URL("../public/manifest.webmanifest", import.meta.url);
const before = readFileSync(manifest, "utf8");
const data = JSON.parse(before);
data.name = COLOC.appName + " — " + COLOC.name;
data.short_name = COLOC.appName;
data.theme_color = COLOC.accent;
const expected = JSON.stringify(data, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (before !== expected) {
    console.error("Les métadonnées de l’application ont changé. Lance npm run config:sync.");
    process.exitCode = 1;
  }
} else {
  writeFileSync(manifest, expected);
}
