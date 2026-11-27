import { isPerson } from "../public/household.mjs";
// Préférences propres à un appareil. Le journal des anciens abonnements reste séparé.
import crypto from "node:crypto";
import { sendPush, vapidKeys } from "./webpush.js";

export const PUSH_SETTINGS = "colocops:push:preferences";
export const PUSH_TYPES = ["dinner", "planning", "chores"];
export const subField = endpoint => crypto.createHash("sha256").update(endpoint).digest("hex");
const validPerson = isPerson;
export const validTypes = types => Array.isArray(types) && types.length <= PUSH_TYPES.length && types.every(type => PUSH_TYPES.includes(type));

export function validEndpoint(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 800) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && !url.port && !url.username && !url.password && !url.hash &&
      (url.hostname.endsWith(".push.apple.com") || url.hostname === "fcm.googleapis.com" ||
        url.hostname === "updates.push.services.mozilla.com");
  } catch { return false; }
}

export function validSub(sub) {
  return !!(sub && validEndpoint(sub.endpoint) &&
    /^[A-Za-z0-9_-]{87}$/.test(sub.keys?.p256dh) && /^[A-Za-z0-9_-]{22}$/.test(sub.keys?.auth));
}

export function readSubs(raw) {
  const out = [];
  for (let i = 0; i + 1 < (raw || []).length; i += 2) {
    try {
      const sub = JSON.parse(raw[i + 1]);
      if (validSub(sub) && validPerson(sub.p) && validTypes(sub.types) && sub.types.length) out.push({ ...sub, field: raw[i] });
    } catch { /* Les enregistrements illisibles ne reçoivent aucun envoi. */ }
  }
  return out;
}

export async function notify(pipe, plan) {
  const keys = vapidKeys();
  if (!keys || !plan.length) return 0;
  const deliveries = await Promise.allSettled(plan.map(({ sub, message }) =>
    sendPush(sub, message, keys, { ttl: 3 * 3600 })
  ));
  const gone = plan.filter((item, i) => deliveries[i].status === "fulfilled" && deliveries[i].value.gone);
  if (gone.length) await pipe(gone.map(({ sub }) => ["HDEL", PUSH_SETTINGS, sub.field]));
  return deliveries.filter(delivery => delivery.status === "fulfilled" && delivery.value.ok).length;
}
