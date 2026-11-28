import { workspaceRoute } from "../lib/workspaces.js";
import { isPerson } from "../lib/workspace-context.js";
// « À réparer / à ranger » : liste partagée et permanente (hash colocops:fix, id → JSON).
// POST {a:"add", p, txt} → le fournisseur IA en fait une fiche propre (repli mots-clés) ;
// POST {a:"status", p, id, s:"todo"|"proprio"|"done"} ; POST {a:"del", p, id}.
// La lecture se fait dans GET /api/state (champ "fix").
import { pipe, checkCode, body, hasDb } from "../lib/db.js";
import { chat, hasKey } from "../lib/llm.js";

const ROOMS = ["Cuisine", "Salon", "Salle de bain", "Toilettes", "Entrée", "Chambres", "Cave", "Escalier", "Autre"];
const CATS = ["reparer", "acheter", "ranger"];
const STATUS = ["todo", "proprio", "done"];
const isP = isPerson;
const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const fold = s => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const KEY = "colocops:fix";
const MAX = 80;


function guess(txt) {
  const f = fold(txt);
  const room = [["Cuisine", /(cuisine|frigo|four|plaque|evier|hotte|micro-onde|lave-vaisselle)/], ["Salle de bain", /(salle de bain|douche|lavabo|baignoire|miroir)/],
    ["Toilettes", /(toilette|wc|chasse d.eau)/], ["Salon", /(salon|canape|tele|table basse)/], ["Entrée", /(entree|chaussure|porte d.entree|paillasson)/],
    ["Cave", /(cave)/], ["Escalier", /(escalier)/], ["Chambres", /(chambre|lit\b)/]].find(([, re]) => re.test(f));
  const cat = /(acheter|racheter|commander|manque|plus de\b)/.test(f) ? "acheter" : /(ranger|traine|qui traine|encombr|deplacer|jeter)/.test(f) ? "ranger" : "reparer";
  const title = clean(txt, 60).replace(/^./, c => c.toUpperCase());
  return { title, room: room ? room[0] : "Autre", cat, emoji: { reparer: "🔧", acheter: "🛒", ranger: "📦" }[cat], src: "auto" };
}

async function askAI(txt) {
  const sys = `Tu tiens la liste « À réparer / à acheter / à ranger » d’une colocation. Le texte reçu décrit une action à organiser.
On te donne une note écrite en vrac. Transforme-la en fiche propre :
- "titre" : 2 à 7 mots, clair, sans faute, première lettre en majuscule, sans point final (ex. « Chasse d'eau qui fuit », « Ampoule du couloir grillée »).
- "piece" : la pièce concernée.
- "categorie" : "reparer" (cassé, en panne, qui fuit…), "acheter" (à acheter ou remplacer), ou "ranger" (objet qui traîne, à déplacer, à jeter).
- "emoji" : un seul emoji qui représente l'objet.
Réponds uniquement avec le JSON demandé.`;
  const schema = {
    type: "object", additionalProperties: false,
    properties: {
      titre: { type: "string" },
      piece: { type: "string", enum: ROOMS },
      categorie: { type: "string", enum: CATS },
      emoji: { type: "string" }
    },
    required: ["titre", "piece", "categorie", "emoji"]
  };
  const { status, json: o } = await chat({
    system: sys,
    messages: [{ role: "user", text: txt }],
    schema: { name: "fix", schema }, maxTokens: 200
  }, { feature: "fix" });
  if (status !== 200) return null;
  const title = clean(o && o.titre, 60);
  if (!title) return null;
  return {
    title, room: ROOMS.includes(o.piece) ? o.piece : "Autre",
    cat: CATS.includes(o.categorie) ? o.categorie : "reparer",
    emoji: [...String(o.emoji || "")].slice(0, 2).join("") || "🔧", src: "ai"
  };
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const b = body(req);
  const p = b.p;
  if (!isP(p)) return res.status(400).json({ error: "bad" });

  try {
    if (b.a === "add") {
      const txt = clean(b.txt, 160);
      if (txt.length < 3) return res.status(400).json({ error: "bad" });
      const [rl, n] = await pipe([["SET", `colocops:fix:rl:${p}`, "1", "NX", "EX", 15], ["HLEN", KEY]]);
      if (rl !== "OK") return res.json({ limited: "rate" });
      if (n >= MAX) return res.status(400).json({ error: "full" });
      let c = null;
      if (hasKey()) {
        const day = new Date().toISOString().slice(0, 10);
        const DAILY = parseInt(process.env.CHAT_DAILY_LIMIT || "60", 10);
        const [q] = await pipe([["INCR", `colocops:chat:d:${day}`], ["EXPIRE", `colocops:chat:d:${day}`, 172800]]);
        if (q <= DAILY) { try { c = await askAI(txt); } catch { c = null; } }
      }
      if (!c) c = guess(txt);
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const item = { id, t: Date.now(), p, raw: txt, ...c, status: "todo", ts: Date.now() };
      await pipe([["HSET", KEY, id, JSON.stringify(item)]]);
      return res.json({ ok: true, item });
    }

    const id = clean(b.id, 24);
    if (!id) return res.status(400).json({ error: "bad" });
    const [cur] = await pipe([["HGET", KEY, id]]);
    let o = null; try { o = JSON.parse(cur); } catch {}
    if (!o) return res.status(404).json({ error: "notfound" });

    if (b.a === "status") {
      if (!STATUS.includes(b.s)) return res.status(400).json({ error: "bad" });
      o.status = b.s; o.ts = Date.now(); o.by = p;
      await pipe([["HSET", KEY, id, JSON.stringify(o)]]);
      return res.json({ ok: true, item: o });
    }
    if (b.a === "del") {
      await pipe([["HDEL", KEY, id]]);
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: "action" });
  } catch (err) {
    return res.status(500).json({ error: String(err && err.message || err) });
  }
}

export default workspaceRoute(handler);
