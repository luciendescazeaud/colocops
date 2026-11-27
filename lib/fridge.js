import { PERSON_COUNT } from "../public/household.mjs";
import { receiptIdOk, validateReceipt } from "./receipt.js";

export const FRIDGE_PEOPLE = PERSON_COUNT;
const FRIDGE_WHOLE = 1000000;
const fridgePeople = () => Array.from({ length: FRIDGE_PEOPLE }, (_, p) => p);
const fridgePersonOk = p => Number.isInteger(p) && p >= 0 && p < FRIDGE_PEOPLE;
const fridgeProductId = (ticket, line) => ticket + ":" + line;
const fridgeUse = () => ({ status: "ouvert", logs: {}, mealParts: fridgePeople().map(() => 0), revision: "" });

function fridgeAmounts(ticket) {
  const amounts = ticket.lignes.map(line => line.prix - line.remise);
  let diff = ticket.total - amounts.reduce((a, b) => a + b, 0);
  for (const index of amounts.map((_, i) => i).sort((a, b) => amounts[b] - amounts[a] || a - b)) {
    if (!diff) break;
    const add = Math.max(-amounts[index], diff);
    amounts[index] += add;
    diff -= add;
  }
  return amounts;
}

function fridgeSplit(cents, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  const quotients = weights.map(w => cents * w);
  const amounts = quotients.map(n => Math.floor(n / total));
  let left = cents - amounts.reduce((a, b) => a + b, 0);
  const order = fridgePeople().sort((a, b) => (quotients[b] % total) - (quotients[a] % total) || a - b);
  for (const p of order) if (left > 0) { amounts[p]++; left--; }
  return amounts;
}

function fridgeWeights(categorie, p, parts) {
  const people = fridgePeople();
  if (categorie === "perso") return people.map(who => who === p ? 1 : 0);
  if (categorie === "commun") return people.map(() => 1);
  const unlogged = Math.max(0, FRIDGE_WHOLE - parts.reduce((a, b) => a + b, 0));
  return parts.map(part => part * FRIDGE_PEOPLE + unlogged);
}

// Avec six personnes au plus, on peut énumérer les appariements et prendre le plus court.
// Chaque virement solde au moins une des deux personnes.
export function fridgeTransfers(balances) {
  const solve = current => {
    let shortest = null;
    for (const from of fridgePeople().filter(i => current[i] < 0)) {
      for (const to of fridgePeople().filter(i => current[i] > 0)) {
        const cents = Math.min(-current[from], current[to]);
        const next = current.slice();
        next[from] += cents;
        next[to] -= cents;
        const steps = [{ from, to, cents }, ...solve(next)];
        if (!shortest || steps.length < shortest.length) shortest = steps;
      }
    }
    return shortest || [];
  };
  return solve(balances);
}

