// Courses partagées + essentiels : logique pure, utilisée par api/shop.js.
// Le front en garde une copie (bloc COURSES de index.html) pour le mode démo.
//   Article  : {id, t, p, txt, ess?, bought: null | {p, t}}
//   Essentiel: {id, n, e, s: "ok"|"low"|"out", by?, ts?}
// Un essentiel « bientôt vide » ou « manque » ajoute son article à la liste ; l'acheter ou le retirer (×) le remet à « ok ».

export const ESS_SEED = [
  { n: "PQ", e: "🧻" }, { n: "Produit vaisselle", e: "🧴" }, { n: "Éponges", e: "🧽" },
  { n: "Sacs poubelle 50 L", e: "🗑️" }, { n: "Pastilles lave-vaisselle", e: "🫧" }, { n: "Lessive", e: "🧺" },
  { n: "Savon lave-mains", e: "🧼" }, { n: "Essuie-tout", e: "🧻" }, { n: "Produit serpillière", e: "🪣" },
  { n: "Vinaigre", e: "🫙" }, { n: "Sel", e: "🧂" }, { n: "Huile", e: "🫒" }
];
export const SHOP_MAX = 100, ESS_MAX = 30;
export const ESS_STATUS = ["ok", "low", "out"];
export const clean = (s, n) => String(s || "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const fold = s => clean(s, 200).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const seedEss = t => ESS_SEED.map((x, i) => ({ id: "e" + i, ...x, s: "ok", ts: t }));

// Applique une action. Renvoie {error} ou {shop, ess, changed:{item?, ess?}} (états modifiés en place).
export function applyShop(shop, ess, b, p, now, newId) {
  const items = Object.values(shop);
  const openFor = id => items.filter(x => x.ess === id && !x.bought);
  switch (b.a) {
    case "add": {
      const txt = clean(b.txt, 80);
      if (txt.length < 2) return { error: "bad" };
      const same = items.find(x => !x.bought && fold(x.txt) === fold(txt));
      if (same) return { shop, ess, dup: true, item: same };
      if (items.length >= SHOP_MAX) return { error: "full" };
      const item = { id: newId(), t: now, p, txt, bought: null };
      shop[item.id] = item;
      return { shop, ess, item };
    }
    case "buy": {
      const x = shop[b.id];
      if (!x) return { error: "notfound" };
      x.bought = x.bought ? null : { p, t: now };
      if (x.bought && x.ess && ess[x.ess]) Object.assign(ess[x.ess], { s: "ok", by: p, ts: now });
      return { shop, ess, item: x };
    }
    case "del": {
      const x = shop[b.id];
      if (!x) return { error: "notfound" };
      // Retirer un article venu d'un essentiel = « plus besoin » : l'essentiel repasse à OK
      if (x.ess && !x.bought && ess[x.ess] && ess[x.ess].s !== "ok") Object.assign(ess[x.ess], { s: "ok", by: p, ts: now });
      delete shop[b.id];
      return { shop, ess };
    }
    case "clear": {
      items.filter(x => x.bought).forEach(x => delete shop[x.id]);
      return { shop, ess };
    }
    case "ess": {
      const e = ess[b.id];
      if (!e || !ESS_STATUS.includes(b.s)) return { error: e ? "bad" : "notfound" };
      Object.assign(e, { s: b.s, by: p, ts: now });
      if (b.s === "ok") openFor(e.id).forEach(x => delete shop[x.id]);
      else if (!openFor(e.id).length && Object.keys(shop).length < SHOP_MAX) {
        const item = { id: newId(), t: now, p, txt: e.n, ess: e.id, bought: null };
        shop[item.id] = item;
      }
      return { shop, ess, ess1: e };
    }
    case "essadd": {
      const n = clean(b.n, 40);
      if (n.length < 2) return { error: "bad" };
      if (Object.values(ess).some(x => fold(x.n) === fold(n))) return { error: "dup" };
      if (Object.keys(ess).length >= ESS_MAX) return { error: "full" };
      const e = { id: "e" + newId(), n, e: [...clean(b.e, 8)].slice(0, 2).join("") || "📦", s: "ok", by: p, ts: now };
      ess[e.id] = e;
      return { shop, ess, ess1: e };
    }
    case "essdel": {
      if (!ess[b.id]) return { error: "notfound" };
      openFor(b.id).forEach(x => delete shop[x.id]);
      delete ess[b.id];
      return { shop, ess };
    }
  }
  return { error: "action" };
}
