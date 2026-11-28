import { workspaceRoute } from "../lib/workspaces.js";
// Accès à la coloc : QR code d'entrée + codes des deux boîtes à clés.
// Infos sensibles : uniquement dans les variables Vercel (ACCESS_QR = image en data URL, ACCESS_BOX1, ACCESS_BOX2,
// libellés facultatifs ACCESS_BOX1_LABEL / ACCESS_BOX2_LABEL). Jamais dans le dépôt, jamais envoyées au LLM.
// GET protégé par le code coloc ; réponse jamais mise en cache.
import { checkCode } from "../lib/db.js";

function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (req.method !== "GET") return res.status(405).json({ error: "method" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const qr = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(process.env.ACCESS_QR || "") ? process.env.ACCESS_QR : null;
  const boxes = [1, 2].map(i => ({ label: process.env[`ACCESS_BOX${i}_LABEL`] || `Boîte à clés n°${i}`, code: process.env[`ACCESS_BOX${i}`] || "" })).filter(b => b.code);
  return res.json({ qr, boxes });
}

export default workspaceRoute(handler);
