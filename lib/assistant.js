import { getHousehold } from "./workspace-context.js";
// Intentions et réponses partagées avec la démo. Le texte du modèle ne devient jamais une action.
export const ASSISTANT_HELP = "Je peux te dire qui est là ce soir ou demain, lire les courses et retrouver ta tâche de la semaine. Je peux aussi préparer un ajout aux courses ou te raconter une vanne de la coloc.";

export function assistantItem(value) {
  if (typeof value !== "string") return null;
  const item = value.replace(/\s+/g, " ").trim().replace(/^[«"“]|[»"”]$/g, "").trim();
  return item.length >= 2 && item.length <= 80 && !/[\u0000-\u001f\u007f]/.test(item) ? item : null;
}

export function assistantIntent(question) {
  const text = question.trim().replace(/[.!?]+$/, "").trim();
  const normal = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/’/g, "'");
  if (/^(?:teste|tester|verifie) (?:les (?:deux )?fournisseurs)$/.test(normal)) return { intent: "test_providers" };
  if (/^(?:t'es|tu es) (?:lie|connecte) (?:a un|a le|au) llm(?: la)?$/.test(normal) ||
      /^(?:tu utilises (?:un llm|le llm|quel modele)|quel fournisseur utilises-tu)$/.test(normal)) return { intent: "provider_status" };
  if (/^(?:salut|bonjour|hello|aide|tu fais quoi|que peux-tu faire)$/.test(normal)) return { intent: "help" };
  if (/^(?:n[' ]?ajoute pas|ne mets pas|n[' ]?ajoute rien)\b/.test(normal)) return { intent: "help" };
  const add = text.match(/^(?:ajoute(?:r)?|mets?|rajoute(?:r)?)\s+(.+?)\s+(?:aux courses|[àa] la liste(?: de courses| des courses)?|sur la liste(?: de courses| des courses)?)$/iu);
  if (add) {
    const item = assistantItem(add[1].replace(/^(?:du |de la |des |un |une |le |la |les |de l['’]|l['’])/iu, ""));
    return item ? { intent: "add_shopping", item } : { intent: "help" };
  }
  if (/^(?:qui est la|qui est present|qui vient|qui dine|qui cuisine)\s+(?:ce soir|aujourd'hui|demain)$/.test(normal))
    return { intent: "presence", day: normal.endsWith("demain") ? "tomorrow" : "today" };
  if (/^(?:liste (?:de|des) courses|courses a faire|qu[' ]est-ce qu[' ]il faut acheter|quoi acheter|qu'est-ce qu'on doit acheter)$/.test(normal))
    return { intent: "shopping" };
  if (/^(?:qui fait quoi|qui s'occupe de quoi|repartition des taches)(?: cette semaine)?$/.test(normal)) return { intent: "roles" };
  if (/^(?:ma tache(?: de la semaine| cette semaine)?|quelle est ma tache(?: cette semaine| de la semaine)?|qu'est-ce que je dois faire cette semaine)$/.test(normal))
    return { intent: "my_task" };
  return null;
}

export function assistantPresence(date, people, flags, dinner) {
  const heading = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" })
    .format(new Date(date + "T12:00:00Z"));
  const present = [], absent = [], missing = [], cooks = [];
  people.forEach((name, p) => {
    const answer = dinner[p] === "plus1" ? "oui+1" : dinner[p];
    if (answer === "non" || (!answer && flags[p]?.includes("X"))) absent.push(name);
    else if (/^(oui|cuisine)(?:\+1)?$/.test(answer || "") || flags[p]?.includes("L")) {
      present.push(name + (answer?.endsWith("+1") ? " (+1)" : ""));
      if (answer?.startsWith("cuisine")) cooks.push(name);
    } else missing.push(name);
  });
  return [
    "Présences · " + heading,
    present.length ? "Là · " + present.join(", ") : "Aucune présence renseignée.",
    absent.length ? "Pas là · " + absent.join(", ") : "",
    missing.length ? "Sans réponse · " + missing.join(", ") : "",
    cooks.length ? "Cuisine · " + cooks.join(", ") : ""
  ].filter(Boolean).join("\n");
}

export function assistantShopping(items) {
  const open = items.filter(item => !item.bought && typeof item.txt === "string").sort((a, b) => a.t - b.t);
  if (!open.length) return "La liste de courses est vide.";
  const shown = open.slice(0, 12);
  return ["À acheter", ...shown.map(item => "• " + item.txt),
    open.length > shown.length ? "Autres articles dans Facility · " + (open.length - shown.length) : ""].filter(Boolean).join("\n");
}

export function assistantTasks(taskIds) {
  const tasks = taskIds.map(id => getHousehold().taskNames[id]).filter(Boolean);
  return tasks.length ? "Ta tâche cette semaine · " + tasks.join(" et ") + "." : "Tu n’as aucune tâche assignée cette semaine.";
}

export function assistantRoles(people, weeklyTasks) {
  return ["Tâches de la semaine", ...people.map((name, index) => {
    const tasks = weeklyTasks[index].map(id => getHousehold().taskNames[id]).filter(Boolean);
    return name + " · " + (tasks.join(" et ") || "Semaine off");
  })].join("\n");
}
