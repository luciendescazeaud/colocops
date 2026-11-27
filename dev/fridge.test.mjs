import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fridgeEvent, fridgeTransfers, projectFridge } from "../lib/fridge.js";
import { receiptExample, validateReceipt } from "../lib/receipt.js";

const fixture = (p = 0) => validateReceipt(receiptExample("2026-11-23"), p, "ticket-test", 10);
const start = () => [{ kind: "receipt", ticket: fixture() }];
const product = "ticket-test:ligne-1";
const consume = (p, amount, unit = "part") => ({ a: "consume", id: "conso-00" + p, p, product, unit, amount });
const append = (events, payload) => {
  const { error, event } = fridgeEvent(events, payload, 20);
  assert.equal(error, undefined);
  assert.ok(event);
  events.push(event);
  return projectFridge(events);
};
const total = values => values.reduce((sum, n) => sum + n, 0);
const dues = state => state.accounts.map(account => account.details.find(x => x.name === "Œufs plein air")?.due || 0);

test("frigo : part à cinq, quantité en pièces et montants exacts au centime", () => {
  const events = start();
  const initial = projectFridge(events);
  assert.deepEqual(dues(initial), [66, 66, 66, 66, 65]);
  assert.equal(initial.products[product].remaining, 1);
  let state = append(events, consume(1, 6, "piece"));
  assert.deepEqual(dues(state), [33, 197, 33, 33, 33]);
  assert.equal(state.products[product].remaining, 0.5);
  assert.equal(total(state.accounts.map(x => x.balance)), 0);
  state = append(events, consume(3, 1));
  assert.deepEqual(dues(state), [0, 110, 0, 219, 0]);
  assert.equal(state.products[product].over, true);
  assert.equal(state.products[product].remaining, 0);
  const edit = { ...consume(1, 3, "piece"), id: "edit-conso" };
  assert.equal(append(events, edit).products[product].logs[1].amount, 3);
  assert.ok(fridgeEvent(events, edit, 22).previous);
  assert.equal(append(events, { ...edit, id: "undo-conso", remove: true }).products[product].logs[1], undefined);
  assert.equal(fridgeEvent(events, { ...edit, p: 0, id: "undo-other", remove: true }, 30).error, "notfound");
  state = append(events, { ...consume(2, 200, "g"), product: "ticket-test:ligne-2" });
  assert.equal(state.products["ticket-test:ligne-2"].remaining, 0.5);
  assert.equal(total(state.accounts.map(x => x.paid)), 747);
  assert.equal(total(state.accounts.map(x => x.due)), 747);
});

test("frigo : clôture facultative, produit perso, soldes inchangés à la clôture", () => {
  const original = fixture();
  original.lignes[1].categorie = "perso";
  const events = [{ kind: "receipt", ticket: original }];
  const state = append(events, consume(2, .25));
  assert.deepEqual(state.accounts.map(a => a.details.find(x => x.name === "Ratatouille")?.due || 0), [189, 0, 0, 0, 0]);
  const personal = "ticket-test:ligne-2";
  assert.equal(state.products[personal], undefined);
  assert.equal(state.tickets["ticket-test"].lignes[1].categorie, "perso");
  assert.equal(fridgeEvent(events, { a: "close", id: "other-close", p: 1, product: personal, status: "jete" }, 30).error, "notfound");
  assert.equal(fridgeEvent(events, { ...consume(0, .5), product: personal }, 30).error, "notfound");
  const closed = append(events, { a: "close", id: "close-001", p: 1, product, status: "fini" });
  assert.deepEqual(closed.accounts, state.accounts);
  assert.equal(closed.products[product].status, "fini");
  assert.equal(fridgeEvent(events, consume(1, 1), 30).error, "closed");
  const updated = append(events, { ...consume(2, .5), id: "edit-closed" });
  assert.equal(updated.products[product].logs[2].amount, .5);
});

test("frigo : une correction en Perso retire un produit encore inutilisé", () => {
  const events = start();
  const draft = receiptExample("2026-11-23");
  draft.lignes[0].categorie = "perso";
  const corrected = append(events, { a: "correct", id: "to-private", p: 0, ticketId: "ticket-test", version: "ticket-test", draft });
  assert.equal(corrected.products[product], undefined);
  assert.equal(corrected.tickets["ticket-test"].lignes[0].nom, "Œufs plein air");
  assert.equal(corrected.accounts[0].details[0].due, 329);
});

