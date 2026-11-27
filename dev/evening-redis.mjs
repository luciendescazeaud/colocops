import { eveningChange } from '../lib/evening.js';
import { EVENING_SCRIPT } from '../lib/evening-redis.js';

export function runEveningScript([script, numKeys, dinner, cal, p, cell, mode, value], run) {
  if (script !== EVENING_SCRIPT || numKeys !== '2') throw new Error('script Redis non simulé');
  const origin = `before:${p}`;
  const prev = run(['HGET', dinner, p]) ?? '';
  const oldF = run(['HGET', cal, cell]) ?? '';
  const before = run(['HGET', dinner, origin]);
  const next = eveningChange(mode, value, prev, oldF, before);
  const set = (key, field, value) => run(value === null ? ['HDEL', key, field] : ['HSET', key, field, value]);
  if (next.f !== oldF) set(cal, cell, next.f || null);
  set(dinner, p, next.s || null);
  set(dinner, origin, next.before);
  return [prev, next.s, next.f];
}
