import { getHousehold } from "./workspace-context.js";
// Mode absent / échange de semaines : logique pure, utilisée par api/swap.js, api/state.js et api/une.js.
// Le front en garde une copie identique (bloc <swap-logic> de index.html, test de cohérence dans dev/swap.test.mjs).
//   Demande : {id, w, from, to: null | p, s: "open" | "ok", t, ta?}
//   Acceptée par `to` : en semaine w, la tâche de `from` passe à `to` ;
//   en semaine w + 1, la tâche de `to` passe à `from`. Personne ne fait plus que les autres sur deux semaines.

const smod = (a, n) => ((a % n) + n) % n;
// Titulaire de chaque tâche (par ordre de configuration) pour la semaine w, échanges acceptés compris.
function baseTask(p, w) {
  const { rotation, rotationStart, personCount } = getHousehold();
  return rotation === "fixed" ? p : smod(p + w - rotationStart, personCount);
}
function owners(w, swaps) {
  const o = [];
  for (const person of getHousehold().peopleIds) o[baseTask(person, w)] = person;
  for (const s of swaps || []) {
    if (!s || s.s !== "ok" || s.to == null) continue;
    if (s.w === w) o[baseTask(s.from, w)] = s.to;
    if (s.w + 1 === w) o[baseTask(s.to, w)] = s.from;
  }
  return o;
}
// Tâches d'une personne en semaine w (0, 1 ou 2 avec les échanges).
function tasksOf(p, w, swaps) { return owners(w, swaps).map((q, t) => (q === p ? t : -1)).filter(t => t >= 0); }
// Une personne déjà engagée dans un échange accepté touchant les semaines w ou w + 1 ne peut pas en ouvrir/prendre un autre.
function busy(p, w, swaps, except) {
  return (swaps || []).some(s => s && s.id !== except && s.s === "ok" && (s.from === p || s.to === p) && Math.abs(s.w - w) <= 1);
}
// Applique une action ; renvoie {error} ou {swaps, item?, log?} (log = phrase à publier dans le fil).
function applySwap(swaps, b, p, now, cur, newId) {
  const list = (swaps || []).filter(s => s && s.w >= cur - 1); // les échanges terminés disparaissent
  const when = w => (w === cur ? "cette semaine" : "la semaine prochaine");
  if (b.a === "swap") {
    if (b.w !== cur && b.w !== cur + 1) return { error: "week" };
    if (list.some(s => s.from === p && s.w === b.w)) return { error: "dup" };
    if (busy(p, b.w, list)) return { error: "busy" };
    const item = { id: newId(), w: b.w, from: p, to: null, s: "open", t: now };
    return { swaps: [...list, item], item, log: `🔁 cherche un remplaçant ${when(b.w)} (échange de semaines). Qui prend ?` };
  }
  const s = list.find(x => x.id === b.id);
  if (!s) return { error: "notfound" };
  if (b.a === "swapok") {
    if (s.s !== "open" || s.from === p) return { error: "bad" };
    if (s.w < cur) return { error: "week" };
    if (busy(p, s.w, list) || busy(s.from, s.w, list)) return { error: "busy" };
    const item = { ...s, to: p, s: "ok", ta: now };
    return { swaps: list.map(x => (x.id === s.id ? item : x)), item, log: `🤝 prend le poste de ${getHousehold().people[s.from]} ${when(s.w)}. ${getHousehold().people[s.from]} lui rend la pareille la semaine d’après.` };
  }
  if (b.a === "swapdel") {
    if (s.s === "open" && s.from !== p) return { error: "forbidden" };
    if (s.s === "ok" && ((s.from !== p && s.to !== p) || s.w <= cur)) return { error: "forbidden" };
    return { swaps: list.filter(x => x.id !== s.id), log: s.s === "ok" ? `↩️ a annulé l’échange de semaines prévu ${when(s.w)}.` : null };
  }
  return { error: "action" };
}
export { baseTask, owners, tasksOf, busy, applySwap };
