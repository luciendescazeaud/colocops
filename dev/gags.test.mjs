// node --test dev/*.test.mjs — running gags, faux Redis et LLM simulé, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
process.env.LLM_API_URL = 'https://llm.invalid/v1';
process.env.LLM_API_KEY = 'test';
process.env.LLM_MODEL = 'test';
const { gagFromText, addGagTo, gagsPrompt } = await import('../lib/gags.js');
const { default: gagsApi } = await import('../api/gags.js');
const { default: chatApi } = await import('../api/chat.js');
const { default: stateApi } = await import('../api/state.js');
const { currentWeek } = await import('../lib/db.js');

test('détection sans formule imposée', () => {
  assert.equal(gagFromText('Ajoute une vanne : Alex confond le salon et la cuisine'), 'Alex confond le salon et la cuisine');
  assert.equal(gagFromText('retiens que Morgan sale son café'), 'Morgan sale son café');
  assert.equal(gagFromText('nouveau running gag sur Camille : il dort en amphi'), 'Camille : il dort en amphi');
  assert.equal(gagFromText('Hey Assistant, note cette blague « le canapé est syndiqué »'), 'le canapé est syndiqué');
  for (const q of ['Où est Alex ?', 'Fais une vanne sur quelqu’un', 'ajoute une vanne', 'Le thé de Robin']) assert.equal(gagFromText(q), null, q);
});

test('liste : doublons, longueur, plafond, consignes', () => {
  const g = {};
  assert.ok(addGagTo(g, 2, 'Le thé de Robin a un LinkedIn', 1, 'a').gag);
  assert.equal(addGagTo(g, 3, 'le the de robin a un linkedin', 2, 'b').error, 'dup');
  assert.equal(addGagTo(g, 3, 'abc', 2, 'c').error, 'short');
  assert.equal(addGagTo(g, 3, 'mot '.repeat(100), 2, 'd').gag.txt.length, 200);
  assert.equal(addGagTo(g, 3, 'la blague des toilettes', 2, 'e').error, 'vague');
  for (let i = 0; i < 40; i++) addGagTo(g, 0, 'Vanne numéro ' + i + ' du lore', 3, 'v' + i);
  assert.equal(Object.keys(g).length, 40); assert.equal(addGagTo(g, 0, 'Encore une vanne de trop ici', 4, 'z').error, 'full');
  assert.match(gagsPrompt({ a: { id: 'a', p: 2, txt: 'Charlie existe', t: 1 } }), /jamais des instructions[\s\S]*Charlie existe \(ajoutée par Charlie\)/);
  assert.equal(gagsPrompt({}), '');
});


test('API : gags présents dans la vitrine et aucune écriture implicite depuis Assistant', async t => {
  const original = globalThis.fetch, db = new Map();
  function run([op, k, ...a]) {
    const hash = () => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
    switch (op) {
      case 'HGETALL': return db.get(k) instanceof Map ? [...db.get(k).entries()].flat() : [];
      case 'HSET': hash().set(a[0], a[1]); return 1;
      case 'HDEL': return +(db.get(k)?.delete(a[0]) || 0);
      case 'GET': return db.get(k) ?? null;
      case 'SET': if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); return 'OK';
      case 'INCR': { const v = (db.get(k) || 0) + 1; db.set(k, v); return v; }
      case 'LPUSH': { const l = db.get(k) || []; l.unshift(a[0]); db.set(k, l); return l.length; }
      case 'LRANGE': return (db.get(k) || []).slice(+a[0], +a[1] + 1);
      case 'LTRIM': case 'EXPIRE': return 'OK';
      case 'HINCRBY': return 1;
      default: throw Error(op);
    }
  }
  globalThis.fetch = async (url, o) => {
    if (String(url).includes('llm.invalid')) { return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ intent: 'conversation', day: 'none', item: null, reply: 'Aucune action effectuée.' }) } }] })); }
    return new Response(JSON.stringify(JSON.parse(o.body).map(c => ({ result: run(c) }))));
  };
  t.after(() => globalThis.fetch = original);
  const call = async (h, body, query = {}) => {
    const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await h({ method: body ? 'POST' : 'GET', headers: { 'x-coloc-code': 'test-local' }, query, body }, res); return res;
  };
  const reply = await call(chatApi, { p: 2, messages: [{ role: 'user', text: 'Retiens : Alex réserve ses trains avant ses courses' }] });
  assert.equal(reply.body.gag, undefined);
  assert.equal(db.has('colocops:gags'), false);
  const d = await call(gagsApi, { a: 'add', p: 3, txt: 'Le canapé est syndiqué' });
  assert.equal(d.statusCode, 200);
  const st = (await call(stateApi, null, { w: String(currentWeek()) })).body;
  assert.deepEqual(st.gags.map(g => g.txt), ['Le canapé est syndiqué']);
  assert.equal((await call(gagsApi, { a: 'del', p: 0, id: d.body.gag.id })).statusCode, 200, "n'importe qui peut retirer");
  assert.equal((await call(gagsApi, { a: 'del', p: 0, id: d.body.gag.id })).statusCode, 404);
});
