// node --test dev/*.test.mjs — vraies notifs : chiffrement, VAPID, rappels, cron. Faux Redis, faux services push, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runExpiryScript } from './actis-redis.mjs';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
const W = await import('../lib/webpush.js');
const keys = W.generateVapid();
process.env.VAPID_PUBLIC_KEY = keys.pub; process.env.VAPID_PRIVATE_KEY = keys.priv; process.env.CRON_SECRET = 'secret-de-test-123456';
const { dailyReminder, dinnerReminder, missingSoirs, planningReminder } = await import('../lib/reminders.js');
const { default: pushApi } = await import('../api/push.js');
const { default: cronApi } = await import('../api/cron.js');
const { PUSH_SETTINGS, subField } = await import('../lib/push.js');

// Côté téléphone : abonnement + déchiffrement RFC 8291 (pour vérifier ce que produit le serveur)
function fakeDevice() {
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys(); const auth = crypto.randomBytes(16);
  const sub = { endpoint: 'https://web.push.apple.com/abc' + Math.random().toString(36).slice(2), keys: { p256dh: W.b64u(ecdh.getPublicKey()), auth: W.b64u(auth) } };
  const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest();
  sub.decrypt = buf => {
    const salt = buf.subarray(0, 16), idlen = buf[20], as = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
    const secret = ecdh.computeSecret(as), ua = ecdh.getPublicKey();
    const ikm = hmac(hmac(auth, secret), Buffer.concat([Buffer.from('WebPush: info\0'), ua, as, Buffer.from([1])]));
    const prk = hmac(salt, ikm);
    const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
    const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
    const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    assert.equal(plain[plain.length - 1], 2, 'délimiteur de dernier enregistrement');
    return plain.subarray(0, plain.length - 1).toString();
  };
  return sub;
}

test('chiffrement aes128gcm déchiffrable par le téléphone', () => {
  const dev = fakeDevice(), msg = JSON.stringify({ title: '🍽️ Ce soir', body: 'Tu dînes ?' });
  const enc = W.encrypt(msg, dev);
  assert.equal(enc.readUInt32BE(16), 4096); assert.equal(enc[20], 65);
  assert.equal(dev.decrypt(enc), msg);
});

test('signature VAPID ES256 vérifiable avec la clé publique', () => {
  const h = W.vapidHeader('https://web.push.apple.com/xyz', keys, 'https://vitrine.vercel.app', 1_800_000_000_000);
  const [, jwt, k] = h.match(/^vapid t=([^,]+), k=(.+)$/); assert.equal(k, keys.pub);
  const [a, b, sig] = jwt.split('.');
  assert.deepEqual(JSON.parse(W.unb64u(b)), { aud: 'https://web.push.apple.com', exp: 1_800_000_000 + 43200, sub: 'https://vitrine.vercel.app' });
  const P = W.unb64u(keys.pub);
  const pubKey = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: W.b64u(P.subarray(1, 33)), y: W.b64u(P.subarray(33)) }, format: 'jwk' });
  assert.ok(crypto.verify('sha256', Buffer.from(`${a}.${b}`), { key: pubKey, dsaEncoding: 'ieee-p1363' }, W.unb64u(sig)));
});

