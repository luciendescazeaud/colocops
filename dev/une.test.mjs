// Tests sans réseau : node --test dev/une.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
const { default: handler, lastSlot } = await import('../api/une.js');

test('créneaux de Paris et changements d’heure', () => {
  for (const [date, expected] of [
    ['2026-11-18T06:59:59Z', '2026-11-15-20h'], ['2026-11-18T07:00:00Z', '2026-11-18-8h'],
    ['2026-11-21T07:00:00Z', '2026-11-21-8h'], ['2026-11-22T18:59:59Z', '2026-11-21-8h'],
    ['2026-11-22T19:00:00Z', '2026-11-22-20h'], ['2026-11-23T06:00:00Z', '2026-11-22-20h'],
    ['2027-03-28T17:59:59Z', '2027-03-27-8h'], ['2027-03-28T18:00:00Z', '2027-03-28-20h'],
    ['2027-10-31T18:59:59Z', '2027-10-30-8h'], ['2027-10-31T19:00:00Z', '2027-10-31-20h']
  ]) assert.equal(lastSlot(Date.parse(date)).id, expected, date);
});

test('génération et protections sans réseau', async t => {
  const realFetch = globalThis.fetch, realNow = Date.now, env = { ...process.env };
  let now, store, expires, calls, commands, payload, answer, hold;
  const valid = () => ({ titre: 'La coloc avance', chapo: 'La cuisine aussi, en théorie.',
    articles: [1, 2, 3].map(n => ({ titre: `Brève ${n}`, texte: `Actu ${n}` })),
    statuts: { m0: 'Alex : En transit.', m1: 'Camille, Disponible.', m2: 'Présent.', m3: 'En cuisine.', m4: 'Thé prêt.' },
    suggestions: ['Le canapé va bien ?', "C'est qui cette semaine ?", 'Le canapé va bien ?', 'Une idée d’acti ?'],
    pubs: [{ emoji: '🧊', titre: 'FrigoGuard™', texte: 'Surveille les bocaux.', bouton: 'Protéger' }],
    emojis: [{ id: 'e9', emoji: '☕' }, { id: 'inconnu', emoji: '🍕' }],
    recap: { awards: [{ titre: 'Prix imaginaire', qui: 'Charlie', pourquoi: 'Une tâche faite.' }] }
  });
  function reset(date = '2026-11-18T07:00:00Z') {
    now = Date.parse(date); store = new Map([['colocops:ess', { e9: JSON.stringify({ id: 'e9', n: 'Café', e: '📦', s: 'ok' }) }]]); expires = new Map(); calls = 0; commands = []; answer = valid(); hold = null;
    process.env.LLM_API_URL = 'https://llm.invalid/v1'; process.env.LLM_MODEL = 'test'; process.env.LLM_API_KEY = 'test'; process.env.COLOC_CODE = 'test-local'; process.env.CHAT_DAILY_LIMIT = '60';
  }
  function redis([op, k, ...args]) {
    commands.push([op, k, ...args]);
    if (expires.has(k) && expires.get(k) <= now) { store.delete(k); expires.delete(k); }
    switch (op) {
      case 'GET': return store.get(k) ?? null;
      case 'SET': {
        if (args.includes('NX') && store.has(k)) return null;
        store.set(k, args[0]); const i = args.indexOf('EX');
        if (i >= 0) expires.set(k, now + Number(args[i + 1]) * 1000); return 'OK';
      }
      case 'DEL': return +store.delete(k);
      case 'INCR': { const v = Number(store.get(k) || 0) + 1; store.set(k, String(v)); return v; }
      case 'EXPIRE': expires.set(k, now + Number(args[0]) * 1000); return 1;
      case 'HGETALL': return Object.entries(store.get(k) || {}).flat();
      case 'LRANGE': return (store.get(k) || []).slice(Number(args[0]), Number(args[1]) + 1);
      case 'LPUSH': { const l = store.get(k) || []; l.unshift(args[0]); store.set(k, l); return l.length; }
      case 'LTRIM': { store.set(k, (store.get(k) || []).slice(Number(args[0]), Number(args[1]) + 1)); return 'OK'; }
      case 'HSET': { const o = store.get(k) || {}; o[args[0]] = args[1]; store.set(k, o); return 1; }
      default: throw Error(op);
    }
  }
  Date.now = () => now;
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith('http://redis.test')) return new Response(JSON.stringify(JSON.parse(options.body).map(c => ({ result: redis(c) }))));
    assert.match(String(url), /^https:\/\/llm.invalid/); calls++; payload = JSON.parse(options.body);
    if (hold) await hold;
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
  };
  t.after(() => { globalThis.fetch = realFetch; Date.now = realNow;
    for (const k of ['LLM_API_KEY', 'LLM_API_URL', 'LLM_MODEL', 'COLOC_CODE', 'CHAT_DAILY_LIMIT']) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  });
  const request = async (extra = {}) => {
    const res = { statusCode: 200, setHeader() {}, status(n) { this.statusCode = n; return this; }, json(j) { this.body = j; return this; } };
    await handler({ method: 'GET', headers: { 'x-coloc-code': 'test-local' }, query: {}, ...extra }, res); return res;
  };
  await t.test('code et méthode vérifiés avant tout appel', async () => {
    reset(); assert.equal((await request({ headers: {} })).statusCode, 401); assert.equal((await request({ method: 'POST' })).statusCode, 405);
    assert.equal(commands.length, 0); assert.equal(calls, 0);
  });
  await t.test('trois brèves, cinq statuts, cache non forçable, pas de prénom répété', async () => {
    reset(); const first = (await request()).body.une;
    assert.equal(first.src, 'ai'); assert.equal(first.data.articles.length, 3); assert.equal(Object.keys(first.data.statuts).length, 5);
    assert.equal(first.data.statuts.m0, 'En transit.'); assert.equal(first.data.statuts.m1, 'Disponible.');
    assert.deepEqual(first.data.suggestions, ['Le canapé va bien ?', 'Une idée d’acti ?']);
    const ads = store.get('colocops:ads').map(x => JSON.parse(x));
    assert.equal(ads.length, 1); assert.equal(ads[0].at > 0, true); assert.equal(ads[0].t, "FrigoGuard™"); assert.equal(ads[0].big, '🧊'); assert.equal(ads[0].c, 'Protéger');
    assert.equal(JSON.parse(store.get('colocops:ess').e9).e, '☕', 'emoji appliqué à l’essentiel resté en 📦');
    assert.equal(store.get('colocops:ess').inconnu, undefined);
    const polls = Object.values(store.get('colocops:polls') || {}).map(x => JSON.parse(x));
    assert.equal(polls.length, 1, 'un sondage par édition'); assert.equal(polls[0].src, 'auto', 'sans sondage de l’IA : sondage local'); assert.ok(polls[0].o.length >= 2);
    assert.equal('chiffre' in first.data, false); assert.equal('employe' in first.data, false);
    assert.deepEqual((await request({ query: { force: '1' } })).body.une, first); assert.equal(calls, 1); assert.equal(store.has('colocops:une:lock'), false);
  });
  await t.test('le sondage généré paraît une fois avec l’édition', async () => {
    reset();
    answer.sondage = { question: 'Quel soir pour le bowling ?', options: ['Jeudi', 'Samedi'] };
    await request();
    await request();
    assert.ok(payload.response_format.json_schema.schema.required.includes('sondage'));
    const polls = Object.values(store.get('colocops:polls') || {}).map(x => JSON.parse(x));
    assert.equal(polls.length, 1);
    assert.equal(polls[0].src, 'ai');
    assert.equal(polls[0].q, answer.sondage.question);
    assert.deepEqual(polls[0].o, answer.sondage.options);
    assert.equal(calls, 1);
  });
  await t.test('emojis des brèves dans la même génération et compatibilité du cache', async () => {
    reset();
    answer.articles[0].emoji = ' ⛷️ '; answer.articles[1].emoji = '🚆🏠';
    const une = (await request()).body.une;
    assert.equal(une.src, 'ai');
    assert.deepEqual(une.data.articles.map(a => a.emoji), ['⛷️', '', '']);
    assert.ok(payload.response_format.json_schema.schema.properties.articles.items.required.includes('emoji'));
    assert.equal(calls, 1);
    une.data.articles.forEach(a => delete a.emoji);
    store.set('colocops:une', JSON.stringify(une));
    assert.deepEqual((await request()).body.une, une);
    assert.equal(calls, 1, 'un cache sans emoji reste valide');
  });
  await t.test('dimanche ouvert lundi : bonne semaine et prochain planning', async () => {
    reset('2026-11-23T06:00:00Z');
    store.set('colocops:w:0:log', [JSON.stringify({ p: 2, kind: 'task', txt: 'Vaisselle du dimanche' })]);
    store.set('colocops:w:0:done', { 2: JSON.stringify({ t: now - 864e5, acks: [0, 1] }) });
    assert.equal((await request()).body.une.slot, '2026-11-22-20h');
    const text = payload.messages[0].content;
    assert.match(text, /Charlie 1 \(Vaisselle du dimanche\)/); assert.match(text, /Charlie \(2 👍\)/); assert.match(text, /planning commencé ce dimanche : Alex = Poubelles/);
    assert.ok(commands.some(c => c[1] === 'colocops:w:0:log' && c[0] === 'LRANGE')); assert.ok(!commands.some(c => c[1] === 'colocops:w:1:log' && c[0] === 'LRANGE'), 'bilan lu sur la semaine terminée');
    // Récap du dimanche : faits exacts, publié une seule fois dans le fil de la semaine qui commence
    const une = JSON.parse(store.get('colocops:une')), r = une.data.recap;
    assert.deepEqual(r.faits.taches, ['Charlie']); assert.deepEqual(r.faits.badges, [{ n: 'Charlie', b: ['🚀 Livré en production'] }], 'badges de la semaine terminée dans le récap'); assert.equal(r.faits.employe.n, 'Charlie'); assert.ok(r.okr && r.citation && r.awards.length);
    const posted = (store.get('colocops:w:1:log') || []).map(x => JSON.parse(x)).filter(e => e.kind === 'recap');
    assert.equal(posted.length, 1); assert.equal(posted[0].p, 5); assert.match(posted[0].txt, /1\/5 tâches validées, employé de la semaine Charlie/);
  });
  await t.test('nouveau créneau, nouvelle génération', async () => {
    reset(); const first = (await request()).body.une;
    now = Date.parse('2026-11-21T07:00:00Z'); assert.notEqual((await request()).body.une.slot, first.slot); assert.equal(calls, 2);
  });
  await t.test('deux ouvertures simultanées, un seul appel LLM', async () => {
    reset(); let release, started; hold = new Promise(r => release = r); const entered = new Promise(r => started = r);
    const base = globalThis.fetch; globalThis.fetch = async (...args) => { if (String(args[0]).includes('llm.invalid')) started(); return base(...args); };
    const first = request(); await entered; assert.equal((await request()).body.une.src, 'auto'); assert.equal(calls, 1);
    release(); assert.equal((await first).body.une.src, 'ai'); globalThis.fetch = base;
    assert.equal((await request()).body.une.src, 'ai'); assert.equal(calls, 1);
  });
  await t.test('sortie incomplète, repli non caché et nouvel essai après dix minutes', async () => {
    reset(); answer.articles.pop(); assert.equal((await request()).body.une.src, 'auto'); assert.equal(store.has('colocops:une'), false);
    assert.equal((await request()).body.une.data.articles.length, 3); assert.equal(calls, 1);
    now += 601000; answer = valid(); assert.equal((await request()).body.une.src, 'ai'); assert.equal(calls, 2);
  });
  await t.test('quota épuisé et clé absente, aucun appel LLM', async () => {
    reset(); process.env.CHAT_DAILY_LIMIT = '0'; assert.equal((await request()).body.une.src, 'auto'); assert.equal(calls, 0);
    reset(); delete process.env.LLM_API_KEY; assert.equal((await request()).body.une.src, 'auto'); assert.equal(calls, 0); assert.equal(store.has('colocops:une'), false);
  });
  await t.test('cache de la version précédente ignoré', async () => {
    reset(); store.set('colocops:une', JSON.stringify({ version: 5, slot: lastSlot(now).id, data: { employe: {} } }));
    assert.equal((await request()).body.une.version, 6); assert.equal(calls, 1);
  });
});
