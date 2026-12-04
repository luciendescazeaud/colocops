import assert from "node:assert/strict";
import test from "node:test";
import { assertReference, referenceAsPrediction, scoreReceipt } from "./evals/receipt-scores.mjs";

const reference = {
  id: "R01", date: "2026-01-01", magasin: "Épicerie Exemple", total: 225,
  lignes: [
    { brut: "AIL BLANC VRAC", nom: "Ail blanc", alias: ["Ail"], prix: 60, remise: 0, poids: 30, categorie: "partage" },
    { brut: "AIL BLANC VRAC", nom: "Ail blanc", alias: ["Ail"], prix: 40, remise: 0, poids: 20, categorie: "partage" },
    { brut: "CUMIN MOULU 20G", nom: "Cumin moulu", alias: ["Cumin"], prix: 150, remise: 25, poids: null, categorie: "commun" }
  ]
};

test("éval des tickets : poids et remises agrégés, noms et catégories indépendants des montants", () => {
  assert.doesNotThrow(() => assertReference(reference, "R01"));
  assert.throws(() => assertReference({ ...reference, total: 224 }, "R01"), /réconciliée/);
  const baseline = scoreReceipt(reference, referenceAsPrediction(reference));
  assert.deepEqual([baseline.rows, baseline.groups, baseline.exactNet, baseline.exactQuantity], [3, 2, 2, 2]);

  const prediction = { total: 2.25, lignes: [
    { brut: "AIL BLANC VRAC", nom: "Oignon blanc", prix: 1.15, remise: .15, quantite: .05, unite: "kg", categorie: "partage" },
    { brut: "", nom: "Un pot de cumin moulu", prix: 1.50, remise: .25, quantite: 1, unite: "piece", categorie: "perso" }
  ] };
  const score = scoreReceipt(reference, prediction);
  assert.equal(score.found, 2);
  assert.equal(score.nameMatches, 1);
  assert.equal(score.modelCategoryMatches, 1);
  assert.equal(score.exactNet, 2);
  assert.equal(score.exactGross, 1);
  assert.equal(score.exactDiscount, 1);
  assert.equal(score.exactQuantity, 2);
  assert.equal(score.totalAndLinesExact, true);
});

test("éval des tickets : une hallucination ne devient pas une bonne ligne au même prix", () => {
  const score = scoreReceipt(reference, { total: 2.25, lignes: [
    { nom: "Yaourt nature", prix: 2.25, remise: 0 }
  ] });
  assert.equal(score.found, 0);
  assert.equal(score.extra, 1);
  assert.equal(score.exactNet, 0);
  assert.equal(score.totalExact, true);
  assert.equal(score.totalCoherent, true);
  const invalid = scoreReceipt(reference, { total: 2.25, lignes: [{ nom: "Cumin", prix: 2.25 }] });
  assert.equal(invalid.exactNet, 0);
  assert.equal(invalid.totalCoherent, false);
});
