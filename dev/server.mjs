// Serveur de dev local : sert le site + /api/* comme Vercel, avec un faux Redis
// en mémoire et (par défaut) des fournisseurs IA simulés. Usage : node dev/server.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { runEveningScript } from "./evening-redis.mjs";
import { runExpiryScript } from "./actis-redis.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +(process.env.PORT || 8780);
const demo = process.argv.includes("--demo");
const onboarding = process.argv.includes("--onboarding");
const localSetupToken = "installation-de-test-locale-012345";
const PUBLIC = path.join(ROOT, "public"); // seul dossier servi (comme Vercel)

// ---- Faux Upstash Redis (sous-ensemble des commandes utilisées)
const store = new Map(), exp = new Map(); // exp : clé → timestamp d'expiration (SET … EX)
function run([op, ...a]) { const k = a[0];
  if (exp.has(k) && exp.get(k) < Date.now()) { store.delete(k); exp.delete(k); }
  const h = () => { if (!store.has(k)) store.set(k, new Map()); return store.get(k); };
  const l = () => { if (!store.has(k)) store.set(k, []); return store.get(k); };
  switch (op.toUpperCase()) {
    case "EVAL": {
      if (k.includes("-- ColocOps receipt basket")) {
        const [, , journal, , , , revision, size, expected, changes] = a;
        if (run(["LLEN", journal]) !== +size || Number(run(["GET", revision]) || 0) !== +expected) return 0;
        for (const change of JSON.parse(changes)) run(change);
        run(["INCR", revision]);
        return 1;
      }
      if (k.includes("-- ColocOps receipt journal")) {
        const [, , journal, shop, ess, size, event, changes] = a;
        const keys = [null, journal, shop, ess];
        const updates = JSON.parse(changes);
        if ((store.get(journal) || []).length !== +size || updates.some(([i, id, before]) => run(["HGET", keys[i], id]) !== before)) return 0;
        for (const [i, id, , after] of updates) run(["HSET", keys[i], id, after]);
        return run(["RPUSH", journal, event]) && 1;
      }
      return +a[1] === 3 ? runExpiryScript(a, run) : runEveningScript(a, run);
    }
    case "HGETALL": { const m = store.get(k); return m ? [...m.entries()].flat() : []; }
    case "HSET": h().set(a[1], a[2]); return 1;
    case "HGET": { const m = store.get(k); return m ? m.get(a[1]) ?? null : null; }
    case "HDEL": { const m = store.get(k); return m ? a.slice(1).reduce((n, field) => n + (m.delete(field) ? 1 : 0), 0) : 0; }
    case "HLEN": { const m = store.get(k); return m ? m.size : 0; }
    case "HINCRBY": {
      const m = h(), value = Number(m.get(a[1]) || 0) + Number(a[2]);
      m.set(a[1], String(value)); return value;
    }
    case "EXPIRE": if (store.has(k)) exp.set(k, Date.now() + 1000 * +a[1]); return store.has(k) ? 1 : 0;
    case "RPUSH": return l().push(a[1]);
    case "LPUSH": l().unshift(a[1]); return l().length;
    case "LTRIM": store.set(k, l().slice(+a[1], +a[2] + 1)); return "OK";
    case "LREM": { const L = store.get(k) || []; const i = L.indexOf(a[2]); if (i < 0) return 0; L.splice(i, 1); return 1; }
    case "LLEN": return (store.get(k) || []).length;
    case "LRANGE": return (store.get(k) || []).slice(+a[1], +a[2] === -1 ? undefined : +a[2] + 1);
    case "INCR": { const v = parseInt(store.get(k) || "0") + 1; store.set(k, String(v)); return v; }
    case "SET": { const o = a.slice(2).map(x => String(x).toUpperCase());
      if (o.includes("NX") && store.has(k)) return null;
      store.set(k, a[1]); const ex = o.indexOf("EX"); if (ex >= 0) exp.set(k, Date.now() + 1000 * +a[2 + ex + 1]); else exp.delete(k); return "OK"; }
    case "GET": return store.get(k) ?? null;
    case "DEL": return store.delete(k) ? 1 : 0;
    default: throw new Error("commande non simulée : " + op);
  } }
const REDIS_PORT = PORT + 10;
if (!demo) http.createServer((req, res) => { let b = ""; req.on("data", d => b += d); req.on("end", () => {
  const cmds = JSON.parse(b); res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(cmds.map(c => { try { return { result: run(c) }; } catch (e) { return { error: e.message }; } })));
}); }).listen(REDIS_PORT, "127.0.0.1");
process.env.COLOC_CODE ||= "demo-local";
if (onboarding) process.env.COLOC_SETUP_TOKEN = localSetupToken;
process.env.KV_REST_API_URL = `http://127.0.0.1:${REDIS_PORT}`; process.env.KV_REST_API_TOKEN = "dev";