export function projectFridge(events) {
  const tickets = Object.create(null), uses = Object.create(null), settlements = [], meals = [];
  const cancelledMeals = new Set(events.filter(e => e.kind === "mealUndo").map(e => e.meal));
  const deletedTickets = new Set(events.filter(e => e.kind === "receiptDelete").map(e => e.ticketId));
  const deletedSettlements = new Set(events.filter(e => e.kind === "settleUndo").map(e => e.settlement));
  const removedProduct = product => deletedTickets.has(product.split(":")[0]);
  for (const event of events) {
    if (event.kind === "receipt" || event.kind === "correct") {
      if (!deletedTickets.has(event.ticket.id)) tickets[event.ticket.id] = { ...event.ticket, version: event.id || event.ticket.id };
    }
    if ((event.kind === "consume" || event.kind === "close") && !removedProduct(event.product)) {
      const current = uses[event.product] ||= fridgeUse();
      current.revision = event.id;
      if (event.kind === "close") current.status = event.status;
      else if (event.log) current.logs[event.p] = event.log;
      else delete current.logs[event.p];
    }
    if (event.kind === "settle" && !deletedSettlements.has(event.id)) settlements.push(event);
    if (event.kind === "meal" && !cancelledMeals.has(event.id)) {
      const items = event.items.filter(item => !removedProduct(item.product));
      if (!items.length) continue;
      meals.push({ ...event, items });
      for (const item of items) {
        const current = uses[item.product] ||= fridgeUse();
        current.revision = event.id;
        event.people.forEach((person, i) => { current.mealParts[person] += fridgeMealShare(item.part, event.people.length, i); });
      }
    }
  }

  const accounts = fridgePeople().map(() => ({ paid: 0, due: 0, settled: 0, balance: 0, details: [] }));
  const products = Object.create(null);
  for (const ticket of Object.values(tickets)) {
    const amounts = fridgeAmounts(ticket);
    ticket.lignes.forEach((line, i) => {
      const id = fridgeProductId(ticket.id, line.id);
      const { status, logs, mealParts, revision } = uses[id] || fridgeUse();
      const cost = amounts[i];
      const parts = mealParts.map((part, person) => part + (logs[person]?.part || 0));
      const due = fridgeSplit(cost, fridgeWeights(line.categorie, ticket.p, parts));
      const used = parts.reduce((sum, part) => sum + part, 0);
      const remaining = Math.max(0, 1 - used / FRIDGE_WHOLE);
      if (line.categorie === "partage") products[id] = {
        ...line, id, p: ticket.p, date: ticket.date, cost, status, logs, mealParts, parts, used, remaining,
        version: ticket.version + "/" + revision, over: used > FRIDGE_WHOLE
      };
      for (const p of fridgePeople()) {
        const paid = ticket.p === p ? cost : 0;
        accounts[p].paid += paid;
        accounts[p].due += due[p];
        if (paid || due[p]) accounts[p].details.push({ ticket: ticket.id, name: line.nom, date: ticket.date, paid, due: due[p],
          adjustment: cost - (line.prix - line.remise), category: line.categorie });
      }
    });
  }
  for (const event of settlements) {
    accounts[event.from].settled += event.cents;
    accounts[event.to].settled -= event.cents;
  }
  for (const account of accounts) account.balance = account.paid - account.due + account.settled;
  return { tickets, products, accounts, transfers: fridgeTransfers(accounts.map(a => a.balance)), settlements, meals };
}

function fridgeConsumption(product, unit, amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return null;
  let part;
  if (unit === "part") {
    if (![0.25, 0.5, 0.75, 1].includes(amount)) return null;
    part = amount;
  } else if (unit === "piece" && product.unite === "piece") {
    if (!Number.isInteger(amount)) return null;
    const count = product.contenance ?? product.quantite;
    if (!Number.isInteger(count) || count < 1) return null;
    part = amount / count;
  } else if (unit === "g" && ["g", "kg"].includes(product.unite)) {
    if (!product.contenance) return null;
    part = amount / (product.contenance * (product.unite === "kg" ? 1000 : 1));
  } else return null;
  const rounded = Math.round(part * FRIDGE_WHOLE);
  return part <= 1 && rounded > 0 ? { unit, amount, part: rounded } : null;
}

// Partage un nombre entier de millionièmes sans perdre de quantité.
function fridgeMealShare(part, count, index) {
  return Math.floor(part / count) + (index < part % count ? 1 : 0);
}

