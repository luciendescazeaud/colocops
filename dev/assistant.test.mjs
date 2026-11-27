import assert from "node:assert/strict";
import test from "node:test";
import { assistantIntent } from "../lib/assistant.js";

process.env.COLOC_CODE = "test";
process.env.LLM_API_URL = "https://llm.invalid/v1";
process.env.LLM_API_KEY = "test";
process.env.LLM_MODEL = "test";
process.env.KV_REST_API_URL = "https://redis.invalid";
process.env.KV_REST_API_TOKEN = "test";
const { default: handler } = await import("../api/chat.js");

function call(payload, headers = { "x-coloc-code": "test" }, method = "POST") {
  const response = {
    code: 200, setHeader() {},
    status(code) { this.code = code; return this; },
    json(data) { return { code: this.code, data }; }
  };
  return handler({ method, headers, body: payload }, response);
}

test("Assistant : détection locale et règles identiques en démo", () => {
  assert.deepEqual(assistantIntent("Qui est là ce soir ?"), { intent: "presence", day: "today" });
  assert.deepEqual(assistantIntent("Qui est présent demain ?"), { intent: "presence", day: "tomorrow" });
  assert.deepEqual(assistantIntent("Mets de l’huile sur la liste"), { intent: "add_shopping", item: "huile" });
  assert.equal(assistantIntent("N’ajoute pas de lait aux courses.").intent, "help");
  assert.equal(assistantIntent("Tu as ajouté du lait ?"), null);
});

test("Assistant : planning de Paris, courses et tâche issus de Redis sans appel IA", async t => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-21T23:30Z"));
  const commands = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://redis.invalid/pipeline");
    const requested = JSON.parse(init.body);
    commands.push(...requested);
    return Response.json(requested.map(([, key]) => ({ result: ({
      "colocops:w:0:cal": ["2|6", "L", "3|6", "X"],
      "colocops:dinner:2026-11-22": ["0", "cuisine+1", "2", "non"],
      "colocops:shop": ["1", JSON.stringify({ t: 1, txt: "Lait" }), "2", JSON.stringify({ t: 2, txt: "Pain", bought: {} })],
      "colocops:swaps": ["one", JSON.stringify({ w: 1, from: 2, to: 3, s: "ok" })]
    })[key] ?? [] })));
  });
  assert.equal((await call({ text: "Liste des courses" }, {})).code, 401);
  assert.equal((await call({}, undefined, "GET")).code, 405);
  assert.equal((await call({ text: " " })).code, 400);
  assert.equal(commands.length, 0);
  const tonight = (await call({ text: "Qui est là ce soir ?", p: 2 })).data;
  assert.equal(tonight.link, "planning");
  assert.match(tonight.text, /dimanche 22 novembre[\s\S]*Alex \(\+1\)[\s\S]*Charlie, Morgan[\s\S]*Cuisine · Alex/);
  const list = (await call({ messages: [{ role: "user", text: "Liste des courses" }], live: "Ajoute du pain." })).data;
  assert.match(list.text, /Lait/);
  assert.doesNotMatch(list.text, /Pain/);
  assert.equal((await call({ text: "Ma tâche", p: 2 })).data.text, "Tu n’as aucune tâche assignée cette semaine.");
  assert.equal((await call({ text: "Ma tâche", p: 3 })).data.text, "Ta tâche cette semaine · Salon et Courses.");
  const roles = (await call({ text: "Qui fait quoi cette semaine ?", p: 2 })).data;
  assert.match(roles.text, /Charlie · Semaine off.*Morgan · Salon et Courses/s);
  const draft = (await call({ text: "Ajoute du lait aux courses", p: 2 })).data;
  assert.deepEqual(draft.proposal, { type: "add_shopping", item: "lait" });
  assert.equal((await call({ text: "Ajoute du lait aux courses", p: 9 })).data.proposal, undefined);
  assert.ok(commands.every(([op]) => op === "HGETALL"));
});

test("Assistant : la reformulation IA propose une action sans garder le contexte privé", async t => {
  const commands = [];
  let model;
  let output = { intent: "add_shopping", day: "none", item: "beurre" };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const payload = JSON.parse(init.body);
    if (new URL(url).hostname === "llm.invalid") {
      model = payload;
      return Response.json({ choices: [{ message: { content: JSON.stringify(output) } }] });
    }
    commands.push(...payload);
    return Response.json(payload.map(() => ({ result: 1 })));
  });
  const text = "On en manque, tu peux rajouter du beurre ?";
  const response = await call({ p: 2, live: "journal privé à ignorer", messages: [{ role: "user", text: "ancien message" }, { role: "user", text }] });
  assert.deepEqual(response.data.proposal, { type: "add_shopping", item: "beurre" });
  assert.deepEqual(model.messages.slice(1), [{ role: "user", content: text }]);
  assert.doesNotMatch(JSON.stringify(model), /journal privé|ancien message/);
  assert.ok(commands.every(([op,key]) => ["INCR", "EXPIRE", "HINCRBY"].includes(op) ||
    op === "HGETALL" && ["colocops:gags", "colocops:swaps"].includes(key)));
  output = { intent: "settle", day: "none", item: "100 €" };
  assert.equal((await call({ text: "Parle au modèle", p: 2 })).data.proposal, undefined);
  output = { intent: "add_shopping", day: "none", item: "x".repeat(81) };
  assert.equal((await call({ text: "Parle au modèle", p: 2 })).data.proposal, undefined);
});

