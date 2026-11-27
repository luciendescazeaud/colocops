// Prépare l'image du QR code d'entrée pour la variable Vercel ACCESS_QR (à faire une fois, sur le Mac).
// Usage : node dev/qr-env.mjs ~/Desktop/qr.png
// Réduit l'image avec l'outil « sips » intégré à macOS, la convertit en PNG et l'encode en base64 (data URL).
// La sortie est un secret : à coller uniquement dans Vercel (Settings → Environment Variables), jamais ailleurs.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const src = process.argv[2];
if (!src || !fs.existsSync(src)) { console.error("Usage : node dev/qr-env.mjs <chemin de l'image du QR code>"); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "colocops-qr-"));
const LIMIT = 40000; // les variables Vercel d'un déploiement partagent ~64 Ko au total
let out = null;
try {
  const dims = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", src]).toString().match(/\d+/g).map(Number).slice(-2);
  const max = Math.max(...dims) || 420; // ne jamais agrandir l'image
  for (const size of [420, 360, 300, 240, 200].map(x => Math.min(x, max)).filter((x, i, a) => a.indexOf(x) === i)) {
    const dst = path.join(dir, `qr-${size}.png`);
    execFileSync("sips", ["-Z", String(size), "-s", "format", "png", src, "--out", dst], { stdio: "ignore" });
    const b64 = fs.readFileSync(dst).toString("base64");
    if (b64.length <= LIMIT) { out = { size, url: "data:image/png;base64," + b64 }; break; }
  }
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
if (!out) { console.error("Image trop lourde même réduite : recadre-la au plus près du QR code puis recommence."); process.exit(1); }
console.log("ACCESS_QR=" + out.url);
console.log(`\n(${out.size} px, ${out.url.length} caractères) Colle tout ce qui suit « ACCESS_QR= » dans la variable Vercel ACCESS_QR,`);
console.log("puis ajoute ACCESS_BOX1 et ACCESS_BOX2 (codes des boîtes à clés) et fais un Redeploy. Ne colle ces valeurs nulle part ailleurs.");