test("soldes : virements minimaux, règlement tracé et correction non destructive", () => {
  assert.deepEqual(fridgeTransfers([-1, -2, -3, 3, 3]).map(x => x.cents).sort(), [1, 2, 3]);
  assert.equal(fridgeTransfers([-2, -3, 3, 2, 0]).length, 2);
  const events = start();
  const base = projectFridge(events);
  const [transfer] = base.transfers;
  const settle = { a: "settle", id: "payment-1", p: transfer.from, ...transfer };
  assert.equal(fridgeEvent(events, { ...settle, p: 4 === transfer.from ? 3 : 4 }, 30).error, "owner");
  let state = append(events, settle);
  assert.equal(state.accounts[transfer.from].balance, 0);
  assert.equal(state.settlements.length, 1);
  assert.ok(fridgeEvent(events, settle, 31).previous);
  assert.equal(fridgeEvent(events, { ...settle, id: "payment-2" }, 30).error, "stale");
  append(events, consume(2, .25));
  const draft = receiptExample("2026-11-23");
  draft.lignes[0].nom = "Œufs bio";
  draft.total += 3;
  const correct = { a: "correct", id: "correction", p: 0, ticketId: "ticket-test", version: "ticket-test", draft };
  assert.equal(fridgeEvent(events, { ...correct, p: 2 }, 30).error, "owner");
  const wrong = structuredClone(correct);
  wrong.draft.lignes[0].contenance = 8;
  assert.equal(fridgeEvent(events, wrong, 30).error, "used");
  state = append(events, correct);
  assert.equal(events[0].ticket.lignes[0].nom, "Œufs plein air");
  assert.equal(state.products[product].nom, "Œufs bio");
  assert.equal(state.products[product].logs[2].amount, .25);
  assert.equal(state.products[product].cost, 332);
  assert.equal(total(state.accounts.map(x => x.due)), 750);
  assert.equal(total(state.accounts.map(x => x.balance)), 0);
  assert.equal(fridgeEvent(events, { ...correct, id: "correction2" }, 30).error, "conflict");
});

test("la démo emploie la logique des soldes et du journal du serveur", () => {
  const script = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const lib = readFileSync(new URL("../lib/fridge.js", import.meta.url), "utf8");
  assert.equal(script.split("// <fridge-logic>\n")[1].split("// </fridge-logic>")[0],
    lib.slice(lib.indexOf("\n\n") + 2).replaceAll("export ", ""));
});

test("repas à plusieurs : écrit ensemble la part des produits et annule sans toucher aux saisies individuelles", () => {
  const events = start();
  const second = "ticket-test:ligne-2";
  let state = append(events, consume(1, .25));
  assert.equal(state.products[product].used, 250000);
  const meal = {
    a: "meal", id: "meal-group", p: 2, people: [2, 0],
    items: [product, second].map(id => ({ product: id, unit: "part", amount: .5, version: state.products[id].version }))
  };
  const oldVersion = meal.items[1].version;
  state = append(events, { ...consume(3, .25), product: second });
  assert.equal(fridgeEvent(events, meal, 22).error, "mealChanged");
  assert.equal(events.length, 3);
  assert.notEqual(oldVersion, state.products[second].version);

  meal.items[1].version = state.products[second].version;
  state = append(events, meal);
  assert.deepEqual(state.meals[0].people, [0, 2]);
  assert.deepEqual(state.products[product].parts, [250000, 250000, 250000, 0, 0]);
  assert.deepEqual(state.products[second].parts, [250000, 0, 250000, 250000, 0]);
  assert.deepEqual(state.products[product].mealParts, [250000, 0, 250000, 0, 0]);
  assert.equal(total(state.accounts.map(x => x.due)), 747);
  assert.equal(total(state.accounts.map(x => x.balance)), 0);
  assert.ok(fridgeEvent(events, meal, 22).previous);

  state = append(events, consume(0, .25));
  const undo = { a: "mealUndo", id: "undo-meal-group", p: 2, meal: meal.id };
  assert.equal(fridgeEvent(events, { ...undo, p: 0 }, 23).error, "owner");
  state = append(events, undo);
  assert.equal(state.meals.length, 0);
  assert.deepEqual(state.products[product].parts, [250000, 250000, 0, 0, 0]);
  assert.deepEqual(state.products[second].parts, [0, 0, 0, 250000, 0]);
  assert.ok(fridgeEvent(events, undo, 24).previous);
  assert.equal(total(state.accounts.map(x => x.balance)), 0);
});

