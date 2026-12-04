import { receiptCategory, receiptMoneyOk, RECEIPT_TOLERANCE } from "../../lib/receipt.js";
import { ESS_SEED } from "../../lib/shop.js";

const folded = text => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();
const cents = n => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 9999.99 ? Math.round(n * 100) : null;
const betweenWords = (haystack, needle) => needle.length > 4 && ` ${haystack} `.includes(` ${needle} `);

function nameMatches(text, labels) {
  const key = folded(text);
  return Boolean(key) && labels.some(label => key === label || betweenWords(key, label));
}

function referenceGroups(ticket) {
  const groups = new Map();
  for (const line of ticket.lignes) {
    const key = folded(line.brut);
    if (!groups.has(key)) groups.set(key, {
      key, names: [line.nom, ...line.alias].filter(Boolean).map(folded), category: line.categorie,
      gross: 0, discount: 0, weight: 0, units: 0, predictions: []
    });
    const group = groups.get(key);
    group.gross += line.prix;
    group.discount += line.remise;
    if (line.poids) group.weight += line.poids;
    else group.units++;
  }
  return [...groups.values()];
}

function pickGroup(groups, prediction) {
  const raw = folded(prediction.brut);
  const exact = groups.find(group => group.key === raw);
  if (exact) return exact;
  const byName = groups.filter(group => nameMatches(prediction.nom, group.names));
  if (byName.length === 1) return byName[0];
  const partial = (byName.length ? byName : groups).filter(group =>
    betweenWords(raw, group.key) || raw.length >= 10 && betweenWords(group.key, raw));
  return partial.length === 1 ? partial[0] : null;
}

function quantitiesMatch(group) {
  if (group.weight) {
    if (group.units || group.predictions.some(x => !["g", "kg"].includes(x.unite))) return false;
    const grams = group.predictions.reduce((n, x) => n + (x.contenance ?? x.quantite) * (x.unite === "kg" ? 1000 : 1), 0);
    return Math.abs(grams - group.weight) < 0.5;
  }
  return group.predictions.reduce((n, x) => n + (x.quantite ?? 0), 0) === group.units;
}

export function scoreReceipt(reference, prediction) {
  const groups = referenceGroups(reference);
  const predicted = Array.isArray(prediction?.lignes) ? prediction.lignes.filter(x => x && typeof x === "object") : [];
  let extra = 0;
  for (const line of predicted) {
    const group = pickGroup(groups, line);
    if (group) group.predictions.push(line);
    else extra++;
  }
  const totals = predicted.map(x => ({ gross: cents(x.prix), discount: cents(x.remise) }));
  const priced = totals.every(x => x.gross !== null && x.discount !== null && x.discount <= x.gross);
  const sum = priced ? totals.reduce((n, x) => n + x.gross - x.discount, 0) : null;
  const total = cents(prediction?.total);
  const score = {
    rows: reference.lignes.length, groups: groups.length, found: 0, extra, exactNet: 0, exactGross: 0, exactDiscount: 0,
    exactQuantity: 0, names: groups.filter(g => g.names.length).length, nameMatches: 0,
    categories: groups.filter(g => g.category).length, modelCategoryMatches: 0, appCategoryMatches: 0,
    totalExact: total === reference.total,
    totalCoherent: predicted.length > 0 && sum !== null && total !== null && Math.abs(sum - total) <= RECEIPT_TOLERANCE,
    totalAndLinesExact: total === reference.total && sum === reference.total && predicted.length > 0
  };
  for (const group of groups) {
    const matches = group.predictions;
    if (!matches.length) continue;
    score.found++;
    const amounts = matches.map(x => ({ gross: cents(x.prix), discount: cents(x.remise) }));
    const gross = amounts.every(x => x.gross !== null) ? amounts.reduce((n, x) => n + x.gross, 0) : null;
    const discount = amounts.every(x => x.discount !== null) ? amounts.reduce((n, x) => n + x.discount, 0) : null;
    if (gross === group.gross) score.exactGross++;
    if (discount === group.discount) score.exactDiscount++;
    if (gross !== null && discount !== null && gross - discount === group.gross - group.discount) score.exactNet++;
    if (quantitiesMatch(group)) score.exactQuantity++;
    if (group.names.length && matches.every(x => nameMatches(x.nom, group.names))) score.nameMatches++;
    if (group.category && matches.every(x => x.categorie === group.category)) score.modelCategoryMatches++;
    if (group.category && matches.every(x => receiptCategory(x.nom, ESS_SEED, x) === group.category)) score.appCategoryMatches++;
  }
  return score;
}

export function assertReference(ref, id) {
  if (ref.id !== id || typeof ref.magasin !== "string" || !ref.magasin.trim() || typeof ref.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(ref.date) ||
      !receiptMoneyOk(ref.total) || !Array.isArray(ref.lignes) || ref.lignes.length === 0) throw new Error(`${id} : référence invalide`);
  for (const line of ref.lignes) {
    if (!line.brut || !receiptMoneyOk(line.prix) || !receiptMoneyOk(line.remise) || line.remise > line.prix ||
        (line.poids !== null && (!Number.isInteger(line.poids) || line.poids <= 0)) || !Array.isArray(line.alias) ||
        !["commun", "partage", "perso", null].includes(line.categorie)) throw new Error(`${id} : ligne de référence invalide`);
  }
  if (ref.lignes.reduce((n, line) => n + line.prix - line.remise, 0) !== ref.total) throw new Error(`${id} : référence non réconciliée`);
}

export function referenceAsPrediction(ref) {
  return { total: ref.total / 100, lignes: ref.lignes.map(line => ({
    brut: line.brut, nom: line.nom ?? line.brut, prix: line.prix / 100, remise: line.remise / 100,
    quantite: line.poids || 1, contenance: line.poids, unite: line.poids ? "g" : "piece", categorie: line.categorie
  })) };
}
