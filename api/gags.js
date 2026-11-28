import { workspaceRoute } from "../lib/workspaces.js";
import { isPerson } from "../lib/workspace-context.js";
// Running gags : POST {a:"add", p, txt} (sans IA : depuis la liste ou quand Assistant est indisponible) · {a:"del", p, id}
// N'importe quel coloc peut ajouter ou retirer. Lecture dans GET /api/state (champ "gags").
import { pipe, checkCode, body, hasDb, currentWeek } from "../lib/db.js";
import { saveGag, cleanGag, isVague } from "../lib/gags.js";

const isP = isPerson;

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const b = body(req);
  if (!isP(b.p)) return res.status(400).json({ error: "bad" });
  try {
    if (b.a === "add") {
      const r = await saveGag(pipe, b.p, b.txt, currentWeek(), "app");
      if (r.error) return res.status(400).json({ error: r.error });
      return res.json({ ok: true, gag: r.gag, e: r.e });
    }
    if (b.a === "edit") { // corriger une vanne (n'importe quel coloc)
      if (typeof b.id !== "string" || b.id.length > 24) return res.status(400).json({ error: "bad" });
      const txt = cleanGag(b.txt);
      if (txt.length < 5 || isVague(txt)) return res.status(400).json({ error: "vague" });
      const [cur] = await pipe([["HGET", "colocops:gags", b.id]]);
      let g = null; try { g = JSON.parse(cur); } catch {}
      if (!g) return res.status(404).json({ error: "notfound" });
      Object.assign(g, { txt, src: "edit", by: b.p, te: Date.now() });
      await pipe([["HSET", "colocops:gags", b.id, JSON.stringify(g)]]);
      return res.json({ ok: true, gag: g });
    }
    if (b.a === "del") {
      if (typeof b.id !== "string" || b.id.length > 24) return res.status(400).json({ error: "bad" });
      const [n] = await pipe([["HDEL", "colocops:gags", b.id]]);
      return n ? res.json({ ok: true }) : res.status(404).json({ error: "notfound" });
    }
    return res.status(400).json({ error: "action" });
  } catch (err) {
    return res.status(500).json({ error: String(err && err.message || err) });
  }
}

export default workspaceRoute(handler);
