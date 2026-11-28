import { workspaceRoute } from "../lib/workspaces.js";
import { isPerson } from "../lib/workspace-context.js";
import { body, checkCode, hasDb, pipe } from "../lib/db.js";
import { PUSH_SETTINGS, subField, validEndpoint, validSub, validTypes } from "../lib/push.js";
import { vapidKeys } from "../lib/webpush.js";

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const keys = vapidKeys();
  if (req.method === "GET") return res.json({ key: keys?.pub ?? null });
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  const { a, p, sub, endpoint, types } = body(req);
  if (["sub", "unsub", "test"].includes(a)) return res.status(410).json({ error: "retired" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  if (!isPerson(p)) return res.status(400).json({ error: "person" });
  if (!["status", "enable", "disable", "save"].includes(a) || a === "save" && !validTypes(types))
    return res.status(400).json({ error: "action" });
  // Les nouveaux appareils optent pour les rappels de dîner et de ménage.
  const selected = a === "enable" ? ["dinner", "chores"] : a === "save" ? [...new Set(types)] : [];
  const address = selected.length ? sub?.endpoint : endpoint;
  if (!validEndpoint(address)) return res.status(400).json({ error: "endpoint" });
  const field = subField(address);

  try {
    if (a === "status") {
      const [raw] = await pipe([["HGET", PUSH_SETTINGS, field]]);
      const record = raw ? JSON.parse(raw) : null;
      return res.json({ types: record?.p === p && validTypes(record.types) ? record.types : [],
        otherProfile: !!record && record.p !== p });
    }
    if (!selected.length) {
      await pipe([["HDEL", PUSH_SETTINGS, field]]);
      return res.json({ types: [] });
    }
    if (!keys) return res.status(503).json({ error: "novapid" });
    if (!validSub(sub)) return res.status(400).json({ error: "subscription" });
    const record = { endpoint: address, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, p, types: selected };
    await pipe([["HSET", PUSH_SETTINGS, field, JSON.stringify(record)]]);
    return res.json({ types: selected });
  } catch {
    return res.status(503).json({ error: "unavailable" });
  }
}

export default workspaceRoute(handler);
