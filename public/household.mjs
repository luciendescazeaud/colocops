import { COLOC } from "./coloc.mjs";

const label = (value, max = 60) => typeof value === "string" && value.trim() === value &&
  value.length > 0 && value.length <= max && !/[<>&"\u0000-\u001f]/.test(value);
export const householdLabel = label;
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
        !Array.isArray(task.steps) || task.steps.some(step => !label(step, 180))))
    throw new Error("Renseigne un poste par membre, avec un nom, un rôle et une icône.");
  if (!Number.isInteger(organizerTask) || organizerTask < 0 || organizerTask >= tasks.length)
    throw new Error("Choisis un poste valide pour l’organisation des activités.");
  if (!bathrooms || typeof bathrooms !== "object" || Array.isArray(bathrooms))
    throw new Error("Renseigne les salles de bain dans un objet, qui peut être vide.");
  if (config.rotationStart !== undefined && !Number.isSafeInteger(config.rotationStart))
    throw new Error("Vérifie la semaine de départ de la rotation.");
  if (config.rotation !== undefined && !["weekly", "fixed"].includes(config.rotation))
    throw new Error("Choisis une rotation hebdomadaire ou des postes fixes.");
  if (config.focus !== undefined && !["tasks", "shopping", "shared"].includes(config.focus))
    throw new Error("Choisis ce que vous voulez organiser en premier.");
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

export function describeHousehold(config) {
  validateHousehold(config);
  const people = config.members;
  const personCount = people.length;
  const bathrooms = Object.fromEntries(Object.entries(config.bathrooms).map(([id, room]) =>
    [id, { n: room.name, who: room.members }]));
  return {
    people, personCount, bathrooms, peopleIds: people.map((_, p) => p), teamAuthor: personCount,
    taskNames: config.tasks.map(task => task.name), taskRoles: config.tasks.map(task => task.role),
    organizerTask: config.organizerTask, rotation: config.rotation || "weekly", rotationStart: config.rotationStart || 0,
    isPerson: p => Number.isInteger(p) && p >= 0 && p < personCount,
    isBathroom: k => typeof k === "string" && Object.hasOwn(bathrooms, k)
  };
}

const defaults = describeHousehold(COLOC);
export { COLOC };
export const isPerson = defaults.isPerson;
export const SDB = defaults.bathrooms;
