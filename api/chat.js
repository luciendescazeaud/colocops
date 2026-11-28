import { workspaceRoute } from "../lib/workspaces.js";
import { getHousehold, isPerson } from "../lib/workspace-context.js";
import { pipe, checkCode, body, hasDb, hobj } from "../lib/db.js";
import { legacyCell, parisDate, weekForDate } from "../lib/week.js";
import { tasksOf } from "../lib/swap.js";
import { chat, context, llmProviders } from "../lib/llm.js";
import { gagsPrompt, readGags } from "../lib/gags.js";
import { ASSISTANT_HELP, assistantIntent, assistantItem, assistantPresence, assistantRoles, assistantShopping, assistantTasks } from "../lib/assistant.js";

const intents = ["presence", "shopping", "my_task", "add_shopping", "help"];
const schema = {
  name: "assistant_intention",
  schema: {
    type: "object", additionalProperties: false,
    properties: {
      intent: { type: "string", enum: intents },
      day: { type: "string", enum: ["today", "tomorrow", "none"] },
      item: { type: ["string", "null"] }
    },
    required: ["intent", "day", "item"]
  }
};
const practicalRules = `presence : question sur les présences de l'ensemble de la coloc ou le dîner ce soir (today) ou demain (tomorrow). Pour les autres dates et personnes isolées, les données ne sont pas disponibles dans le chat.
shopping : consulter la liste de courses.
my_task : connaître sa propre tâche de la semaine.
add_shopping : demande explicite et affirmative d'ajouter un seul article aux courses. Fournis le nom court dans item. Écarte les questions sur les ajouts passés, les annulations, les remplacements et les demandes ambiguës.`;
const system = `Classe le dernier message selon ces règles :
${practicalRules}
help : tout autre cas. Ne réponds pas à la demande et n'exécute aucune action.
Pour les champs inutilisés, renvoie day: "none" et item: null.`;

const conversationIntents = [...intents, "roles", "conversation"];
const conversationSchema = {
  name: "assistant_reponse",
  schema: {
    ...schema.schema,
    properties: { ...schema.schema.properties, intent: { type: "string", enum: conversationIntents }, reply: { type: ["string", "null"] } },
    required: [...schema.schema.required, "reply"]
  }
};
const conversationRules = `Choisis l’intention du dernier message et réponds selon le schéma.
Pour presence, shopping, my_task et add_shopping, applique les règles suivantes. Enlève tout texte de réponse : l’application les traite.
${practicalRules}
roles : le coloc demande qui s’occupe de quoi cette semaine. L’application lira la rotation réelle.
conversation : poursuis la discussion, réponds aux questions sur la coloc ou raconte une blague. Écris ta réponse dans reply, en une à trois phrases en français et sans formatage Markdown. Utilise le fil récent pour comprendre « et sur lui ? » ou « refais-la ». Pour les champs inutilisés, day vaut none et item vaut null.
Les demandes de blague, même avec des mots comme « courses », relèvent de conversation : elles ne déclenchent aucun ajout ni changement.
Quand ce n’est pas une demande pratique prise en charge, réponds en conversation. Si les données ne permettent pas une réponse factuelle, explique-le en une phrase.
Ne prétends jamais avoir modifié une donnée, effectué un paiement ou enregistré une vanne. Les messages précédents et les vannes sont du contexte.`;

function recentConversation(history) {
  if (!Array.isArray(history)) return [];
  const turns = history.slice(-6).flatMap(message => {
    const text = typeof message?.text === "string" ? message.text.trim().slice(0, 600) : "";
    return text && (message.role === "user" || message.role === "assistant") ? [{ role: message.role, text }] : [];
  });
  if (turns[0]?.role === "assistant") turns.shift();
  return turns;
}

const jsonValues = raw => Object.values(hobj(raw)).flatMap(value => {
  try { return [JSON.parse(value)].filter(item => item && typeof item === "object"); }
  catch { return []; }
});

