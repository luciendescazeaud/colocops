import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { receiptApplyNames, receiptBasket, receiptCategory, receiptCheck, receiptExample, receiptFromExtraction, validateReceipt } from "../lib/receipt.js";

process.env.COLOC_CODE = "test";
process.env.LLM_API_KEY = "test";
process.env.LLM_API_URL = "https://llm.invalid/v1";
process.env.LLM_MODEL = "vision-test";
process.env.KV_REST_API_URL = "https://redis.invalid";
process.env.KV_REST_API_TOKEN = "test";
const { default: receipt } = await import("../lib/routes/receipt.js");
const image = "data:image/jpeg;base64,/9j/4A==";

function extraction() {
  const sample = receiptExample("2026-11-23");
  return {
    ...sample, total: sample.total / 100, transcription: "", lignes: sample.lignes.map(x => ({
      ...x, prix: x.prix / 100, prix_unitaire: x.prix_unitaire / 100, remise: x.remise / 100
    }))
  };
}

async function request(payload, code = "test") {
  const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(data) { return { status: this.code, data }; } };
  return receipt({ method: "POST", headers: { "x-coloc-code": code }, body: payload }, res);
}

test("ticket : centimes, remises, tolérance, dates et même logique en démo", () => {
  const sample = receiptExample("2026-11-23");
  assert.deepEqual(receiptCheck(sample), { sum: 747, delta: 0, doubtful: [], ok: true });
  assert.ok(validateReceipt({ ...sample, total: 752 }, 2, "ticket-001", 1));
  assert.equal(validateReceipt({ ...sample, total: 753 }, 2, "ticket-001", 1), null);
  assert.equal(validateReceipt({ ...sample, date: "2026-02-30" }, 2, "ticket-001", 1), null);
  assert.equal(validateReceipt({ ...sample, lignes: [...sample.lignes, null] }, 2, "ticket-001", 1), null);
});

test("photo : redresse un ticket penché et conserve un ticket droit", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const script = html.slice(html.indexOf("function receiptSkew("), html.indexOf("async function resizeReceipt("));
  const width = 320, height = 530;
  const data = new Uint8ClampedArray(width * height * 4);
  const ctx = { fillRect() {}, drawImage() {}, getImageData() { return { data }; } };
  const document = { createElement: () => ({ getContext: () => ctx }) };
  const estimate = new Function("document", script + "\nreturn receiptSkew;")(document);
  for (const degrees of [-6, 0, 6]) {
    data.fill(255);
    const slope = Math.tan(degrees * Math.PI / 180);
    for (let line = 55; line < 480; line += 32) {
      for (let x = 25; x < width - 25; x++) {
        if (x % 9 < 3) continue;
        const y = line + Math.round(slope * (x - width / 2));
        for (let row = y; row < y + 4; row++) {
          const i = 4 * (row * width + x);
          data[i] = data[i + 1] = data[i + 2] = 35;
        }
      }
    }
    const rotation = estimate({ naturalWidth: width, naturalHeight: height });
    assert.ok(Math.abs(rotation * 180 / Math.PI + degrees) <= 1);
  }
});

test("extraction sans numéro de carte ; rapprochement avec course et essentiel", () => {
  const fixture = receiptFromExtraction({ magasin: "Magasin", date: "2026-11-23", total: 2.29, lignes: [
    { brut: "N° carte fidélité 1234567891234", nom: "Compte fidélité", prix: 0 },
    { brut: "LIQ VAISS", nom: "Liquide vaisselle", quantite: 1, unite: "piece", prix: 2.29, remise: 0, categorie: "perso" }
  ] }, []);
  assert.equal(fixture.lignes.length, 1);
  assert.equal(fixture.lignes[0].categorie, "commun");
  const ticket = validateReceipt(fixture, 2, "ticket-002", 1);
  const shop = { s1: { id: "s1", txt: "Produit vaisselle", ess: "e1", bought: null }, s2: { id: "s2", txt: "Lait", bought: null } };
  const ess = { e1: { id: "e1", n: "Produit vaisselle", s: "out" } };
  const match = receiptBasket(ticket, shop, ess);
  assert.deepEqual(match.shop.map(x => [x.id, x.bought]), [["s1", { p: 2, t: 1 }]]);
  assert.equal(match.ess[0].s, "ok");
  assert.equal(shop.s1.bought, null);
});