test('rappels : réglés par appareil et envoyés ensemble seulement si utiles', () => {
  const base = { day: 2, dinner: '', availability: '', task: 'Poubelles', missing: 2 };
  assert.ok(dinnerReminder(base));
  assert.equal(dinnerReminder({ ...base, dinner: 'oui' }), null);
  for (const availability of ['L', 'X', 'S', 'LSA']) assert.equal(dinnerReminder({ ...base, availability }), null);
  assert.ok(dinnerReminder({ ...base, availability: 'A' }), 'ancienne disponibilité acti seule ignorée');
  assert.equal(dailyReminder([], base), null);
  assert.equal(dailyReminder(['chores'], base), null);
  assert.equal(dailyReminder(['dinner'], { ...base, dinner: 'oui' }), null);
  assert.match(dailyReminder(['chores'], { ...base, day: 4 }).body, /Poubelles cette semaine/);
  assert.match(dailyReminder(['chores'], { ...base, day: 6, sdb: 'Salle de bain du bas' }).body, /Salle de bain du bas à faire/);
  assert.equal(dailyReminder(['chores'], { ...base, day: 6, sdb: 'Salle de bain du bas', sdbDone: true }), null);
  assert.match(dailyReminder(['dinner','planning'], base).body, /dispo.*2 soirs/);
  const settled = { '2|1': 'L', '2|3': 'LS', '2|4': 'A', '2|5': 'X', '2|6': 'S' };
  assert.equal(missingSoirs(settled, 2, 3), 1);
  assert.equal(missingSoirs(settled, 2, 4, 'oui'), 0, 'réponse dîner sans case, ancien client');
  assert.match(planningReminder({ missing: 1 }).body, /un soir/);
  assert.match(planningReminder({ missing: 2 }).body, /2 soirs/);
  assert.equal(planningReminder({ missing: 0 }), null);
});

test('le cron conserve le nettoyage même si aucun appareil n’a activé les rappels', async t => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.crons, [{ path: '/api/cron', schedule: '0 16 * * *' }]);
  const db = new Map([
    ['colocops:actis', new Map([
      ['over', JSON.stringify({ date: '2026-11-19' })],
      ['today', JSON.stringify({ date: '2026-11-20' })],
      ['open', JSON.stringify({ date: '' })]
    ])],
    ['colocops:votes', new Map([['over', '0'], ['open', '1']])],
    ['colocops:rsvps', new Map([['over|2', 'oui'], ['open|1', 'oui']])],
    ['colocops:push', new Map([['ancien', '{"subscription":"préservée"}']])]
  ]);
  const requests = [];
  function run([op, key, ...args]) {
    if (op === 'EVAL') return runExpiryScript([key, ...args], run);
    const values = db.get(key);
    if (op === 'HGETALL') return values ? [...values.entries()].flat() : [];
    if (op === 'HGET') return values?.get(args[0]) ?? null;
    if (op === 'HDEL') return args.reduce((count, field) => count + Number(values?.delete(field) || false), 0);
    throw new Error(op);
  }
  t.mock.method(Date, 'now', () => Date.parse('2026-11-20T16:10Z'));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, 'http://redis.test/pipeline');
    const commands = JSON.parse(options.body);
    requests.push(...commands);
    return Response.json(commands.map(command => ({ result: run(command) })));
  });
  const call = async (handler, req) => {
    const res = { code: 200, setHeader() {}, status(code) { this.code = code; return this; }, json(data) { return { code: this.code, data }; } };
    return handler(req, res);
  };
  const pushRequest = { method: 'GET', headers: { 'x-coloc-code': 'test-local' } };
  assert.deepEqual(await call(pushApi, pushRequest), { code: 200, data: { key: keys.pub } });
  assert.equal((await call(pushApi, { ...pushRequest, method: 'POST', body: { a: 'test', p: 2 } })).code, 410);
  assert.equal(requests.length, 0);

  const cleanup = { method: 'GET', headers: { authorization: 'Bearer secret-de-test-123456' } };
  assert.equal((await call(cronApi, { method: 'GET', headers: {} })).code, 401);
  assert.equal((await call(cronApi, { ...cleanup, query: { dry: '1' } })).data.expired, 1);
  assert.equal(db.get('colocops:actis').size, 3);
  assert.equal((await call(cronApi, cleanup)).data.expired, 1);
  assert.equal((await call(cronApi, cleanup)).data.expired, 0);
  assert.deepEqual([...db.get('colocops:actis').keys()], ['today', 'open']);
  assert.deepEqual([...db.get('colocops:votes').keys()], ['open']);
  assert.deepEqual([...db.get('colocops:rsvps').keys()], ['open|1']);
  assert.deepEqual([...db.get('colocops:push').keys()], ['ancien']);
  assert.ok(requests.every(command => ['HGETALL', 'EVAL'].includes(command[0])));
});

