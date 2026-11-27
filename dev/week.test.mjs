import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { weekAt, planningWeekAt, dayAt, weekDay, weekForDate, weekStartMs, legacyCell, sundayCal, migrateDemoCal } from '../lib/week.js';

test('planning dès samedi et rotation dimanche à minuit Paris', () => {
  for (const [iso,w,plan,d] of [
    ['2026-11-20T22:59:59Z',0,0,5], ['2026-11-20T23:00:00Z',0,1,6],
    ['2026-11-21T22:59:59Z',0,1,6], ['2026-11-21T23:00:00Z',1,1,0],
    ['2026-11-22T23:00:00Z',1,1,1]
  ]) { const now=Date.parse(iso);assert.equal(weekAt(now),w,iso);assert.equal(planningWeekAt(now),plan,iso);assert.equal(dayAt(now),d,iso); }
  assert.equal(weekDay(0,0).toISOString().slice(0,10),'2026-11-15');
  assert.equal(weekDay(0,6).toISOString().slice(0,10),'2026-11-21');
});

test('semaines et échéances exactes aux changements d’heure', () => {
  for(const [date,midnight] of [
    ['2027-03-28','2027-03-27T23:00:00Z'],['2027-04-04','2027-04-03T22:00:00Z'],
    ['2027-10-31','2027-10-30T22:00:00Z'],['2027-11-07','2027-11-06T23:00:00Z']
  ]) { const w=weekForDate(date);assert.equal(weekStartMs(w),Date.parse(midnight));assert.equal(weekAt(Date.parse(midnight)),w);assert.equal(weekAt(Date.parse(midnight)-1),w-1); }
});

test('les anciens calendriers restent attachés à leurs vraies dates', () => {
  assert.deepEqual(legacyCell(0,0),{w:-1,d:6});assert.deepEqual(legacyCell(0,1),{w:0,d:0});assert.deepEqual(legacyCell(0,6),{w:0,d:5});
  const previous={'2|6':'X','1|0':'S'},current={'2|0':'L','2|5':'LA','2|6':'LS'};
  assert.deepEqual(sundayCal(previous,current),{'2|0':'X','2|1':'L','2|6':'LA'});
  const migrated=migrateDemoCal({'-1':previous,0:current});
  assert.equal(migrated[0]['2|0'],'X');assert.equal(migrated[0]['2|1'],'L');assert.equal(migrated[1]['2|0'],'LS');
});

test('le navigateur et le serveur utilisent les mêmes règles temporelles', () => {
  const front=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  const helpers=front.split('// BEGIN WEEK HELPERS\n')[1].split('// END WEEK HELPERS')[0];
  const server=fs.readFileSync(new URL('../lib/week.js',import.meta.url),'utf8').replaceAll('export ','');
  assert.equal(helpers,server);
});
