import { SDB } from "../public/household.mjs";
// Rotation indépendante dans chaque salle de bain, mise à jour le dimanche.
const sdbOwner = (k, w) => SDB[k].who[((w % SDB[k].who.length) + SDB[k].who.length) % SDB[k].who.length];
// Salle dont la personne s'occupe en semaine w, ou null (semaine « chill »)
const sdbOf = (p, w) => Object.keys(SDB).find(k => sdbOwner(k, w) === p) || null;
const sdbGroup = p => Object.keys(SDB).find(k => SDB[k].who.includes(p)) || null;
export { SDB, sdbOwner, sdbOf, sdbGroup };
