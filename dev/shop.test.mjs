// node --test dev/*.test.mjs — courses et essentiels, faux Redis, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
const { applyShop, seedEss } = await import('../lib/shop.js');
const { default: shopApi } = await import('../api/shop.js');
const { default: stateApi } = await import('../api/state.js');
const { currentWeek } = await import('../lib/db.js');

test('logique : liste, essentiels, doublons', () => {
  let n = 0; const id = () => 'i' + (n++);
  const shop = {}, ess = Object.fromEntries(seedEss(1).map(x => [x.id, x]));
  assert.equal(applyShop(shop, ess, { a: 'add', txt: '  Pâtes ' }, 2, 10, id).item.txt, 'Pâtes');
  assert.equal(applyShop(shop, ess, { a: 'add', txt: 'pates' }, 3, 11, id).dup, true, 'même article sans accent');
  assert.equal(Object.keys(shop).length, 1);
  // Essentiel qui manque → article lié ajouté une seule fois ; l'acheter remet l'essentiel à OK
  applyShop(shop, ess, { a: 'ess', id: 'e0', s: 'low' }, 1, 12, id);
  applyShop(shop, ess, { a: 'ess', id: 'e0', s: 'out' }, 1, 13, id);
  const linked = Object.values(shop).filter(x => x.ess === 'e0');
  assert.equal(linked.length, 1); assert.equal(ess.e0.s, 'out'); assert.equal(ess.e0.by, 1);
  applyShop(shop, ess, { a: 'buy', id: linked[0].id }, 4, 14, id);
  assert.equal(ess.e0.s, 'ok'); assert.deepEqual(shop[linked[0].id].bought, { p: 4, t: 14 });
  // Effacer les achetés, remettre un essentiel à OK retire son article
  applyShop(shop, ess, { a: 'clear' }, 0, 15, id);
  assert.equal(Object.values(shop).some(x => x.bought), false);
  applyShop(shop, ess, { a: 'ess', id: 'e1', s: 'out' }, 0, 16, id);
  applyShop(shop, ess, { a: 'ess', id: 'e1', s: 'ok' }, 0, 17, id);
  assert.equal(Object.values(shop).some(x => x.ess === 'e1'), false);
  // Retirer (×) un article venu d'un essentiel le remet à OK
  applyShop(shop, ess, { a: 'ess', id: 'e2', s: 'out' }, 0, 20, id);
  const e2 = Object.values(shop).find(x => x.ess === 'e2');
  applyShop(shop, ess, { a: 'del', id: e2.id }, 3, 21, id);
  assert.equal(ess.e2.s, 'ok'); assert.equal(ess.e2.by, 3);
  assert.equal(applyShop(shop, ess, { a: 'essadd', n: 'pq' }, 0, 18, id).error, 'dup');
  assert.equal(applyShop(shop, ess, { a: 'ess', id: 'e0', s: 'bof' }, 0, 19, id).error, 'bad');
  assert.equal(applyShop(shop, ess, { a: 'buy', id: 'nope' }, 0, 19, id).error, 'notfound');
});


