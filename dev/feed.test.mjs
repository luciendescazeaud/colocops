// node --test dev/*.test.mjs — fil façon LinkedIn : réactions et commentaires, faux Redis, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
const { default: stateApi } = await import('../api/state.js');
const { currentWeek } = await import('../lib/db.js');

test('réactions (une par personne), commentaires, anti-spam, suppression de ses commentaires', async t => {
  const original = globalThis.fetch, db = new Map(), w = currentWeek();
  function run([op, k, ...a]) {
    const hash = () => { if (!db.has(k)) db.set(k, new Map()); return db.get(k); };
    switch (op) {
      case 'HGETALL': return db.get(k) instanceof Map ? [...db.get(k).entries()].flat() : [];
      case 'HGET': return db.get(k)?.get?.(a[0]) ?? null;
      case 'HSET': hash().set(a[0], a[1]); return 1;
      case 'HDEL': return +(db.get(k)?.delete?.(a[0]) || 0);
      case 'HLEN': return db.get(k)?.size || 0;
      case 'GET': return db.get(k) ?? null;
      case 'SET': if (a.includes('NX') && db.has(k)) return null; db.set(k, a[0]); return 'OK';
      case 'LRANGE': return (db.get(k) || []).slice(+a[0], +a[1] + 1);
      case 'LPUSH': { const l = db.get(k) || []; l.unshift(a[0]); db.set(k, l); return l.length; }
      case 'LTRIM': return 'OK';
      case 'EXPIRE': return 1;
      default: throw Error(op);
    }
  }
  globalThis.fetch = async (url, o) => new Response(JSON.stringify(JSON.parse(o.body).map(c => ({ result: run(c) }))));
  t.after(() => globalThis.fetch = original);
  const call = async (body, query = {}) => {
    const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await stateApi({ method: body ? 'POST' : 'GET', headers: { 'x-coloc-code': 'test-local' }, query, body }, res); return res;
  };
  const eid = `${Date.now()}-2`;
  assert.equal((await call({ a: 'react', w, p: 0, eid, r: 'licorne' })).statusCode, 400);
  assert.equal((await call({ a: 'react', w, p: 0, eid: 'pas-un-id', r: 'bravo' })).statusCode, 400);
  await call({ a: 'react', w, p: 0, eid, r: 'bravo' });
  await call({ a: 'react', w, p: 0, eid, r: 'scalable' });
  await call({ a: 'react', w, p: 3, eid, r: 'seche' });
  const c = await call({ a: 'cmt', w, p: 1, eid, txt: '  Très inspirant  ' });
  assert.equal(c.body.c.txt, 'Très inspirant');
  assert.equal((await call({ a: 'cmt', w, p: 1, eid, txt: 'encore' })).body.limited, true, '1 commentaire / 10 s');
  let st = (await call(null, { w: String(w) })).body;
  assert.deepEqual(st.react, { [`${eid}|0`]: 'scalable', [`${eid}|3`]: 'seche' }, 'une réaction par personne, la dernière gagne');
  assert.equal(st.cmt.length, 1); assert.equal(st.cmt[0].eid, eid); assert.equal(st.cmt[0].p, 1);
  assert.equal((await call({ a: 'delcmt', w, p: 2, id: c.body.c.id })).statusCode, 400, 'pas le commentaire des autres');
  await call({ a: 'delcmt', w, p: 1, id: c.body.c.id });
  await call({ a: 'react', w, p: 3, eid, r: '' });
  st = (await call(null, { w: String(w) })).body;
  assert.equal(st.cmt.length, 0); assert.deepEqual(st.react, { [`${eid}|0`]: 'scalable' });
  // Badges : une seule annonce par personne, badge et semaine (même depuis deux téléphones)
  assert.equal((await call({ a: 'badge', w, p: 2, b: 'Masterclass!' })).statusCode, 400);
  assert.ok((await call({ a: 'badge', w, p: 2, b: 'masterclass', txt: '🎖️ a débloqué le badge 🎓 Masterclass' })).body.e);
  assert.equal((await call({ a: 'badge', w, p: 2, b: 'masterclass', txt: 'doublon' })).body.dup, true);
  assert.equal((db.get(`colocops:w:${w}:log`) || []).length, 1);
  // Sondages : création, vote, changement de vote, retrait, clôture réservée au créateur
  assert.equal((await call({ a: 'poll', w, p: 1, q: 'Bowling ?', o: ['Oui'] })).statusCode, 400, 'au moins 2 options');
  const poll = (await call({ a: 'poll', w, p: 1, q: 'Bowling ou escalade ?', o: ['Bowling', 'Escalade', 'Les deux'] })).body.poll;
  await call({ a: 'pvote', w, p: 2, id: poll.id, o: 0 }); await call({ a: 'pvote', w, p: 2, id: poll.id, o: 1 }); await call({ a: 'pvote', w, p: 3, id: poll.id, o: 2 });
  assert.equal((await call({ a: 'pvote', w, p: 3, id: poll.id, o: 7 })).statusCode, 400);
  await call({ a: 'pvote', w, p: 3, id: poll.id, o: -1 });
  st = (await call(null, { w: String(w) })).body;
  assert.equal(st.polls[0].q, 'Bowling ou escalade ?'); assert.deepEqual(st.pvotes, { [`${poll.id}|2`]: '1' });
  assert.equal((await call({ a: 'pclose', w, p: 0, id: poll.id })).statusCode, 403);
  await call({ a: 'pclose', w, p: 1, id: poll.id });
  assert.equal((await call({ a: 'pvote', w, p: 4, id: poll.id, o: 0 })).body.error, 'closed');
  const time = Date.now() - 10;
  const retired = { t:time, p:2, kind:'gag', txt:'Une ancienne vanne enregistrée' };
  const badge = { t:time + 1, p:2, kind:'badge', txt:'A débloqué le badge Gardien du lore' };
  const archivedId = [retired.t, retired.p].join('-');
  const logKey = `colocops:w:${w}:log`;
  db.get(logKey).push(JSON.stringify(retired), JSON.stringify(badge));
  db.get(`colocops:w:${w}:react`).set(archivedId + '|0', 'bravo');
  db.get(`colocops:w:${w}:cmt`).set(archivedId + '|1|' + time, 'Un ancien commentaire');
  st = (await call(null, { w:String(w) })).body;
  assert.ok(st.log.some(entry => entry.txt.includes('Masterclass')));
  assert.ok(st.log.every(entry => entry.t !== retired.t && entry.t !== badge.t));
  assert.equal(st.react[archivedId + '|0'], undefined);
  assert.ok(st.cmt.every(comment => comment.eid !== archivedId));
  assert.equal(Object.hasOwn(st, 'gags'), false);

});
