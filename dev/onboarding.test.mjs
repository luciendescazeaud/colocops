import assert from "node:assert/strict";
import test from "node:test";
import { makeSetupConfig } from "../public/setup-model.mjs";
import { weekAt as currentWeek } from "../lib/week.js";

const draft = {
  name: "Maison des Lilas", focus: "tasks", members: ["Sam", "Inès", "Jo"],
  rotation: "fixed", tasks: ["Cuisine", "Tri", "Sol de l’entrée"]
};
const install = "installation-de-test-locale-012345";

test("la configuration donne des projets valides pour les trois usages", () => {
  for (const focus of ["tasks", "shopping", "shared"]) {
    const config = makeSetupConfig({ ...draft, focus });
    assert.equal(config.focus, focus);
    assert.equal(config.members.length, 3);
    assert.equal(config.tasks[2].name, "Sol de l’entrée");
  }
  assert.throws(() => makeSetupConfig({ ...draft, name: "<script>" }), /nom de coloc/);
  assert.throws(() => makeSetupConfig({ ...draft, members: ["a", "A", "b"] }), /pseudos différents/);
  assert.throws(() => makeSetupConfig({ ...draft, tasks: ["Une tâche"] }), /tâche par membre/);
});

test("installation, liens personnels et étapes mesurées sur trois membres", async t => {
  process.env.COLOC_SETUP_TOKEN = install;
  process.env.KV_REST_API_URL = "https://redis.invalid";
  process.env.KV_REST_API_TOKEN = "test";
  t.after(() => delete process.env.COLOC_SETUP_TOKEN);
  const { default: setup } = await import("../api/setup.js");
  const { default: state } = await import("../api/state.js");
  const { default: chat } = await import("../api/chat.js");

  const kv = new Map();
  const hashes = new Map();
  const lists = new Map();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://redis.invalid/pipeline");
    const result = JSON.parse(options.body).map(([op, key, ...args]) => {
      if (op === "GET") return kv.get(key) ?? null;
      if (op === "SET") {
        if (args.includes("NX") && kv.has(key)) return null;
        kv.set(key, args[0]);
        return "OK";
      }
      if (op === "HGETALL") return [...(hashes.get(key) || new Map()).entries()].flat();
      if (op === "HSET") {
        if (!hashes.has(key)) hashes.set(key, new Map());
        hashes.get(key).set(...args);
        return 1;
      }
      if (op === "LRANGE") return lists.get(key) || [];
      if (op === "LPUSH") {
        lists.set(key, [args[0], ...(lists.get(key) || [])]);
        return lists.get(key).length;
      }
      if (op === "EXPIRE" || op === "LTRIM") return 1;
      throw new Error(op);
    });
    return Response.json(result.map(result => ({ result })));
  });

  async function request(api, payload, token, query = {}) {
    const response = { statusCode: 200, setHeader() {}, status(code) { this.statusCode = code; return this; },
      json(data) { return { code:this.statusCode, data }; } };
    return api({ method:payload ? "POST" : "GET", headers: { "x-coloc-code": token }, body:payload, query }, response);
  }

  const w = currentWeek();
  assert.deepEqual((await request(setup)).data, { status: "setup_required" });
  assert.equal((await request(state, null, null, { w })).code, 409);
  assert.equal((await request(setup, { action:"start", secret:"invalide" })).code, 403);
  await request(setup, { action:"start", secret:install });
  const original = { action:"create", id:"a".repeat(32), secret:install, draft };
  const first = await request(setup, original);
  assert.equal(first.code, 200);
  assert.equal((await request(setup, original)).data.token, first.data.token);
  assert.equal((await request(setup, { ...original, id:"b".repeat(32) })).code, 409);
  assert.deepEqual((await request(setup)).data, { status: "join_required" });

  const owner = (await request(setup, null, first.data.token, { view:"owner" })).data;
  const invite = owner.invitations[1];
  assert.equal(invite.name, "Jo");
  assert.equal((await request(setup, { action:"preview", invitation:invite.token + "x" })).code, 403);
  assert.equal((await request(state, null, invite.token, { w })).code, 401);
  assert.deepEqual((await request(setup, { action:"preview", invitation:invite.token })).data,
    { name:"Maison des Lilas", profile:"Jo", focus:"tasks" });
  const guest = (await request(setup, { action:"join", invitation:invite.token })).data;
  assert.equal(guest.member, 2);
  assert.equal((await request(setup, null, guest.token, { view:"owner" })).code, 403);
  assert.equal((await request(state, { a:"done", w, p:0, on:true }, guest.token)).code, 403);
  assert.match((await request(chat, { text:"Ma tâche", p:2 }, guest.token)).data.text, /Sol de l’entrée/);
  await request(setup, { action:"first_value" }, guest.token);
  assert.equal((await request(state, { a:"done", w, p:2, on:true }, guest.token)).code, 200);
  const profile = (await request(state, null, first.data.token, { w })).data;
  assert.ok(profile.done[2]);
  const { milestones } = (await request(setup, null, first.data.token, { view:"owner" })).data;
  assert.ok(milestones.started <= milestones.created);
  for (const type of ["opened", "joined", "first_value", "first_action"]) {
    assert.ok(milestones[type][2]);
    assert.equal(milestones[type][1], null);
  }
});

test("un jeton d’installation mal formé indique le réglage à corriger", async t => {
  process.env.KV_REST_API_URL ||= "https://redis.invalid";
  process.env.KV_REST_API_TOKEN ||= "test";
  t.after(() => delete process.env.COLOC_SETUP_TOKEN);
  const { default: setup } = await import("../api/setup.js");
  const { default: state } = await import("../api/state.js");
  t.mock.method(globalThis, "fetch", async () => { throw new Error("aucun appel à la base attendu"); });
  const request = (api, payload) => api({ method: payload ? "POST" : "GET", headers: {}, body: payload, query: {} }, {
    statusCode: 200, setHeader() {}, status(code) { this.statusCode = code; return this; },
    json(data) { return { code: this.statusCode, data }; }
  });

  for (const token of ["trop-court", "jeton avec espaces et accents é 0123456789"]) {
    process.env.COLOC_SETUP_TOKEN = token;
    assert.deepEqual(await request(setup), { code: 503, data: { status: "unavailable", problems: ["setup_token"] } });
    assert.equal((await request(setup, { action: "start", secret: token })).code, 503);
    assert.deepEqual((await request(state)).data, { error: "setup_unavailable", problems: ["setup_token"] });
  }
  delete process.env.COLOC_SETUP_TOKEN;
  assert.deepEqual((await request(setup)).data, { status: "legacy" });
});