test('API : écriture, lecture dans /api/state, code coloc', async t => {
  const original = globalThis.fetch, db = new Map();
  let ledgerLength = 0, race = null;
  function run([op, k, ...a]) {
    const hash = () => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
    switch (op) {
      case 'HGETALL': return db.has(k) ? [...db.get(k).entries()].flat() : [];
      case 'HSET': hash().set(a[0], a[1]); return 1;
      case 'HDEL': return +(db.get(k)?.delete(a[0]) || 0);
      case 'GET': return db.get(k) ?? null;
      case 'INCR': { const next = Number(db.get(k) || 0) + 1; db.set(k, next); return next; }
      case 'SET': if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); return 'OK';
      case 'LRANGE': return [];
      case 'LLEN': return ledgerLength;
      case 'EVAL':
        assert.ok(k.includes('-- ColocOps receipt basket'));
        if (race) { race(); race = null; }
        if (+a[6] !== ledgerLength || +a[7] !== Number(db.get(a[5]) || 0)) return 0;
        for (const change of JSON.parse(a[8])) run(change);
        run(['INCR', a[5]]);
        return 1;
      case 'DEL': return +db.delete(k);
      default: throw Error(op);
    }
  }
  globalThis.fetch = async (url, o) => new Response(JSON.stringify(JSON.parse(o.body).map(c => ({ result: run(c) }))));
  t.after(() => globalThis.fetch = original);
  const call = async (h, body, code = 'test-local', query = {}) => {
    const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await h({ method: body ? 'POST' : 'GET', headers: { 'x-coloc-code': code }, query, body }, res); return res;
  };
  assert.equal((await call(shopApi, { a: 'add', p: 2, txt: 'Lait' }, 'faux')).statusCode, 401);
  assert.equal((await call(shopApi, { a: 'add', p: 9, txt: 'Lait' })).statusCode, 400);
  const r = await call(shopApi, { a: 'add', p: 2, txt: 'Lait' });
  assert.equal(r.statusCode, 200); assert.equal(r.body.shop.length, 1); assert.equal(r.body.ess.length, 12, 'essentiels posés au premier appel');
  await call(shopApi, { a: 'ess', p: 3, id: 'e0', s: 'out' });
  const st = (await call(stateApi, null, 'test-local', { w: String(currentWeek()) })).body;
  assert.equal(st.shop.length, 2); assert.equal(st.ess.find(e => e.id === 'e0').s, 'out');
  assert.equal(db.get('colocops:ess').size, 12, 'pas de second ensemencement');
  assert.equal((await call(shopApi, { a: 'buy', p: 2, id: 'inconnu' })).statusCode, 404);
  // Un ticket validé après la lecture garde son acheteur malgré un achat manuel en vol.
  const milk = r.body.shop[0];
  race = () => {
    ledgerLength++;
    db.get('colocops:shop').set(milk.id, JSON.stringify({ ...milk, bought: { p: 4, t: 12 } }));
  };
  const manual = await call(shopApi, { a: 'buy', p: 2, id: milk.id, on: true });
  assert.equal(manual.statusCode, 200);
  assert.equal(manual.body.shop.find(x => x.id === milk.id).bought.p, 4);

  const chatAnswer = { a: 'add', p: 2, txt: 'Amandes', requestId: 'c4ec20a407c0f4117fff2375' };
  const [one, two] = await Promise.all([call(shopApi, chatAnswer), call(shopApi, { a: 'add', p: 3, txt: 'amandes' })]);
  assert.equal(one.statusCode, 200);
  assert.equal(two.statusCode, 200);
  const saved = [...db.get('colocops:shop').values()].map(JSON.parse).filter(item => /amandes/i.test(item.txt));
  assert.equal(saved.length, 1, 'un concurrent ne crée pas un doublon');
  assert.equal(saved[0].id, chatAnswer.requestId);
  await call(shopApi, { a: 'buy', p: 2, id: saved[0].id, on: true });
  const retry = await call(shopApi, chatAnswer);
  assert.equal(retry.statusCode, 200);
  assert.equal(retry.body.dup, true);
  assert.ok(retry.body.shop.find(item => item.id === saved[0].id).bought);
  assert.equal((await call(shopApi, { ...chatAnswer, txt: 'Pâtes' })).statusCode, 409);

  // « Je suis aux courses » : visible par tous, seul celui qui fait les courses peut terminer
  assert.equal((await call(shopApi, { a: 'trip', p: 1, on: true })).body.trip.p, 1);
  assert.equal((await call(stateApi, null, 'test-local', { w: String(currentWeek()) })).body.trip.p, 1);
  assert.equal((await call(shopApi, { a: 'trip', p: 3, on: false })).body.trip.p, 1, 'un autre ne peut pas terminer');
  await call(shopApi, { a: 'trip', p: 1, on: false });
  assert.equal((await call(stateApi, null, 'test-local', { w: String(currentWeek()) })).body.trip, null);
});
