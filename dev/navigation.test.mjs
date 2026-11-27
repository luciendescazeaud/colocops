// Le parseur du front reste privé ; on vérifie ses liens publics sans dépendance DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const parser=html.slice(html.indexOf('const TABS='),html.indexOf('const curTab='));
function route(hash,me=2){return JSON.parse(JSON.stringify(vm.runInNewContext(parser+';route()',{location:{hash},me})))}
test('raccourcis vers la bonne section et anciens liens',()=>{
  for(const [hash,tab,target,part] of [
    ['#semaine/actis','ops',null,'actis'],['#actis','ops',null,'actis'],['#coloc/actis','ops',null,'actis'],
    ['#reparer','ops',null,'reparer'],['#facility/reparer','ops',null,'reparer'],['#ops/reparer','ops',null,'reparer'],
    ['#courses','facility',null,null],['#facility/tickets','facility',null,'tickets'],['#facility/frigo','facility',null,'frigo'],
    ['#semaine/soirs','semaine','soirsSec','soirs'],['#semaine/journal','semaine','journalSec','journal'],
    ['#vitrine/fil','vitrine','colocFeed','fil'],['#calendrier','coloc',null,null]
  ])assert.deepEqual(route(hash),{tab,target,part},hash);
});
test('navigation par défaut et ancres inconnues',()=>{
  assert.equal(route('').tab,'coloc');assert.equal(route('',null).tab,'semaine');
  assert.equal(route('#assistant/actis').target,null);assert.equal(route('#semaine/inconnue').target,null);
});
