// Badges de la semaine : logique pure, utilisée par le front (classement, annonces dans le fil) et par api/une.js
// (récap du dimanche, semaine terminée). Le front en garde une copie identique (bloc <badge-logic>, test dans dev/badges.test.mjs).
// ctx = {tasks: entrées « task » de la semaine, log: toutes les entrées, done: hash done, sdbOf(p), present(p): soirs « là »,
//        filledAll(p), fix, shop, react, cmt, gags, rentTs(p), dom(ts), swaps, w, inW(t)}
const BADGE_DEFS = [
  ["masterclass", "🎓", "Masterclass", "5 exploits dans la semaine", (p, c) => c.tasks.filter(e => e.p === p).length >= 5],
  ["serpilleur", "🧽", "Serpilleur fou", "3 serpillières dans la semaine", (p, c) => c.tasks.filter(e => e.p === p && /Serpill/.test(e.txt)).length >= 3],
  ["prod", "🚀", "Livré en production", "Tâche validée et confirmée par 2 colocs", (p, c) => { const d = c.done[p]; return !!(d && (d.acks || []).length >= 2); }],
  ["cbo", "🛁", "Chief Bathroom Officer certifié", "Salle de bain faite", (p, c) => { const k = c.sdbOf(p); return !!(k && c.done["sdb:" + k]); }],
  ["usufruit", "🏛️", "Usufruit", "Les 7 soirs de la semaine remplis", (p, c) => c.filledAll(p)],
  ["disjoncteur", "🔌", "Disjoncteur", "A réglé un truc de la liste « À réparer »", (p, c) => c.fix.some(x => x.status === "done" && x.by === p && c.inW(x.ts || 0))],
  ["supply", "🛒", "Supply Chain Hero", "3 courses achetées dans la semaine", (p, c) => c.shop.filter(x => x.bought && x.bought.p === p && c.inW(x.bought.t)).length >= 3],
  ["influenceur", "📣", "Influenceur", "5 réactions reçues sur ses posts", (p, c) => Object.keys(c.react).filter(k => +k.split("|")[0].split("-")[1] === p && +k.split("|")[1] !== p).length >= 5],
  ["thought", "💬", "Thought leader", "3 commentaires publiés", (p, c) => c.cmt.filter(x => x.p === p).length >= 3],
  ["lore", "📚", "Gardien du lore", "A ajouté une vanne corpo", (p, c) => c.gags.some(g => g.p === p && c.inW(g.t))],
  ["armistice", "💸", "Avant l'armistice", "Loyer payé avant le 28", (p, c) => { const t = c.rentTs(p); return t > 0 && c.dom(t) < 28; }],
  ["breton", "🚆", "Breton", "A échangé sa semaine", (p, c) => c.swaps.some(x => x.s === "ok" && x.from === p && (x.w === c.w || x.w === c.w + 1))],
];
function badgesFor(p, c) { return BADGE_DEFS.filter(b => { try { return b[4](p, c); } catch { return false; } }); }
export { BADGE_DEFS, badgesFor };