// LLM simulé pour le développement. Le diagnostic et le scan n’utilisent aucune clé réelle.
const mockUrl = "https://llm.invalid/v1";
process.env.LLM_API_URL = mockUrl;
process.env.LLM_API_KEY = "local";
process.env.LLM_MODEL = "local";
delete process.env.LLM_FALLBACK_API_URL;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (new URL(url).hostname !== "llm.invalid") return realFetch(url, opts);
  const { messages, response_format: format } = JSON.parse(opts.body);
  const content = messages.at(-1)?.content;
  const text = typeof content === "string" ? content : content?.find(part => part.type === "text")?.text || "";
  const props = format?.json_schema?.schema?.properties || {};
  let answer;
  if (props.lignes) {
    answer = {
      magasin: "Épicerie de démo", date: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()),
      total: 7.47, transcription: "OEUFS X12 | 3,29\nRATATOUILLE | 2,19\nREMISE RATATOUILLE | -0,30\nLIQ VAISS | 2,29",
      lignes: [
        { brut: "OEUFS X12", nom: "Œufs", quantite: 1, unite: "piece", contenance: 12, prix_unitaire: null, prix: 3.29, remise: 0, categorie: "partage", a_verifier: false, emoji: "🥚" },
        { brut: "RATATOUILLE", nom: "Ratatouille", quantite: 1, unite: "g", contenance: 400, prix_unitaire: null, prix: 2.19, remise: 0.30, categorie: "partage", a_verifier: false, emoji: "🍅" },
        { brut: "LIQ VAISS", nom: "Liquide vaisselle", quantite: 1, unite: "piece", contenance: null, prix_unitaire: null, prix: 2.29, remise: 0, categorie: "commun", a_verifier: false, emoji: "🧴" }
      ]
    };
  } else if (props.intent) {
    const item = /(?:manque|ajouter|mettre).*café/i.test(text) ? "café" : null;
    const reply = !item && props.reply ? "Le canapé est en réunion avec les coussins." : null;
    answer = { intent: item ? "add_shopping" : reply ? "conversation" : "help", day: "none", item, ...(props.reply && { reply }) };
  } else if (props.articles) {
    answer = {
      titre: "Le balai prend ses fonctions", chapo: "Le comité de pilotage suit la poussière de près.",
      articles: ["Cuisine", "Salon", "Courses"].map(titre => ({ titre, texte: "Point de situation en attente de confirmation.", emoji: "🧹" })),
      statuts: Object.fromEntries(Object.keys(props.statuts.properties).map(key => [key, "En réunion avec la serpillière."])),
      suggestions: ["Une idée d’activité ?"], pubs: [], emojis: [],
      sondage: { question: "Prochaine activité ?", options: ["Bowling", "Cinéma"] }
    };
  } else {
    answer = { titre: text.slice(0, 60), piece: "Pièce commune", categorie: "reparer", emoji: "🔧" };
  }
  return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
};

const { rewrites = [] } = JSON.parse(fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"));
const destinations = new Map(rewrites.map(({ source, destination }) => [source, new URL(destination, "http://localhost")]));
const handlers = {};
for (const f of fs.readdirSync(path.join(ROOT, "api")).filter(f => f.endsWith(".js")))
  handlers["/api/" + f.replace(/\.js$/, "")] = (await import(path.join(ROOT, "api", f))).default;
const types = { ".css": "text/css; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".html": "text/html; charset=utf-8", ".png": "image/png", ".webmanifest": "application/manifest+json", ".js": "text/javascript", ".json": "application/json", ".md": "text/plain; charset=utf-8", ".svg": "image/svg+xml" };
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname.startsWith("/api/")) {
    if (demo) { res.statusCode = 404; return res.end(); }
    let b = ""; req.on("data", d => b += d); req.on("end", async () => {
      const destination = destinations.get(u.pathname);
      req.query = Object.fromEntries([...u.searchParams, ...(destination ? destination.searchParams : [])]);
      try { req.body = b ? JSON.parse(b) : undefined; } catch { req.body = b; }
      res.status = c => { res.statusCode = c; return res; };
      res.json = o => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); return res; };
      const h = handlers[destination?.pathname ?? u.pathname]; if (!h) { res.statusCode = 404; return res.end(); }
      try { await h(req, res); } catch (e) { res.statusCode = 500; res.end(String(e)); }
    }); return;
  }
  const p = path.join(PUBLIC, u.pathname === "/" ? "index.html" : decodeURIComponent(u.pathname));
  if (!p.startsWith(PUBLIC + path.sep) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.statusCode = 404; return res.end("not found"); }
  res.setHeader("content-type", types[path.extname(p)] || "application/octet-stream"); res.setHeader("cache-control", "no-cache"); res.end(fs.readFileSync(p));
}).listen(PORT, "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${PORT} · ${demo ? "démo sans API" : "Redis et LLM simulés"}`);
  if (onboarding) console.log(`Installation de test · http://127.0.0.1:${PORT}/start.html#creer=${localSetupToken}`);
});
