// Génère une paire de clés VAPID pour les vraies notifs (à faire UNE fois).
// Usage : node dev/vapid.mjs  → copier les deux valeurs dans Vercel (Settings → Environment Variables), jamais dans le dépôt.
import crypto from "node:crypto";
import { generateVapid } from "../lib/webpush.js";
const k = generateVapid();
console.log("VAPID_PUBLIC_KEY=" + k.pub);
console.log("VAPID_PRIVATE_KEY=" + k.priv);
console.log("CRON_SECRET=" + crypto.randomBytes(24).toString("base64url"));
console.log("\nAjoute ces trois variables dans Vercel (Production), puis Redeploy. Ne les colle nulle part ailleurs.");
