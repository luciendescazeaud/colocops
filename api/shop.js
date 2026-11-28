import { workspaceRoute, recordFirstAction } from "../lib/workspaces.js";
import { isPerson } from "../lib/workspace-context.js";
// Courses partagées + essentiels à checker (onglet Facility).
// POST {a, p, …} : trip {on} (« Je suis aux courses », 15 min) · add {txt} · buy {id} (bascule acheté) · del {id} · clear (efface les achetés)
//                  ess {id, s:"ok"|"low"|"out"} · essadd {n, e?} · essdel {id}
// Stockage : hash colocops:shop (id → article JSON), hash colocops:ess (id → essentiel JSON, liste de départ posée une fois
// via colocops:ess:seeded). Lecture dans GET /api/state (champs "shop" et "ess"). Logique dans lib/shop.js.
import { pipe, checkCode, body, hasDb } from "../lib/db.js";
import { applyShop, clean, seedEss } from "../lib/shop.js";
import { BASKET_VERSION_KEY, LEDGER_KEY, writeBasketAt } from "../lib/receipt-redis.js";

const isP = isPerson;
const parseHash = arr => {
  const o = {};
  for (let i = 0; i + 1 < (arr || []).length; i += 2) { try { const v = JSON.parse(arr[i + 1]); if (v && v.id) o[arr[i]] = v; } catch {} }
  return o;
};

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const b = body(req);
  if (!isP(b.p)) return res.status(400).json({ error: "bad" });
  const requestId = b.a === "add" ? b.requestId : undefined;
  if (requestId !== undefined && (typeof requestId !== "string" || !/^[a-z0-9-]{12,24}$/.test(requestId))) {
    return res.status(400).json({ error: "bad" });
  }
  if (["buy", "del", "ess", "essdel"].includes(b.a) && (typeof b.id !== "string" || b.id.length > 24)) return res.status(400).json({ error: "bad" });
  try {
    if (b.a === "trip") { // « Je suis aux courses » : visible 15 min par tous
      if (typeof b.on !== "boolean") return res.status(400).json({ error: "bad" });
      const [cur] = await pipe([["GET", "colocops:shoptrip"]]);
      let t0 = null; try { t0 = JSON.parse(cur); } catch {}
      if (!b.on) { if (t0 && t0.p === b.p) await pipe([["DEL", "colocops:shoptrip"]]); return res.json({ ok: true, trip: t0 && t0.p !== b.p ? t0 : null }); }
      const trip = { p: b.p, t: Date.now() };
      await pipe([["SET", "colocops:shoptrip", JSON.stringify(trip), "EX", 900]]);
      return res.json({ ok: true, trip });
    }
    let desired = typeof b.on === "boolean" ? b.on : undefined;
    for (let attempt = 0; attempt < 4; attempt++) {
      const [ledgerLength, basketVersion, rawShop, rawEss, seeded, rawTrip] = await pipe([
        ["LLEN", LEDGER_KEY], ["GET", BASKET_VERSION_KEY], ["HGETALL", "colocops:shop"], ["HGETALL", "colocops:ess"], ["GET", "colocops:ess:seeded"], ["GET", "colocops:shoptrip"]
      ]);
      let trip = null; try { trip = JSON.parse(rawTrip); } catch {}
      const shop = parseHash(rawShop), now = Date.now();
      let ess = parseHash(rawEss);
      if (requestId && shop[requestId]) {
        const item = shop[requestId];
        if (item.p !== b.p || item.txt !== clean(b.txt, 80)) return res.status(409).json({ error: "conflict" });
        return res.json({ ok: true, trip, dup: true, shop: Object.values(shop), ess: Object.values(ess) });
      }
      const before = { ess: Object.fromEntries(Object.entries(ess).map(([k, v]) => [k, JSON.stringify(v)])) };
      const beforeShop = Object.fromEntries(Object.entries(shop).map(([k, v]) => [k, JSON.stringify(v)]));
      const cmds = [];
      if (!Object.keys(ess).length && !seeded) { // liste d'essentiels pas encore posée
        ess = Object.fromEntries(seedEss(now).map(x => [x.id, x]));
        cmds.push(["SET", "colocops:ess:seeded", "1"]);
      }
      const current = b.a === "buy" ? shop[b.id] : null;
      if (current && desired === undefined) desired = !current.bought;
      const same = current && Boolean(current.bought) === desired;
      const r = same ? { item: current } : applyShop(shop, ess, b, b.p, now, () => requestId || now.toString(36) + Math.random().toString(36).slice(2, 6));
      if (r.error) return res.status(r.error === "notfound" ? 404 : 400).json({ error: r.error });
      // N'écrire que ce qui a changé
      for (const [k, v] of Object.entries(shop)) if (beforeShop[k] !== JSON.stringify(v)) cmds.push(["HSET", "colocops:shop", k, JSON.stringify(v)]);
      for (const k of Object.keys(beforeShop)) if (!shop[k]) cmds.push(["HDEL", "colocops:shop", k]);
      for (const [k, v] of Object.entries(ess)) if (before.ess[k] !== JSON.stringify(v)) cmds.push(["HSET", "colocops:ess", k, JSON.stringify(v)]);
      for (const k of Object.keys(before.ess)) if (!ess[k]) cmds.push(["HDEL", "colocops:ess", k]);
      if (cmds.length && !await writeBasketAt(ledgerLength, Number(basketVersion || 0), cmds)) continue;
      if (b.a === "add") await recordFirstAction();
      return res.json({ ok: true, trip, dup: !!r.dup, shop: Object.values(shop), ess: Object.values(ess) });
    }
    return res.status(409).json({ error: "retry" });
  } catch (err) {
    return res.status(500).json({ error: String(err && err.message || err) });
  }
}

export default workspaceRoute(handler);