test("repas à plusieurs : quantités, doublons, parts déjà prises et tickets existants", () => {
  const events = start();
  let state = append(events, consume(1, .75));
  const item = { product, unit: "part", amount: .5, version: state.products[product].version };
  const req = { a: "meal", id: "meal-guard", p: 2, people: [2, 0, 3], items: [item] };
  assert.equal(fridgeEvent(events, req, 22).error, "mealStock");
  assert.equal(fridgeEvent(events, { ...req, people: [2, 2] }, 22).error, "bad");
  const quarter = { ...item, amount: .25 };
  assert.equal(fridgeEvent(events, { ...req, items: [quarter, quarter] }, 22).error, "bad");
  assert.equal(fridgeEvent(events, { ...req, items: [{ ...quarter, product: "missing" }] }, 22).error, "notfound");
  state = append(events, { ...req, items: [quarter] });
  assert.equal(state.products[product].remaining, 0);
  assert.equal(total(state.products[product].mealParts), 250000);
  const draft = receiptExample("2026-11-23");
  draft.lignes[0].categorie = "perso";
  assert.equal(fridgeEvent(events, { a: "correct", id: "to-private", p: 0, ticketId: "ticket-test", version: "ticket-test", draft }, 23).error, "used");
});

test("supprimer un ticket garde les autres parts d’un repas et annuler un virement recalcule les soldes", () => {
  const events = start();
  const second = validateReceipt(receiptExample("2026-11-24"), 1, "ticket-second", 12);
  events.push({ kind: "receipt", ticket: second });
  let state = projectFridge(events);
  const keep = "ticket-second:ligne-1";
  state = append(events, {
    a: "meal", id: "meal-two-tickets", p: 0, people: [0, 1],
    items: [product, keep].map(id => ({ product: id, unit: "part", amount: .5, version: state.products[id].version }))
  });
  const [transfer] = state.transfers;
  const payment = { a: "settle", id: "test-payment", p: transfer.from, ...transfer };
  state = append(events, payment);
  const removeTicket = { a: "receiptDelete", id: "delete-ticket", p: 0, ticketId: "ticket-test", version: "ticket-test" };
  assert.equal(fridgeEvent(events, { ...removeTicket, p: 1 }, 25).error, "owner");
  assert.equal(fridgeEvent(events, { ...removeTicket, version: "old-ticket" }, 25).error, "conflict");
  state = append(events, removeTicket);
  assert.ok(fridgeEvent(events, removeTicket, 25).previous);
  assert.equal(state.tickets["ticket-test"], undefined);
  assert.equal(state.products[product], undefined);
  assert.deepEqual(state.meals[0].items.map(x => x.product), [keep]);
  assert.equal(state.products[keep].remaining, .5);
  assert.equal(total(state.accounts.map(x => x.due)), second.total);
  assert.equal(state.settlements.length, 1);

  const undo = { a: "settleUndo", id: "undo-payment", p: transfer.to, settlement: payment.id };
  const outsider = [0, 1, 2, 3, 4].find(p => p !== transfer.from && p !== transfer.to);
  assert.equal(fridgeEvent(events, { ...undo, p: outsider }, 25).error, "owner");
  state = append(events, undo);
  assert.equal(state.settlements.length, 0);
  assert.ok(fridgeEvent(events, undo, 25).previous);
  assert.equal(fridgeEvent(events, { ...undo, id: "new-undo-id" }, 25).error, "notfound");
  assert.ok(state.accounts.every(x => !x.settled && x.balance === x.paid - x.due));
  assert.equal(total(state.accounts.map(x => x.balance)), 0);
});