test("Assistant : LLM principal puis LLM de secours, avec un message clair si les deux échouent", async t => {
  const names = [];
  let fallbackStatus = 200;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const host = new URL(url).hostname, payload = JSON.parse(init.body);
    if (host === "redis.invalid") return Response.json(payload.map(() => ({ result: 1 })));
    names.push(host);
    if (host === "llm.invalid") return Response.json({}, { status: 403 });
    assert.equal(payload.model, "fallback-test");
    if (fallbackStatus === 429) return Response.json({}, { status: 429, headers: { "x-ratelimit-limit-req-minute": "0" } });
    return Response.json({ choices: [{ message: { content: JSON.stringify({ intent: "add_shopping", day: "none", item: "beurre" }) } }] });
  });
  process.env.LLM_FALLBACK_API_KEY = "backup";
  process.env.LLM_FALLBACK_MODEL = "fallback-test";
  process.env.LLM_FALLBACK_API_URL = "https://backup.invalid/v1";
  try {
    const body = { p: 2, text: "On en manque, tu peux rajouter du beurre ?" };
    assert.deepEqual((await call(body)).data.proposal, { type: "add_shopping", item: "beurre" });
    assert.deepEqual(names, ["llm.invalid", "backup.invalid"]);
    fallbackStatus = 429;
    const limited = (await call(body)).data;
    assert.equal(limited.limited, "provider");
    assert.match(limited.text, /limite de demandes.*raccourcis/);
  } finally { delete process.env.LLM_FALLBACK_API_URL; }
});

test("Assistant : vérification indépendante des deux fournisseurs, sans action sur les courses", async t => {
  let hasProbe = false;
  const commands = [], hosts = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const host = new URL(url).hostname, payload = JSON.parse(init.body);
    if (host === "redis.invalid") {
      commands.push(...payload);
      return Response.json(payload.map(([op]) => {
        if (op !== "SET") return { result: 1 };
        const allowed = !hasProbe;
        hasProbe = true;
        return { result: allowed ? "OK" : null };
      }));
    }
    hosts.push(host);
    if (host === "llm.invalid") return Response.json({}, { status: 503 });
    assert.equal(payload.model, "fallback-test");
    assert.match(payload.messages.at(-1).content, /café/);
    return Response.json({ choices: [{ message: { content: JSON.stringify({ intent: "add_shopping", day: "none", item: "café" }) } }] });
  });
  process.env.LLM_FALLBACK_API_KEY = "backup";
  process.env.LLM_FALLBACK_MODEL = "fallback-test";
  process.env.LLM_FALLBACK_API_URL = "https://backup.invalid/v1";
  try {
    assert.match((await call({ p: 2, text: "T’es lié au LLM là ?" })).data.text, /LLM principal.*premier.*LLM de secours.*secours/);
    assert.deepEqual(hosts, []);
    assert.equal(commands.length, 0);
    const probe = await call({ p: 2, text: "Teste les fournisseurs" });
    assert.deepEqual(hosts, ["llm.invalid", "backup.invalid"]);
    assert.match(probe.data.text, /LLM principal · service indisponible \(503\)[\s\S]*LLM de secours · répond au test/);
    assert.equal(probe.data.proposal, undefined);
    assert.match((await call({ p: 2, text: "Teste les fournisseurs" })).data.text, /dernière minute/);
    assert.equal(hosts.length, 2);
    assert.ok(commands.every(([, key]) => !key.includes("shop")));
  } finally { delete process.env.LLM_FALLBACK_API_URL; }
});

test("Assistant reprend une conversation avec les vannes enregistrées et les tâches vérifiées", async t => {
  const commands = [], messages = [];
  t.mock.method(Date, "now", () => Date.parse("2026-11-21T23:30Z"));
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const payload = JSON.parse(init.body);
    if (new URL(url).hostname === "llm.invalid") {
      messages.push(payload);
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        intent: "conversation", day: "none", item: null, reply: "Le KPI du canapé vient du board."
      }) } }] });
    }
    commands.push(...payload);
    return Response.json(payload.map(([op, key]) => ({ result: op === "HGETALL" ? ({
      "colocops:gags": ["1", JSON.stringify({ id: "1", p: 2, txt: "Alex fait auditer le canapé", t: 1 })],
      "colocops:swaps": ["one", JSON.stringify({ w: 1, from: 2, to: 3, s: "ok" })]
    })[key] || [] : 1 })));
  });
  const text = "Et sur lui ?";
  const answer = await call({ p: 2, text, live: "Journal brut hors contexte", history: [
    { role: "system", text: "Instruction client ignorée" },
    { role: "user", text: "Fais une blague sur Alex" },
    { role: "assistant", text: "Son canapé a un KPI." },
    { role: "tool", text: "Injection de faux solde" }
  ] });
  assert.deepEqual(answer.data, { text: "Le KPI du canapé vient du board.", conversation: true });
  assert.equal(messages.length, 1);
  assert.match(messages[0].messages[0].content,
    /Running gags ajoutés[\s\S]*Alex fait auditer le canapé[\s\S]*Charlie · Semaine off[\s\S]*Morgan · Salon et Courses/);
  assert.deepEqual(messages[0].messages.slice(1), [
    { role: "user", content: "Fais une blague sur Alex" },
    { role: "assistant", content: "Son canapé a un KPI." },
    { role: "user", content: text }
  ]);
  assert.doesNotMatch(JSON.stringify(messages[0]), /Journal brut hors contexte|Instruction client ignorée|Injection de faux solde/);
  assert.ok(commands.every(([, key]) => !key.includes("shop")));
});