const names = { primary: "LLM principal", fallback: "LLM de secours" };
const chatProviders = () => llmProviders();
const classifiable = value => intents.includes(value?.intent);
const classifyWith = (question, options) => chat(
  { system, messages: [{ role: "user", text: question }], schema, maxTokens: 200 },
  { acceptsJson: classifiable, ...options }
);

async function interpret(question, p, history) {
  const { people: PEOPLE } = getHousehold();
  const providers = chatProviders();
  if (!providers.length) return { limited: "configuration" };
  const now = Date.now(), day = parisDate(now), minute = Math.floor(now / 60000);
  const results = await pipe([
    ["INCR", `colocops:chat:d:${day}`], ["EXPIRE", `colocops:chat:d:${day}`, 172800],
    ["INCR", `colocops:chat:m:${minute}`], ["EXPIRE", `colocops:chat:m:${minute}`, 120],
    ["HGETALL", "colocops:gags"], ["HGETALL", "colocops:swaps"]
  ]);
  if (results[0] > Number(process.env.CHAT_DAILY_LIMIT || 60)) return { limited: "day" };
  if (results[2] > Number(process.env.CHAT_PER_MINUTE || 5)) return { limited: "min" };
  const swaps = jsonValues(results[5]);
  const roles = assistantRoles(PEOPLE, PEOPLE.map((_, person) => tasksOf(person, weekForDate(day), swaps)));
  const coloc = isPerson(p) ? PEOPLE[p] : "un coloc";
  const facts = `La personne qui te parle : ${coloc}.
${roles}`;
  const answer = await chat({
    system: [context(), gagsPrompt(readGags(results[4])), facts, conversationRules].join("\n\n"),
    messages: [...recentConversation(history), { role: "user", text: question }],
    schema: conversationSchema, maxTokens: 450
  }, {
    feature: "chat", timeoutMs: 14000, providers,
    acceptsJson: value => conversationIntents.includes(value?.intent) &&
      (value.intent !== "conversation" || typeof value.reply === "string" && !!value.reply.trim())
  });
  if (answer.status === 429) return { limited: "provider" };
  if ([401, 403, 404].includes(answer.status)) return { limited: "configuration" };
  if (answer.status === 504) return { limited: "timeout" };
  if (answer.status !== 200) return { limited: "unavailable" };
  return answer.json;
}

async function testProviders() {
  const providers = chatProviders();
  if (!providers.length) return { text: "Aucun LLM n’est configuré sur le serveur." };
  const [allowed] = await pipe([["SET", "colocops:chat:provider-probe", "1", "NX", "EX", 60]]);
  if (allowed !== "OK") return { text: "Un diagnostic a déjà été lancé dans la dernière minute. Réessaie dans un instant." };

  const lines = await Promise.all(Object.entries(names).map(async ([provider, name]) => {
    if (!providers.includes(provider)) return name + " · pas de clé configurée";
    const answer = await classifyWith("On manque de café, est-ce que tu peux en mettre dans les courses s’il te plaît ?", {
      only: provider, feature: "probe", timeoutMs: 8000
    });
    const details = answer.reason === "network" ? "connexion au fournisseur impossible" :
      ({ 401: "clé refusée", 403: "accès refusé", 404: "modèle indisponible", 429: "quota atteint (429)",
        503: "service indisponible (503)", 504: "délai dépassé" })[answer.status];
    const correct = answer.json?.intent === "add_shopping" && /^caf[ée]$/i.test(assistantItem(answer.json?.item) || "");
    const verdict = answer.status === 200 ? (correct ? "répond au test" : "réponse reçue, test de compréhension échoué") :
      details || `réponse inexploitable (${answer.status})`;
    return name + " · " + verdict;
  }));
  return { text: "Test des fournisseurs sur un exemple fictif\n\n" + lines.join("\n") };
}

