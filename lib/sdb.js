import { getHousehold } from "./workspace-context.js";

// Rotation indépendante dans chaque salle de bain, mise à jour le dimanche.
function sdbOwner(k, w) {
  const list = getHousehold().bathrooms[k]?.who;
  return list ? list[((w % list.length) + list.length) % list.length] : null;
}
function sdbOf(p, w) {
  return Object.keys(getHousehold().bathrooms).find(k => sdbOwner(k, w) === p) || null;
}
function sdbGroup(p) {
  return Object.entries(getHousehold().bathrooms).find(([, room]) => room.who.includes(p))?.[0] || null;
}
export { sdbOwner, sdbOf, sdbGroup };
