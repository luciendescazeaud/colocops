import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

process.env.COLOC_CODE = "code-test";
process.env.KV_REST_API_URL = "https://redis.invalid";
process.env.KV_REST_API_TOKEN = "test";
const { default: household } = await import("../api/household.js");
const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const paths = ["/api/fridge", "/api/llm", "/api/receipt"];

test("Vercel Hobby : plafond de 12 fonctions et trois URL redirigées vers le même handler", () => {
  const functions = readdirSync(new URL("../api/", import.meta.url)).filter(name => name.endsWith(".js"));
  assert.ok(functions.length <= 12);
  assert.equal(config.functions["api/household.js"].maxDuration, 40);
  for (const path of paths) {
    assert.ok(!functions.includes(path.slice(5) + ".js"));
    assert.equal(config.rewrites.find(x => x.source === path).destination, "/api/household?__vitrine_route=" + path.slice(5));
  }
  for (const cron of config.crons) assert.ok(functions.includes(new URL(cron.path, "http://localhost").pathname.slice(5) + ".js"));
});

test("réécritures : méthodes, code coloc et date des mesures conservés", async t => {
  const handle = async (url, { method = "GET", query = {}, authorized = false } = {}) => {
    const res = { code: 200, setHeader() {}, status(n) { this.code = n; return this; }, json(data) { return { code: this.code, data }; } };
    const headers = authorized ? { "x-coloc-code": "code-test" } : {};
    return household({ url, method, query, headers }, res);
  };
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.match(url, /^https:\/\/redis\.invalid\/pipeline$/);
    const commands = JSON.parse(init.body);
    assert.ok(commands.length > 0);
    assert.ok(commands.every(([op, key]) => op === "HGETALL" && key.startsWith("colocops:llm:2026-11-20:")));
    return Response.json(commands.map(() => ({ result: [] })));
  });

  for (const url of paths) assert.equal((await handle(url)).code, 401);
  assert.equal((await handle("/api/household", { query: { __vitrine_route: "fridge" } })).code, 401);
  assert.equal((await handle("/api/household", { method: "PUT", query: { __vitrine_route: "receipt" } })).code, 405);
  assert.equal((await handle("/api/household", { query: { __vitrine_route: "constructor" } })).code, 404);
  assert.equal((await handle("/api/household", { query: { __vitrine_route: ["receipt", "llm"] } })).code, 404);

  const accepted = await handle("/api/household?__vitrine_route=llm&date=2026-11-20",
    { authorized: true, query: { __vitrine_route: "llm", date: "2026-11-20" } });
  assert.equal(accepted.code, 200);
  assert.equal(accepted.data.date, "2026-11-20");
});
