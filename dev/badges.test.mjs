// node --test dev/*.test.mjs — badges : logique partagée front / serveur.
import test from 'node:test';
import assert from 'node:assert/strict';
const { badgesFor, BADGE_DEFS } = await import('../lib/badges.js');

const base = { tasks: [], log: [], done: {}, sdbOf: () => null, present: () => 0, filledAll: () => false, fix: [], shop: [], react: {}, cmt: [], gags: [], rentTs: () => 0, dom: () => 31, swaps: [], w: 3, inW: () => true };
test('badges : conditions principales', () => {
  const ids = (p, c) => badgesFor(p, { ...base, ...c }).map(b => b[0]);
  assert.deepEqual(ids(0, {}), []);
  assert.ok(ids(1, { tasks: Array.from({ length: 5 }, () => ({ p: 1, txt: '🧹 Coup de balai' })) }).includes('masterclass'));
  assert.ok(ids(4, { tasks: [1, 2, 3].map(() => ({ p: 4, txt: '🪣 Serpillière passée' })) }).includes('serpilleur'));
  assert.ok(ids(3, { done: { 3: { acks: [0, 1] } } }).includes('prod'));
  assert.ok(ids(2, { sdbOf: () => 'bas', done: { 'sdb:bas': { acks: [] } } }).includes('cbo'));
  assert.ok(ids(0, { rentTs: () => 1, dom: () => 26 }).includes('armistice'));
  assert.ok(ids(1, { react: Object.fromEntries([0, 2, 3, 4, 0].map((q, i) => [`${100 + i}-1|${q}`, 'bravo'])) }).includes('influenceur'));
  assert.equal(BADGE_DEFS.length, 12);
});
