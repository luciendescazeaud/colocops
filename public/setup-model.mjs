import { COLOC, householdLabel, validateHousehold } from "./household.mjs";

export const PURPOSES = [
  { id: "tasks", title: "Répartir le ménage", description: "Chacun voit sa tâche de la semaine.", route: "#semaine",
    action: "Ta tâche de la semaine est ici. Marque-la comme faite quand c’est fini." },
  { id: "shopping", title: "Gérer les courses et dépenses", description: "Une liste commune, des tickets et des soldes.", route: "#facility",
    action: "Ajoute ce qui manque à la liste commune. Tes colocs le voient tout de suite." },
  { id: "shared", title: "Organiser la vie commune", description: "Un planning pour les dîners et les présences.", route: "#coloc",
    action: "Indique les soirs où tu dînes à la maison pour que chacun puisse s’organiser." }
];

export function defaultTasks(count) {
  const presets = [
    { name: "Cuisine", role: "Cuisine", icon: "meal", steps: ["Nettoyer le plan de travail et l’évier.", "Ranger la vaisselle sèche."] },
    { name: "Poubelles", role: "Poubelles", icon: "trash", steps: ["Sortir les poubelles et remettre des sacs."] },
    { name: "Sols", role: "Sols", icon: "broom", steps: ["Balayer et laver les sols des pièces communes."] },
    { name: "Salon", role: "Salon", icon: "sofa", steps: ["Dégager les surfaces et ranger les objets communs."] },
    { name: "Courses communes", role: "Essentiels", icon: "cart", steps: ["Vérifier et noter ce qui manque."] },
    { name: "Entrée", role: "Entrée", icon: "home", steps: ["Ranger l’entrée et nettoyer le passage."] }
  ];
  return presets.slice(0, count);
}

export function makeSetupConfig(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft))
    throw new Error("Renseigne les réglages de ta coloc.");
  const name = typeof draft.name === "string" ? draft.name.trim() : "";
  if (!householdLabel(name)) throw new Error("Renseigne un nom de coloc de 60 caractères maximum.");
  if (!Array.isArray(draft.members) || draft.members.length < 3 || draft.members.length > 6)
    throw new Error("Renseigne de trois à six membres, toi compris.");
  const members = draft.members.map(value => typeof value === "string" ? value.trim() : "");
  if (members.some(value => !householdLabel(value, 32)) ||
      new Set(members.map(value => value.toLocaleLowerCase("fr"))).size !== members.length)
    throw new Error("Renseigne des pseudos différents de 32 caractères maximum.");
  if (!PURPOSES.some(purpose => purpose.id === draft.focus)) throw new Error("Choisis un premier usage.");
  if (!["weekly", "fixed"].includes(draft.rotation)) throw new Error("Choisis une façon de répartir les tâches.");
  const tasks = defaultTasks(members.length);
  if (draft.tasks !== undefined) {
    if (!Array.isArray(draft.tasks) || draft.tasks.length !== members.length)
      throw new Error("Renseigne une tâche par membre.");
    for (const [index, input] of draft.tasks.entries()) {
      const title = typeof input === "string" ? input.trim() : "";
      if (!householdLabel(title)) throw new Error("Chaque tâche doit avoir un nom de 60 caractères maximum.");
      if (title !== tasks[index].name) tasks[index] = { name: title, role: title, icon: tasks[index].icon, steps: [] };
    }
  }
  return validateHousehold({
    name, appName: COLOC.appName, accent: COLOC.accent, members, tasks, bathrooms: {},
    organizerTask: members.length - 1, focus: draft.focus, rotation: draft.rotation
  });
}