test("ticket : catégories proposées, nom court et ligne incertaine conservée en centimes", () => {
  const examples = [
    ["Mouchoirs", "partage", "perso"], ["Shampoing solide", "commun", "perso"],
    ["Bouillon de volaille", "partage", "commun"], ["Épices tandoori", "partage", "commun"],
    ["Savon", "perso", "commun"], ["Pesto", "perso", "partage"],
    ["Tortillas", "partage", "partage"], ["Produit non identifié", "commun", "perso"]
  ];
  for (const [name, categorie, expected] of examples) assert.equal(receiptCategory(name, [], { categorie }), expected);
  const value = { magasin: "Magasin", date: "2026-11-23", total: 5.89, lignes: [
    { brut: "DERMOPHIL STICK LEVRES", nom: "", prix: 3.89, quantite: 1 },
    { brut: "ABRÉV. X2", nom: "inconnu", prix: 2, quantite: 1 }
  ] };
  const draft = receiptFromExtraction(value, []);
  assert.equal(draft.lignes[0].nom, "Stick à lèvres");
  assert.equal(draft.lignes[0].categorie, "perso");
  assert.equal(draft.lignes[1].nom, "ABRÉV. X2");
  assert.equal(draft.lignes[1].a_verifier, true);
  assert.equal(draft.lignes[1].prix, 200);
  assert.deepEqual(receiptCheck(draft), { sum: 589, delta: 0, doubtful: [1], ok: false });
  delete draft.lignes[1].a_verifier;
  assert.ok(validateReceipt(draft, 2, "ticket-999", 1));
});

test("ticket : une ligne omise est retrouvée dans la transcription sans estimer son prix", () => {
  const value = { magasin: "Magasin", date: "2026-11-23", total: 5.89, lignes: [
    { brut: "PESTO", nom: "Pesto", prix: 2, quantite: 1, categorie: "partage" }
  ], transcription: "PESTO | 2,00\nARTICLE XYZ | 3,89\nTOTAL À PAYER | 5,89\nVISA 1234 | 5,89" };
  const draft = receiptFromExtraction(value, []);
  assert.deepEqual(draft.lignes.map(({ brut, prix }) => [brut, prix]), [["PESTO", 200], ["ARTICLE XYZ", 389]]);
  assert.equal(draft.lignes[1].a_verifier, true);
  const unclear = receiptFromExtraction({ ...value, total: 6 }, []);
  assert.equal(unclear.lignes.length, 1);
  assert.equal(receiptCheck(unclear).delta, 400);
});

test("API ticket : le scan ne crée aucune écriture, la validation simultanée n'en crée qu'une", async t => {
  const entries = [], shop = { eggs: JSON.stringify({ id: "eggs", txt: "Œufs", bought: null }) };
  let completion = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const payload = JSON.parse(init.body);
    if (String(url).endsWith("/v1/chat/completions")) {
      completion++;
      assert.equal(payload.model, "vision-test");
      assert.equal(payload.temperature, 0);
      assert.deepEqual(payload.messages.at(-1).content.at(-1), { type: "image_url", image_url: { url: image } });
      return Response.json({ choices: [{ message: { content: JSON.stringify(extraction()) } }] });
    }
    assert.equal(new URL(url).hostname, "redis.invalid");
    return Response.json(payload.map(([op, ...args]) => {
      if (op === "LRANGE") return { result: [...entries] };
      if (op === "HGETALL") return { result: args[0] === "colocops:shop" ? Object.entries(shop).flat() : [] };
      if (op === "SET") return { result: "OK" };
      if (op === "EVAL") {
        if (Number(args[5]) !== entries.length) return { result: 0 };
        for (const [, id, before, after] of JSON.parse(args[7])) {
          assert.equal(shop[id], before);
          shop[id] = after;
        }
        entries.push(args[6]);
        return { result: 1 };
      }
      return { result: 1 };
    }));
  });
  const { data: { draft } } = await request({ a: "extract", p: 2, image });
  assert.deepEqual([entries.length, completion], [0, 1]);
  assert.equal(draft.total, 747);
  assert.equal((await request({ a: "save", p: 2, id: "ticket-003", draft }, "wrong")).status, 401);
  const [one, two] = await Promise.all([1, 2].map(() => request({ a: "save", p: 2, id: "ticket-003", draft })));
  assert.equal(one.status, 200);
  assert.deepEqual(two, one);
  assert.equal(entries.length, 1);
  assert.ok(!entries[0].includes("data:image"));
  assert.equal(JSON.parse(shop.eggs).bought.p, 2);

  const ticket = one.data.ticket;
  const corrected = structuredClone(ticket);
  corrected.lignes[0].nom = "Œufs de plein air";
  entries.push(JSON.stringify({ kind: "correct", id: "correct-001", ticket: corrected }));
  const updated = await request({ a: "extract", p: 1, image });
  assert.equal(updated.data.draft.lignes[0].nom, "Œufs de plein air");
  assert.equal(updated.data.draft.lignes[0].prix, 329);
  assert.equal(entries.length, 2);

  entries.push(JSON.stringify({ kind: "receiptDelete", id: "deleted-001", ticketId: ticket.id }));
  const afterDelete = await request({ a: "extract", p: 1, image });
  assert.equal(afterDelete.data.draft.lignes[0].nom, "Œufs plein air");
  assert.deepEqual(await request({ a: "save", p: 2, id: ticket.id, draft }), { status: 409, data: { error: "deleted" } });
});

