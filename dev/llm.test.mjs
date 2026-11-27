import assert from "node:assert/strict";
import test from "node:test";

process.env.LLM_API_URL = "https://primary.invalid/v1/";
process.env.LLM_API_KEY = "test-primary-key";
process.env.LLM_MODEL = "test-primary";
process.env.LLM_FALLBACK_API_URL = "https://fallback.invalid/v1";
process.env.LLM_FALLBACK_API_KEY = "test-fallback-key";
process.env.LLM_FALLBACK_MODEL = "test-fallback";
const { chat, llmProviders } = await import("../lib/llm.js");
const { checkCode } = await import("../lib/db.js");
const messages = [{ role: "user", text: "exemple fictif" }];
const schema = { name: "demo", schema: { type: "object", properties: { item: { type: "string" } }, required: ["item"], additionalProperties: false } };

test("un refus du LLM principal active le secours avec le même schéma", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: url.href, key: init.headers.Authorization, payload: JSON.parse(init.body) });
    if (url.hostname === "primary.invalid") return Response.json({}, { status: 429 });
    return Response.json({ choices: [{ message: { content: '{"item":"lait"}' } }] });
  });
  const answer = await chat({ system: "Réponds au format demandé.", messages, schema },
    { acceptsJson: value => typeof value.item === "string", timeoutMs: 1000 });
  assert.deepEqual(answer.json, { item: "lait" });
  assert.deepEqual(calls.map(call => call.url), ["https://primary.invalid/v1/chat/completions", "https://fallback.invalid/v1/chat/completions"]);
  assert.deepEqual(calls.map(call => call.key), ["Bearer test-primary-key", "Bearer test-fallback-key"]);
  for (const { payload } of calls) assert.deepEqual(payload.response_format.json_schema, { ...schema, strict: true });
});

test("un endpoint incomplet est ignoré et une réponse invalide n’est pas acceptée", async t => {
  const previous = process.env.LLM_API_URL;
  process.env.LLM_API_URL = "http://primary.invalid/v1";
  t.after(() => process.env.LLM_API_URL = previous);
  assert.deepEqual(llmProviders(), ["fallback"]);
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.hostname, "fallback.invalid");
    return Response.json({ choices: [{ message: { content: '{"other":true}' } }] });
  });
  const answer = await chat({ messages, schema }, { acceptsJson: value => typeof value.item === "string" });
  assert.equal(answer.status, 502);
  assert.equal(answer.reason, "invalid_response");
});

test("le code d’accès absent ne déverrouille jamais les données partagées", t => {
  const previous = process.env.COLOC_CODE;
  t.after(() => previous === undefined ? delete process.env.COLOC_CODE : process.env.COLOC_CODE = previous);
  delete process.env.COLOC_CODE;
  assert.equal(checkCode({ headers: {} }), false);
  process.env.COLOC_CODE = "code-local-fictif";
  assert.equal(checkCode({ headers: {} }), false);
  assert.equal(checkCode({ headers: { "x-coloc-code": "code-local-fictif" } }), true);
});
