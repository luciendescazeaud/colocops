import { isPerson } from "../public/household.mjs";
// Validation et rapprochement partagés avec la démo de Facility.
export const RECEIPT_CATEGORIES = ["commun", "partage", "perso"];
export const RECEIPT_UNITS = ["piece", "g", "kg", "L"];
export const RECEIPT_MAX = 80;
export const RECEIPT_TOLERANCE = 5;
export const receiptIdOk = id => typeof id === "string" && /^[a-z0-9-]{8,60}$/.test(id);
export const receiptMoneyOk = n => Number.isSafeInteger(n) && n >= 0 && n <= 999999;
const receiptPersonOk = isPerson;
const receiptText = (s, max) => typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "";
const receiptSensitive = s => /\b(?:carte\s*(?:bancaire|client|fid[eé]lit[eé])|fid[eé]lit[eé]|(?:num[eé]ro|no|n°)\s*(?:de\s+)?carte|pan\s*[:=])\b|(?:\d[\s.*-]*){12,}|[•*]{4,}\s*\d{4}|\b(?:visa|mastercard|cb)\b[^\d]{0,15}\d{4}/i.test(s);
const receiptSafeText = (s, max) => receiptSensitive(String(s || "")) ? "" : receiptText(s, max);
const receiptPositive = n => typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 100000;
const receiptDateOk = s => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const date = new Date(s + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === s;
};
const receiptFold = name => receiptText(name, 180).toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/\p{M}/gu, "");
const receiptKey = name => receiptFold(name).replace(/\([^)]*\)/g, "").replace(/\b\d+[.,]?\d*\s*(?:kg|g|ml|cl|l|rouleaux|pieces?)\b/g, "").replace(/[^a-z0-9 ]/g, " ").trim().split(/\s+/).map(word => word.replace(/([aeiou][a-z])s$/, "$1")).join(" ");
const receiptMatches = (a, b) => {
  const [x, y] = [receiptKey(a), receiptKey(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  const aliases = [
    /^(pq|papier (?:wc|toilette|hygienique))\b/, /^(produit|liquide) vaisselle\b/, /^sacs? poubelle\b/,
    /^pastilles? lave vaisselle\b/, /^essuie tou[t]?\b/, /^(savon|gel) (?:lave )?main\b/
  ];
  if (aliases.some(re => re.test(x) && re.test(y))) return true;
  const generic = /^(oeuf|huile)$/;
  return [x, y].some((short, i, keys) => generic.test(short) && keys[1 - i].startsWith(short + " "));
};

export function receiptCategory(name, essentials = [], { brut = "", categorie } = {}) {
  const f = receiptFold(name + " " + brut);
  const pantry = /^(?:(?:bio|gros|grand|sachet|pot)(?: de)? )*(?:assaisonnements?|paprika|curcuma|cumin|cannelle|curry|muscade|cardamome|herbes (?:de provence|sechees)|melanges? (?:italien|d['’]epices|d['’]herbes)|pate de curry|compotes?)\b/;
  if (pantry.test(receiptFold(name)) || pantry.test(receiptFold(brut))) return "commun";
  if (essentials.some(e => receiptMatches(name, e.n) || receiptMatches(brut, e.n)) ||
      /\b(pq|papier (?:wc|toilette|hygienique)|essuie[ -]?tout|sacs? poubelle|eponges?|lessives?|savons?|liq(?:uide)? vaiss(?:elle)?|lave[ -]?vaisselle|nettoyants? menagers?|javel|sel|poivre|epices?|condiments?|bouillons?|huiles?|vinaigres?|moutarde|ketchup|mayonnaise)\b/.test(f)) return "commun";
  if (/\b(mouchoirs?|lingettes?|demaquill\w*|cotons?[ -]tiges?|dentifrices?|shamp(?:oing|oo)\w*|cosmetiques?|dermophil\w*|(?:baume|stick) (?:a |pour les )?levres?|deodorants?|cremes? (?:pour |de )?(?:les )?(?:mains|visage|corps))\b/.test(f)) return "perso";
  if (/\b(oeufs?|poulets?|volaille|jambon|lardons?|boeuf|pommes?|tomates?|epinards?|citrons?|riz|pates|semoule|parmesan|parmigiano|pesto|ratatouille|lait|yaourts?|fromages?|beurre|pain)\b/.test(f)) return "partage";
  return categorie === "partage" ? "partage" : "perso";
}

function receiptName(name, brut) {
  const f = receiptFold(brut + " " + name);
  if (/\bloue\b.*\bcuit\b/.test(f) && !/\boeufs?\b/.test(f)) return "Poulet cuit";
  if (/\bdermophil\w*\b/.test(f) && /\b(stick|levres?)\b/.test(f)) return "Stick à lèvres";
  if (/\blingettes?\b/.test(f)) return "Lingettes";
  return name.replace(/\s+(?:n[°º]|num[ée]ro)\s*\d+$/i, "");
}

export function receiptCheck(ticket) {
  const lines = ticket.lignes || [];
  const doubtful = lines.map((x, i) => {
    const discount = x.remise;
    const invalid = x.a_verifier === true || !receiptSafeText(x.nom, 75) || !receiptPositive(x.quantite) || !RECEIPT_UNITS.includes(x.unite) ||
      !receiptMoneyOk(x.prix) || !receiptMoneyOk(discount) || discount > x.prix ||
      !RECEIPT_CATEGORIES.includes(x.categorie) ||
      (x.contenance != null && !receiptPositive(x.contenance)) ||
      (x.prix_unitaire != null && !receiptMoneyOk(x.prix_unitaire));
    const inconsistent = !invalid && x.prix_unitaire != null && Math.abs(Math.round(x.prix_unitaire * x.quantite) - x.prix) > RECEIPT_TOLERANCE;
    return invalid || inconsistent ? i : -1;
  }).filter(i => i >= 0);
  const sum = lines.reduce((n, x) => n + (receiptMoneyOk(x.prix) ? x.prix : 0) - (receiptMoneyOk(x.remise) ? x.remise : 0), 0);
  const delta = receiptMoneyOk(ticket.total) ? ticket.total - sum : null;
  const complete = Boolean(receiptSafeText(ticket.magasin, 65) && receiptDateOk(ticket.date) && lines.length && lines.length <= RECEIPT_MAX);
  return { sum, delta, doubtful, ok: complete && !doubtful.length && delta !== null && Math.abs(delta) <= RECEIPT_TOLERANCE && (sum > 0 || ticket.total === 0) };
}

export function validateReceipt(draft, p, id, t) {
  if (!receiptPersonOk(p) || !receiptIdOk(id) || !draft || !Array.isArray(draft.lignes) ||
      draft.lignes.length > RECEIPT_MAX || draft.lignes.some(x => !x || typeof x !== "object") || !receiptCheck(draft).ok) return null;
  const ids = new Set();
  const lignes = draft.lignes.map((x, i) => {
    const lid = x.id === undefined ? `ligne-${i + 1}` : x.id;
    if (typeof lid !== "string" || !/^[a-z0-9-]{1,32}$/.test(lid) || ids.has(lid)) return null;
    ids.add(lid);
    return {
      id: lid, brut: receiptSafeText(x.brut, 85), nom: receiptSafeText(x.nom, 75), quantite: x.quantite,
      unite: x.unite, contenance: x.contenance ?? null, prix_unitaire: x.prix_unitaire ?? null,
      prix: x.prix, remise: x.remise, categorie: x.categorie, emoji: [...receiptText(x.emoji, 12)].slice(0, 3).join("")
    };
  });
  if (lignes.some(x => !x)) return null;
  return { id, p, t, magasin: receiptSafeText(draft.magasin, 65), date: draft.date, total: draft.total, lignes };
}

export function receiptFromExtraction(value, essentials) {
  if (!value || !Array.isArray(value.lignes)) return null;
  const cents = x => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 9999.99 ? Math.round(x * 100) : null;
  const lignes = value.lignes.filter(x => x && typeof x === "object" &&
    !receiptSensitive(String(x.brut || "") + " " + String(x.nom || ""))).slice(0, RECEIPT_MAX).map((x, i) => {
    const brut = receiptSafeText(x.brut, 85), proposed = receiptSafeText(x.nom, 75);
    const unknown = !proposed || /^(?:article |produit )?(?:inconnu|illisible|a verifier)(?:\.?\s*)$/.test(receiptFold(proposed));
    const nom = receiptName(unknown ? "" : proposed, brut);
    return {
      id: `ligne-${i + 1}`, brut, nom: nom || brut.slice(0, 75),
      quantite: receiptPositive(x.quantite) ? x.quantite : null, unite: RECEIPT_UNITS.includes(x.unite) ? x.unite : "piece",
      contenance: receiptPositive(x.contenance) ? x.contenance : null, prix_unitaire: cents(x.prix_unitaire),
      prix: cents(x.prix), remise: cents(x.remise) ?? 0, categorie: receiptCategory(nom, essentials, { brut, categorie: x.categorie }),
      ...((x.a_verifier === true || unknown && !nom) && { a_verifier: true }),
      emoji: [...receiptText(x.emoji, 12)].slice(0, 3).join("")
    };
  });
  const draft = { magasin: receiptSafeText(value.magasin, 65), date: receiptDateOk(value.date) ? value.date : "", total: cents(value.total), lignes };
  restoreReceiptLines(draft, value.transcription, essentials);
  draft.lignes = groupReceiptPieces(draft.lignes);
  return draft;
}

const printedProduct = text => receiptFold(text).replace(/[^a-z0-9]+/g, " ").trim();

// Les noms relus sont propres à une enseigne et à un libellé imprimé complet.
export function receiptApplyNames(draft, tickets, essentials = []) {
  const store = printedProduct(draft.magasin);
  if (!store) return draft;
  const names = new Map();
  for (const ticket of tickets) {
    if (printedProduct(ticket.magasin) !== store) continue;
    const current = new Map();
    for (const line of ticket.lignes) {
      const label = printedProduct(line.brut);
      if (!/[a-z]/.test(label) || !receiptSafeText(line.nom, 75) || label === printedProduct(line.nom)) continue;
      if (!current.has(label)) current.set(label, line.nom);
      else if (printedProduct(current.get(label)) !== printedProduct(line.nom)) current.set(label, "");
    }
    for (const [label, name] of current) if (!names.has(label)) names.set(label, name);
  }
  for (const line of draft.lignes) {
    const name = names.get(printedProduct(line.brut));
    if (name && printedProduct(line.nom) !== printedProduct(name)) {
      line.nom = name;
      line.emoji = "";
      line.categorie = receiptCategory(name, essentials, line);
    }
  }
  return draft;
}

function receiptRepeatKey(line) {
  const { brut, nom, quantite, unite, prix, remise, contenance, prix_unitaire, categorie } = line;
  if (!printedProduct(brut) || unite !== "piece" || !Number.isSafeInteger(quantite) || quantite < 1 ||
      !receiptMoneyOk(prix) || !receiptMoneyOk(remise) || remise > prix || prix % quantite || remise % quantite ||
      (prix_unitaire != null && prix_unitaire !== prix / quantite)) return null;
  return JSON.stringify([printedProduct(brut), receiptFold(nom), categorie, prix / quantite, remise / quantite,
    contenance == null ? null : contenance / quantite]);
}

function groupReceiptPieces(lines) {
  const grouped = new Map(), output = [];
  for (const line of lines) {
    const key = receiptRepeatKey(line);
    const prior = grouped.get(key);
    if (!prior || !receiptMoneyOk(prior.prix + line.prix) || !receiptPositive(prior.quantite + line.quantite) ||
        (prior.contenance != null && !receiptPositive(prior.contenance + line.contenance))) {
      if (key) grouped.set(key, line);
      output.push(line);
      continue;
    }
    prior.prix += line.prix;
    prior.remise += line.remise;
    prior.quantite += line.quantite;
    prior.prix_unitaire = prior.prix / prior.quantite;
    if (prior.contenance != null) prior.contenance += line.contenance;
    if (line.a_verifier) prior.a_verifier = true;
  }
  return output;
}

function restoreReceiptLines(draft, transcription, essentials) {
  const { delta } = receiptCheck(draft);
  if (typeof transcription !== "string" || delta === null || delta <= RECEIPT_TOLERANCE || draft.lignes.some(line => line.prix == null)) return;

  const rows = [];
  for (const row of transcription.slice(0, 14000).split("\n")) {
    const match = row.trim().match(/^([^|]+?)\s*\|\s*(\d{1,4})[,.](\d{2})\s*€?$/);
    if (!match) continue;
    const brut = receiptSafeText(match[1], 85);
    const normalized = receiptFold(brut);
    if (!/[a-z]/.test(normalized) || /^(?:total|sous[ -]?total|montant|remise|reduction|tva|paiement|rendu|especes|carte|avantage|solde)\b/.test(normalized) ||
        /^articles?$|^nombre d.articles?\b/.test(normalized) ||
        /\b\d+\s*[x×]\s*\d+/.test(normalized)) continue;
    rows.push({ brut, prix: Number(match[2]) * 100 + Number(match[3]) });
  }

  // Consomme les occurrences imprimées une à une avec leur prix, ou un groupe déjà extrait.
  for (const line of draft.lignes) {
    const label = printedProduct(line.brut);
    let index = rows.findIndex(row => label && printedProduct(row.brut) === label && row.prix === line.prix);
    if (index < 0) index = rows.findIndex(row => row.prix === line.prix && receiptMatches(row.brut, line.nom));
    if (index >= 0) {
      rows.splice(index, 1);
      continue;
    }
    const unit = line.prix / line.quantite;
    const matching = rows.filter(row => label && printedProduct(row.brut) === label && row.prix === unit);
    if (!receiptRepeatKey(line) || line.quantite < 2 || matching.length < line.quantite) return;
    for (const row of matching.slice(0, line.quantite)) rows.splice(rows.indexOf(row), 1);
  }

  if (!rows.length || draft.lignes.length + rows.length > RECEIPT_MAX ||
      rows.reduce((sum, row) => sum + row.prix, 0) !== delta) return;
  for (const { brut, prix } of rows) {
    const known = draft.lignes.find(line => receiptRepeatKey(line) && printedProduct(line.brut) === printedProduct(brut) &&
      line.prix / line.quantite === prix && !line.remise);
    const nom = known?.nom || receiptName("", brut) || brut.slice(0, 75);
    draft.lignes.push({
      id: `ligne-${draft.lignes.length + 1}`, brut, nom, quantite: 1, unite: "piece",
      contenance: known?.contenance == null ? null : known.contenance / known.quantite,
      prix_unitaire: null, prix, remise: 0, categorie: known?.categorie || receiptCategory(nom, essentials, { brut }),
      a_verifier: true, emoji: known?.emoji || ""
    });
  }
}

export function receiptBasket(ticket, shop, essentials) {
  const bought = new Set(), stocked = new Set();
  for (const line of ticket.lignes) {
    const ess = Object.values(essentials).find(x => receiptMatches(x.n, line.nom));
    const todo = Object.values(shop).find(x => !x.bought && !bought.has(x.id) &&
      (receiptMatches(x.txt, line.nom) || ess && x.ess === ess.id));
    if (todo) bought.add(todo.id);
    if (ess) stocked.add(ess.id);
    if (todo?.ess && essentials[todo.ess]) stocked.add(todo.ess);
  }
  return {
    shop: [...bought].map(id => ({ ...shop[id], bought: { p: ticket.p, t: ticket.t } })),
    ess: [...stocked].map(id => ({ ...essentials[id], s: "ok", by: ticket.p, ts: ticket.t }))
  };
}

export function receiptExample(date) {
  return {
    magasin: "Épicerie de démo", date, total: 747,
    lignes: [
      { brut: "OEUFS PLEIN AIR X12", nom: "Œufs plein air", quantite: 1, unite: "piece", contenance: 12, prix_unitaire: 329, prix: 329, remise: 0, categorie: "partage", emoji: "🥚" },
      { brut: "RATATOUILLE 400G", nom: "Ratatouille", quantite: 1, unite: "g", contenance: 400, prix_unitaire: 219, prix: 219, remise: 30, categorie: "partage", emoji: "🍅" },
      { brut: "LIQ VAISS CITRON", nom: "Liquide vaisselle", quantite: 1, unite: "piece", contenance: null, prix_unitaire: 229, prix: 229, remise: 0, categorie: "commun", emoji: "🧴" }
    ].map((line, i) => ({ ...line, id: `ligne-${i + 1}` }))
  };
}