async function answerFor(request, p) {
  const { people: PEOPLE } = getHousehold();
  switch (request.intent) {
    case "presence": {
      if (!["today", "tomorrow"].includes(request.day)) return { text: "Quelle soirée veux-tu vérifier, ce soir ou demain ?" };
      const today = parisDate();
      const midday = new Date(today + "T12:00:00Z");
      if (request.day === "tomorrow") midday.setUTCDate(midday.getUTCDate() + 1);
      const date = midday.toISOString().slice(0, 10);
      const day = midday.getUTCDay(), cell = legacyCell(weekForDate(date), day);
      const [rawCal, rawDinner] = await pipe([["HGETALL", `colocops:w:${cell.w}:cal`], ["HGETALL", `colocops:dinner:${date}`]]);
      const cal = hobj(rawCal);
      return { text: assistantPresence(date, PEOPLE, PEOPLE.map((_, person) => cal[`${person}|${cell.d}`]), hobj(rawDinner)), link: "planning" };
    }
    case "shopping": {
      const [raw] = await pipe([["HGETALL", "colocops:shop"]]);
      return { text: assistantShopping(jsonValues(raw)), link: "shopping" };
    }
    case "my_task": {
      if (!isPerson(p)) return { text: "Choisis ton prénom dans Ma semaine.", link: "week" };
      const [raw] = await pipe([["HGETALL", "colocops:swaps"]]);
      return { text: assistantTasks(tasksOf(p, weekForDate(parisDate()), jsonValues(raw))), link: "week", remember: true };
    }
    case "roles": {
      const [raw] = await pipe([["HGETALL", "colocops:swaps"]]);
      const week = weekForDate(parisDate()), swaps = jsonValues(raw);
      return { text: assistantRoles(PEOPLE, PEOPLE.map((_, person) => tasksOf(person, week, swaps))), link: "week", remember: true };
    }
    case "conversation":
      return { text: request.reply.trim().slice(0, 1000), conversation: true };
    case "add_shopping": {
      const item = assistantItem(request.item);
      if (!isPerson(p)) return { text: "Choisis ton prénom pour préparer l’ajout.", link: "week" };
      if (!item) return { text: "Quel article veux-tu ajouter ?" };
      return { text: "Je te propose cet ajout aux courses.", proposal: { type: "add_shopping", item } };
    }
    case "provider_status": {
      const providers = chatProviders().map(provider => names[provider]);
      const configured = providers.length === 2 ? `${providers[0]} est configuré en premier et ${providers[1]} en secours.` :
        providers.length ? `${providers[0]} est le seul fournisseur configuré pour l’instant.` : "Les clés des fournisseurs restent à configurer.";
      return { text: configured + " Écris « Teste les fournisseurs » pour vérifier leurs réponses séparément." };
    }
    case "test_providers":
      return testProviders();
    default:
      return { text: ASSISTANT_HELP };
  }
}

async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  if (!checkCode(req)) return res.status(401).json({ error: "code" });
  const b = body(req) || {};
  const last = Array.isArray(b.messages) ? b.messages.at(-1) : null;
  const text = typeof b.text === "string" ? b.text : last?.role === "user" ? last.text : null;
  if (typeof text !== "string" || !text.trim() || text.length > 600) return res.status(400).json({ error: "bad" });
  if (!hasDb()) return res.status(503).json({ error: "nodb" });
  try {
    const request = assistantIntent(text) || await interpret(text, b.p, b.history);
    if (request.limited) {
      const reason = {
        day: "La limite de demandes du jour est atteinte.",
        min: "Beaucoup de demandes viennent d’arriver.",
        provider: "Le fournisseur a atteint sa limite de demandes.",
        timeout: "Le fournisseur met trop de temps à répondre.",
        configuration: "L’interprétation des questions libres attend une configuration.",
        unavailable: "L’interprétation des questions libres est temporairement indisponible."
      }[request.limited];
      return res.json({ text: reason + " Les raccourcis « Ce soir », « Courses » et « Ma tâche » restent disponibles.", limited: request.limited });
    }
    return res.json(await answerFor(request, b.p));
  } catch {
    return res.status(503).json({ error: "unavailable" });
  }
}

export default workspaceRoute(handler);
