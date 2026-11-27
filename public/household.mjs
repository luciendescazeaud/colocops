import { COLOC } from "./coloc.mjs";

const label = (value, max = 60) => typeof value === "string" && value.trim() === value &&
  value.length > 0 && value.length <= max && !/[<>&"\u0000-\u001f]/.test(value);
const icons = new Set(["broom", "trash", "meal", "sofa", "cart", "bath", "box", "home"]);

export function validateHousehold(config) {
  const { name, appName, accent, members, tasks, organizerTask, bathrooms } = config || {};
  if (!label(name) || !label(appName, 30) || !/^#[0-9a-f]{6}$/i.test(accent))
    throw new Error("Vérifie le nom de la coloc, le nom de l’app et la couleur.");
  if (!Array.isArray(members) || members.length < 3 || members.length > 6 ||
      members.some(name => !label(name, 32)) || new Set(members.map(name => name.toLocaleLowerCase("fr"))).size !== members.length)
    throw new Error("Renseigne de trois à six pseudos différents.");
  if (!Array.isArray(tasks) || tasks.length !== members.length ||
      tasks.some(task => !task || !label(task.name) || !label(task.role) || !icons.has(task.icon) ||
        !Array.isArray(task.steps) || !task.steps.length || task.steps.some(step => !label(step, 180))))
    throw new Error("Renseigne un poste par membre, avec un nom, un rôle, une icône et au moins une consigne.");
  if (!Number.isInteger(organizerTask) || organizerTask < 0 || organizerTask >= tasks.length)
    throw new Error("Choisis un poste valide pour l’organisation des activités.");
  if (!bathrooms || typeof bathrooms !== "object" || Array.isArray(bathrooms))
    throw new Error("Renseigne les salles de bain dans un objet, qui peut être vide.");
  const assigned = new Set();
  for (const [key, room] of Object.entries(bathrooms)) {
    if (!/^[a-z][a-z0-9-]{0,23}$/.test(key) || !room || !label(room.name) ||
        !Array.isArray(room.members) || !room.members.length)
      throw new Error("Vérifie le nom, l’identifiant et les membres de chaque salle de bain.");
    for (const person of room.members) {
      if (!Number.isInteger(person) || person < 0 || person >= members.length || assigned.has(person))
        throw new Error("Un membre peut être associé à une seule salle de bain.");
      assigned.add(person);
    }
  }
  return config;
}

validateHousehold(COLOC);
export { COLOC };
export const PEOPLE = COLOC.members;
export const PEOPLE_IDS = PEOPLE.map((_, index) => index);
export const PERSON_COUNT = PEOPLE.length;
export const TEAM_AUTHOR = PERSON_COUNT;
export const TASK_NAMES = COLOC.tasks.map(task => task.name);
export const TASK_ROLES = COLOC.tasks.map(task => task.role);
export const ORGANIZER_TASK = COLOC.organizerTask;
export const SDB = Object.fromEntries(Object.entries(COLOC.bathrooms).map(([id, room]) =>
  [id, { n: room.name, who: room.members }]));
export const isPerson = p => Number.isInteger(p) && p >= 0 && p < PERSON_COUNT;
export const isBathroom = k => typeof k === "string" && Object.hasOwn(SDB, k);
