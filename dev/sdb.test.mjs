// node --test dev/*.test.mjs — salles de bain, faux Redis, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
const { sdbOwner, sdbOf, sdbGroup } = await import('../lib/sdb.js');
const { SDB } = await import("../public/household.mjs");
const { default: stateApi } = await import('../api/state.js');
const { currentWeek } = await import('../lib/db.js');

test('rotation indépendante et semaines négatives', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(w => sdbOwner('principale', w)), [0, 1, 2, 3, 4, 0]);
  assert.equal(sdbOwner('principale', -1), 4);
  assert.equal(sdbOf(2, 0), null);
  assert.equal(sdbOf(2, 2), 'principale');
  assert.equal(sdbGroup(1), 'principale');
});


test('API : validation réservée au responsable, sans toucher à la tâche principale', async t => {
  const original = globalThis.fetch, db = new Map(), w = currentWeek();
  function run([op, k, ...a]) {
    const hash = () => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
    switch (op) {
      case 'HGET': return db.get(k)?.get?.(a[0]) ?? null;
      case 'HSET': hash().set(a[0], a[1]); return 1;
      case 'HDEL': return +(db.get(k)?.delete(a[0]) || 0);
      case 'LPUSH': { const l = db.get(k) || []; l.unshift(a[0]); db.set(k, l); return l.length; }
      case 'LRANGE': return (db.get(k) || []).slice(+a[0], +a[1] + 1);
      case 'LREM': { db.set(k, (db.get(k) || []).filter(x => x !== a[1])); return 1; }
      case 'LTRIM': case 'EXPIRE': return 'OK';
      default: throw Error(op);
    }
  }
  globalThis.fetch = async (url, o) => new Response(JSON.stringify(JSON.parse(o.body).map(c => ({ result: run(c) }))));
  t.after(() => globalThis.fetch = original);
  const call = async body => {
    const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await stateApi({ method: 'POST', headers: { 'x-coloc-code': 'test-local' }, query: {}, body }, res); return res;
  };
  const owner = sdbOwner('principale', w), other = SDB.principale.who.find(p => p !== owner);
  assert.equal((await call({ a: 'done', w, p: other, on: true, k: 'principale' })).statusCode, 400);
  assert.equal((await call({ a: 'done', w, p: owner, on: true, k: 'principale' })).statusCode, 200);
  const KD = `colocops:w:${w}:done`;
  assert.ok(db.get(KD).has('sdb:principale')); assert.equal(db.get(KD).has(String(owner)), false);
  assert.equal((await call({ a: 'ack', w, p: other, to: owner, k: 'principale' })).body.acks[0], other);
  await call({ a: 'done', w, p: owner, on: false, k: 'principale' });
  assert.equal(db.get(KD).has('sdb:principale'), false);
  assert.equal((db.get(`colocops:w:${w}:log`) || []).length, 0);
});