function fridgeMeal(state, request, event) {
  const { people, items } = request;
  if (!Array.isArray(people) || people.length < 2 || people.length > FRIDGE_PEOPLE ||
      !people.every(fridgePersonOk) || !people.includes(event.p) || new Set(people).size !== people.length ||
      !Array.isArray(items) || !items.length || items.length > Object.keys(state.products).length) return { error: "bad" };

  const lines = new Map();
  for (const item of items) {
    if (!item || typeof item.product !== "string" || lines.has(item.product)) return { error: "bad" };
    const product = state.products[item.product];
    if (!product) return { error: "notfound" };
    if (product.status !== "ouvert") return { error: "closed" };
    if (product.version !== item.version) return { error: "mealChanged" };
    const amount = fridgeConsumption(product, item.unit, item.amount);
    if (!amount) return { error: "amount" };
    if (product.used + amount.part > FRIDGE_WHOLE) return { error: "mealStock" };
    lines.set(product.id, { product: product.id, name: product.nom, ...amount });
  }
  return { event: { ...event, people: people.slice().sort((a, b) => a - b), items: [...lines.values()] } };
}

export function fridgeEvent(events, request, t) {
  const { a, id, p } = request;
  if (!fridgePersonOk(p) || !receiptIdOk(id)) return { error: "bad" };
  if (events.some(e => e.kind === "receipt" && e.ticket.id === id)) return { error: "id" };
  const previous = events.find(e => e.id === id);
  if (previous) return previous.p === p && previous.kind === a ? { previous } : { error: "id" };

  const state = projectFridge(events);
  const event = { kind: a, id, t, p };
  if (a === "meal") return fridgeMeal(state, request, event);
  if (a === "mealUndo") {
    const meal = state.meals.find(e => e.id === request.meal);
    if (!meal) return { error: "notfound" };
    if (meal.p !== p) return { error: "owner" };
    return { event: { ...event, meal: meal.id } };
  }
  if (a === "correct" || a === "receiptDelete") {
    const current = receiptIdOk(request.ticketId) && state.tickets[request.ticketId];
    if (!current) return { error: "notfound" };
    if (current.p !== p) return { error: "owner" };
    if (current.version !== request.version) return { error: "conflict" };
    if (a === "receiptDelete") return { event: { ...event, ticketId: current.id } };
    const ticket = validateReceipt(request.draft, p, current.id, current.t);
    if (!ticket) return { error: "check" };
    for (const line of current.lignes) {
      const product = state.products[fridgeProductId(current.id, line.id)];
      if (!product || product.status === "ouvert" && !product.used) continue;
      const next = ticket.lignes.find(l => l.id === line.id);
      if (!next || next.categorie !== line.categorie || next.unite !== line.unite ||
          next.quantite !== line.quantite || next.contenance !== line.contenance) return { error: "used" };
    }
    return { event: { ...event, ticket, replaces: current.version } };
  }

  if (a === "settleUndo") {
    const settlement = state.settlements.find(e => e.id === request.settlement);
    if (!settlement) return { error: "notfound" };
    if (settlement.from !== p && settlement.to !== p) return { error: "owner" };
    return { event: { ...event, settlement: settlement.id } };
  }
  if (a === "settle") {
    const { from, to, cents } = request;
    if (!fridgePersonOk(from) || !fridgePersonOk(to) || !Number.isSafeInteger(cents) || cents <= 0) return { error: "bad" };
    if (from !== p && to !== p) return { error: "owner" };
    if (!state.transfers.some(x => x.from === from && x.to === to && x.cents === cents)) return { error: "stale" };
    return { event: { ...event, from, to, cents } };
  }

  if (a !== "consume" && a !== "close") return { error: "action" };
  const product = state.products[request.product];
  if (!product || typeof product.id !== "string") return { error: "notfound" };
  if (a === "close") {
    if (!["fini", "jete"].includes(request.status)) return { error: "bad" };
    if (product.status !== "ouvert") return { error: "closed" };
    return { event: { ...event, product: product.id, name: product.nom, status: request.status } };
  }

  const current = product.logs[p] || null;
  if (!current && product.status !== "ouvert") return { error: "closed" };
  const log = request.remove === true ? null : fridgeConsumption(product, request.unit, request.amount);
  if (!log && request.remove !== true) return { error: "amount" };
  if (!current && !log) return { error: "notfound" };
  return { event: { ...event, product: product.id, name: product.nom, log, before: current } };
}
