// node --test dev/*.test.mjs — mode absent / échange de semaines, faux Redis, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
const { owners, tasksOf, applySwap } = await import('../lib/swap.js');
const { default: swapApi } = await import('../api/swap.js');
const { default: stateApi } = await import('../api/state.js');
const { currentWeek } = await import('../lib/db.js');

test('logique : échange de semaines équilibré', () => {
  const cur = 10; let n = 0; const id = () => 's' + (n++);
  // Rotation de base : chaque tâche a un titulaire distinct
  assert.deepEqual([...owners(cur, [])].sort(), [0, 1, 2, 3, 4]);
  let r = applySwap([], { a: 'swap', w: cur }, 2, 1, cur, id);       // Charlie absent cette semaine
  assert.equal(r.item.s, 'open'); assert.match(r.log, /cette semaine/);
  assert.equal(applySwap(r.swaps, { a: 'swap', w: cur }, 2, 2, cur, id).error, 'dup');
  assert.equal(applySwap(r.swaps, { a: 'swapok', id: r.item.id }, 2, 2, cur, id).error, 'bad', 'pas son propre échange');
  r = applySwap(r.swaps, { a: 'swapok', id: r.item.id }, 3, 3, cur, id); // Morgan prend
  const S = r.swaps;
  assert.deepEqual(tasksOf(2, cur, S), []); assert.equal(tasksOf(3, cur, S).length, 2);
  assert.deepEqual(tasksOf(3, cur, S).sort(), [(2 + cur) % 5, (3 + cur) % 5].sort());
  assert.equal(tasksOf(2, cur + 1, S).length, 2); assert.deepEqual(tasksOf(3, cur + 1, S), []);
  assert.deepEqual(tasksOf(2, cur + 2, S), [(2 + cur + 2) % 5], 'rotation normale ensuite');
  // Chaque semaine, toutes les tâches restent attribuées
  for (const w of [cur, cur + 1]) assert.equal(new Set(owners(w, S)).size, 4);
  assert.equal(applySwap(S, { a: 'swap', w: cur + 1 }, 3, 4, cur, id).error, 'busy');
  assert.equal(applySwap(S, { a: 'swapdel', id: S[0].id }, 2, 5, cur, id).error, 'forbidden', 'semaine déjà commencée');
  assert.equal(applySwap(S, { a: 'swap', w: cur + 2 }, 0, 5, cur, id).error, 'week');
  // Échange futur annulable par l'un des deux
  let f = applySwap([], { a: 'swap', w: cur + 1 }, 0, 1, cur, id);
  f = applySwap(f.swaps, { a: 'swapok', id: f.item.id }, 1, 2, cur, id);
  assert.equal(applySwap(f.swaps, { a: 'swapdel', id: f.item.id }, 4, 3, cur, id).error, 'forbidden');
  assert.deepEqual(applySwap(f.swaps, { a: 'swapdel', id: f.item.id }, 1, 3, cur, id).swaps, []);
  // Les échanges terminés sont purgés
  assert.deepEqual(applySwap(S, { a: 'swap', w: cur + 3 }, 0, 9, cur + 3, id).swaps.filter(x => x.from === 2), []);
});


test('API : demande, acceptation, fil, lecture et organisateur', async t => {
  const original = globalThis.fetch, db = new Map(), w = currentWeek();
  function run([op, k, ...a]) {
    const hash = () => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
    switch (op) {
      case 'HGETALL': return db.has(k) && db.get(k) instanceof Map ? [...db.get(k).entries()].flat() : [];
      case 'HGET': return db.get(k)?.get?.(a[0]) ?? null;
      case 'HSET': hash().set(a[0], a[1]); return 1;
      case 'HDEL': return +(db.get(k)?.delete(a[0]) || 0);
      case 'GET': return db.get(k) ?? null;
      case 'SET': if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); return 'OK';
      case 'LPUSH': { const l = db.get(k) || []; l.unshift(a[0]); db.set(k, l); return l.length; }
      case 'LRANGE': return (db.get(k) || []).slice(+a[0], +a[1] + 1);
      case 'LTRIM': case 'EXPIRE': return 'OK';
      default: throw Error(op);
    }
  }
  globalThis.fetch = async (url, o) => new Response(JSON.stringify(JSON.parse(o.body).map(c => ({ result: run(c) }))));
  t.after(() => globalThis.fetch = original);
  const call = async (h, body, query = {}) => {
    const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await h({ method: body ? 'POST' : 'GET', headers: { 'x-coloc-code': 'test-local' }, query, body }, res); return res;
  };
  const org = ((4 - w) % 5 + 5) % 5, helper = (org + 1) % 5;
  const a = await call(swapApi, { a: 'swap', p: org, w });
  assert.equal(a.statusCode, 200); assert.equal(a.body.e.kind, 'swap');
  const ok = await call(swapApi, { a: 'swapok', p: helper, id: a.body.swaps[0].id });
  assert.equal(ok.body.swaps[0].s, 'ok');
  const st = (await call(stateApi, null, { w: String(w) })).body;
  assert.equal(st.swaps.length, 1); assert.equal(st.log.filter(e => e.kind === 'swap').length, 2);
  assert.deepEqual(st.swaplog.map(e => e.a), ['swapok', 'swap'], 'historique conservé'); assert.equal(st.swaplog[0].to, helper);
  // L'organisateur de la semaine devient le remplaçant
  db.set('colocops:actis', new Map([['x', JSON.stringify({ id: 'x', p: 0, txt: 'Raclette', t: 1 })]]));
  assert.equal((await call(stateApi, { a: 'pinacti', p: org, w, id: 'x', on: true })).statusCode, 403);
  assert.equal((await call(stateApi, { a: 'pinacti', p: helper, w, id: 'x', on: true })).statusCode, 200);
  assert.equal((await call(swapApi, { a: 'swapdel', p: 3, id: 'inconnu' })).statusCode, 404);
});