test("les épices et les compotes de la coloc sont communes sans faire basculer les plats préparés", () => {
  for (const name of ["Gros paprika doux", "Curry madras", "Mélange italien", "Compotes de pommes"]) {
    assert.equal(receiptCategory(name, [], { categorie: "perso" }), "commun");
  }
  assert.equal(receiptCategory("Assaisonnement", [], { brut: "PAPRIKA DOUX" }), "commun");
  assert.equal(receiptCategory("Poulet au curry", [], { categorie: "partage" }), "partage");
});

test("ticket : deux lignes identiques à 3,89 € donnent deux exemplaires et gardent la vérification", () => {
  const item = { brut: "DERMOPHIL STICK LEVRES", nom: "Stick à lèvres", prix: 3.89, remise: 0, quantite: 1, unite: "piece" };
  const duplicateTranscript = [item.brut, item.brut].map(label => label + " | 3,89").join("\n");
  const original = { magasin: "Essai", date: "2026-11-24", total: 7.78, lignes: [item], transcription: duplicateTranscript };
  const draft = receiptFromExtraction(original, []);
  assert.deepEqual(draft.lignes.map(x => [x.nom, x.quantite, x.prix, x.prix_unitaire, x.categorie, x.a_verifier]),
    [["Stick à lèvres", 2, 778, 389, "perso", true]]);
  assert.equal(receiptCheck(draft).delta, 0);
  assert.equal(receiptCheck(draft).ok, false);
  const complete = receiptFromExtraction({ ...original, lignes: [item, item] }, []);
  assert.deepEqual(complete.lignes.map(x => [x.quantite, x.prix]), [[2, 778]]);
  assert.equal(receiptCheck(complete).ok, true);
  const collapsed = receiptFromExtraction({ ...original, transcription: item.brut + " | 3,89" }, []);
  assert.equal(receiptCheck(collapsed).delta, 389, "aucune deuxième ligne inventée sans preuve imprimée");
});

test("ticket : les lignes du même nom à des prix ou remises différents restent distinctes", () => {
  const item = { brut: "DERMOPHIL STICK LEVRES", nom: "Stick à lèvres", prix: 4.49, remise: 0, quantite: 1, unite: "piece" };
  const draft = receiptFromExtraction({
    magasin: "Essai", date: "2026-11-24", total: 8.38, lignes: [item],
    transcription: item.brut + " | 3,89\n" + item.brut + " | 4,49"
  }, []);
  assert.deepEqual(draft.lignes.map(x => [x.prix, x.quantite]), [[449, 1], [389, 1]]);
  assert.equal(receiptCheck(draft).delta, 0);
  const discount = receiptFromExtraction({
    magasin: "Essai", date: "2026-11-24", total: 8.58, lignes: [item, { ...item, remise: 0.4 }]
  }, []);
  assert.deepEqual(discount.lignes.map(x => [x.prix, x.remise]), [[449, 0], [449, 40]]);
});

test("scan : un écart déclenche le fournisseur de secours", async t => {
  process.env.LLM_FALLBACK_API_URL = "https://backup.invalid/v1";
  process.env.LLM_FALLBACK_API_KEY = "test-backup";
  process.env.LLM_FALLBACK_MODEL = "backup";
  t.after(() => delete process.env.LLM_FALLBACK_API_URL);
  const hosts = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const host = new URL(url).hostname;
    if (host === "redis.invalid") {
      return Response.json(JSON.parse(init.body).map(([command]) => ({ result: command === "SET" ? "OK" : [] })));
    }
    hosts.push(host);
    const answer = extraction();
    if (host === "llm.invalid") answer.total += 2;
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  });
  const reply = await request({ a: "extract", p: 2, image });
  assert.equal(reply.status, 200);
  assert.equal(reply.data.draft.total, 747);
  assert.deepEqual(hosts, ["llm.invalid", "backup.invalid"]);
});

test("mémoire ticket : RTA devient Lardons avec le même libellé et la même enseigne", () => {
  const line = { brut: "RTA", nom: "Article non identifié", prix: 2.15, quantite: 1, a_verifier: true, categorie: "perso" };
  const data = { magasin: "Épicerie Exemple", date: "2026-11-24", total: 4.30, lignes: [line, { ...line, brut: "RTA BBQ" }] };
  const ticket = { magasin: "EPICERIE EXEMPLE", lignes: [{ brut: "rta", nom: "Lardons", prix: 420, categorie: "perso" }] };
  const draft = receiptApplyNames(receiptFromExtraction(data, []), [ticket]);
  assert.deepEqual(draft.lignes.map(x => [x.nom, x.prix, x.categorie, x.a_verifier]), [
    ["Lardons", 215, "partage", true], ["Article non identifié", 215, "perso", true]
  ]);
  const other = receiptApplyNames(receiptFromExtraction({ ...data, magasin: "Picard" }, []), [ticket]);
  assert.equal(other.lignes[0].nom, "Article non identifié");
  const ambiguous = { ...ticket, lignes: [...ticket.lignes, { brut: "RTA", nom: "Lait" }] };
  const unclear = receiptApplyNames(receiptFromExtraction(data, []), [ambiguous, ticket]);
  assert.equal(unclear.lignes[0].nom, "Article non identifié");
});