test('chaque téléphone reçoit ses rappels après son accord et une seule fois par jour', async t => {
  const devices = [fakeDevice(), fakeDevice(), fakeDevice()];
  const deliveries = [], locks = new Set();
  const db = new Map([
    ['colocops:push', new Map([['ancien', JSON.stringify({ ...devices[2], p: 2, types: ['dinner'] })]])],
    [PUSH_SETTINGS, new Map()]
  ]);
  const preferences = db.get(PUSH_SETTINGS);
  function command([op, key, field, value]) {
    if (op === 'HGETALL') return [...(db.get(key) || [])].flat();
    if (op === 'HGET') return db.get(key)?.get(field) ?? null;
    if (op === 'HSET') { db.get(key).set(field, value); return 1; }
    if (op === 'HDEL') return Number(db.get(key).delete(field));
    if (op === 'SET' && !locks.has(key)) { locks.add(key); return 'OK'; }
    if (op === 'SET') return null;
    throw new Error(op);
  }
  t.mock.method(Date, 'now', () => Date.parse('2026-11-26T16:10Z'));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === 'http://redis.test/pipeline') return Response.json(JSON.parse(options.body).map(args => ({ result: command(args) })));
    const device = devices.find(item => item.endpoint === url);
    assert.ok(device);
    assert.equal(options.redirect, 'error');
    deliveries.push({ endpoint: url, payload: JSON.parse(device.decrypt(options.body)) });
    return new Response(null, { status: 201 });
  });
  const call = (handler, req) => handler(req, {
    code: 200, setHeader() {}, status(code) { this.code = code; return this; },
    json(data) { return { code: this.code, data }; }
  });
  const post = body => call(pushApi, { method: 'POST', headers: { 'x-coloc-code': 'test-local' }, body: { p: 2, ...body } });
  const cron = query => call(cronApi, { method: 'GET', query, headers: { authorization: 'Bearer secret-de-test-123456' } });
  assert.equal((await post({ a: 'save', sub: { ...devices[0], endpoint: 'https://web.push.apple.com.example.com/send' }, types: ['planning'] })).code, 400);
  assert.equal((await post({ a: 'save', sub: devices[0], types: ['inconnu'] })).code, 400);
  assert.deepEqual((await post({ a: 'status', endpoint: devices[0].endpoint })).data.types, []);
  assert.deepEqual((await post({ a: 'save', sub: devices[0], types: ['planning', 'chores'] })).data.types, ['planning', 'chores']);
  assert.deepEqual((await post({ a: 'save', sub: devices[1], types: ['dinner'] })).data.types, ['dinner']);
  assert.deepEqual((await post({ a: 'status', endpoint: devices[0].endpoint })).data.types, ['planning', 'chores']);
  assert.deepEqual((await post({ a: 'status', endpoint: devices[0].endpoint, p: 1 })).data, { types: [], otherProfile: true });
  assert.equal((await cron({ dry: '1' })).data.planned, 2);
  assert.equal(deliveries.length, 0);
  assert.equal((await cron()).data.sent, 2);
  assert.equal(deliveries.length, 2);
  assert.match(deliveries[0].payload.body, /soirs.*cette semaine/);
  assert.doesNotMatch(deliveries[0].payload.body, /Ce soir au Bagne/);
  assert.match(deliveries[1].payload.title, /dînes/);
  assert.equal((await cron()).data.sent, 0);
  assert.deepEqual([...db.get('colocops:push').keys()], ['ancien']);
  assert.deepEqual((await post({ a: 'disable', endpoint: devices[0].endpoint })).data.types, []);
  assert.equal(preferences.has(subField(devices[0].endpoint)), false);
  assert.equal(preferences.has(subField(devices[1].endpoint)), true);
  assert.deepEqual((await post({ a: 'enable', sub: devices[0] })).data.types, ['dinner', 'chores']);
  assert.deepEqual((await post({ a: 'status', endpoint: devices[0].endpoint })).data.types, ['dinner', 'chores']);
  assert.deepEqual((await post({ a: 'status', endpoint: devices[1].endpoint })).data.types, ['dinner']);
});
