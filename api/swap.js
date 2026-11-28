import { workspaceRoute } from "../lib/workspaces.js";
import { isPerson } from "../lib/workspace-context.js";
// Mode absent / échange de semaines.
// POST {a:"swap", p, w} (w = semaine en cours ou suivante) · {a:"swapok", p, id} · {a:"swapdel", p, id}
// Stockage : hash colocops:swaps (id → demande JSON). Lecture dans GET /api/state (champ "swaps").
// Chaque demande / acceptation / annulation d'un échange accepté publie une entrée kind:"swap" dans le fil de la semaine.
import { pipe, checkCode, body, hasDb, currentWeek } from "../lib/db.js";
import { applySwap } from "../lib/swap.js";

const isP = isPerson;

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const b = body(req);
  if (!isP(b.p) || !["swap", "swapok", "swapdel"].includes(b.a)) return res.status(400).json({ error: "bad" });
  if (b.a !== "swap" && (typeof b.id !== "string" || b.id.length > 24)) return res.status(400).json({ error: "bad" });
  try {
    const cur = currentWeek(), now = Date.now();
    const [raw] = await pipe([["HGETALL", "colocops:swaps"]]);
    const before = {};
    for (let i = 0; i + 1 < (raw || []).length; i += 2) { try { const v = JSON.parse(raw[i + 1]); if (v && v.id) before[raw[i]] = v; } catch {} }
    const r = applySwap(Object.values(before), b, b.p, now, cur, () => now.toString(36) + Math.random().toString(36).slice(2, 5));
    if (r.error) return res.status(r.error === "notfound" ? 404 : r.error === "forbidden" ? 403 : 400).json({ error: r.error });
    const after = Object.fromEntries(r.swaps.map(s => [s.id, s]));
    const cmds = [];
    for (const k of Object.keys(before)) if (!after[k]) cmds.push(["HDEL", "colocops:swaps", k]);
    for (const [k, v] of Object.entries(after)) if (JSON.stringify(before[k]) !== JSON.stringify(v)) cmds.push(["HSET", "colocops:swaps", k, JSON.stringify(v)]);
    let e = null;
    if (r.log) {
      e = { t: now, p: b.p, kind: "swap", txt: r.log, to: r.item && r.item.s === "ok" ? r.item.from : null };
      const K = `colocops:w:${cur}:log`;
      cmds.push(["LPUSH", K, JSON.stringify(e)], ["LTRIM", K, 0, 199], ["EXPIRE", K, 60 * 864e2]);
    }
    // Historique des échanges (les échanges terminés ou annulés disparaissent de colocops:swaps) : 50 derniers événements
    const ref = r.item || before[b.id];
    if (ref) cmds.push(["LPUSH", "colocops:swaplog", JSON.stringify({ t: now, a: b.a, by: b.p, from: ref.from, to: r.item ? r.item.to : ref.to, w: ref.w, wasOk: b.a === "swapdel" && ref.s === "ok" })], ["LTRIM", "colocops:swaplog", 0, 49]);
    if (cmds.length) await pipe(cmds);
    return res.json({ ok: true, swaps: r.swaps, e });
  } catch (err) {
    return res.status(500).json({ error: String(err && err.message || err) });
  }
}

export default workspaceRoute(handler);
