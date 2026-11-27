// node --test dev/*.test.mjs — faux Redis, aucun réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runEveningScript } from './evening-redis.mjs';
process.env.KV_REST_API_URL = 'http://redis.test';
process.env.KV_REST_API_TOKEN = 'test';
process.env.COLOC_CODE = 'test-local';
const { default: handler } = await import('../api/state.js');
const { currentWeek } = await import('../lib/db.js');
const { dayAt, parisDate } = await import('../lib/week.js');

test('la démo utilise la même logique du dîner que lib/evening.js', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../lib/evening.js', import.meta.url), 'utf8');
  const logic = html.split('// <evening-logic>')[1].split('// </evening-logic>')[0].trim();
  assert.equal(logic, source.split('export { eveningChange };')[0].trim());
});

test('Actis : dates, réponses, épingle, notifications et compatibilité', async t => {
  const realNow = Date.now;
  let clock = Date.parse('2026-11-20T18:00Z');
  Date.now = () => clock;
  t.after(() => { Date.now = realNow; });
  const original = globalThis.fetch, db = new Map(), w = currentWeek(), org = ((4-w)%5+5)%5;
  function run([op,k,...a]) {
    const hash=()=>{if(!db.has(k))db.set(k,new Map());return db.get(k)};
    switch(op){
      case 'EVAL': return runEveningScript([k,...a], run);
      case 'HGETALL': return db.has(k)?[...db.get(k).entries()].flat():[];
      case 'HGET': return db.get(k)?.get(a[0])??null;
      case 'HSET': hash().set(a[0],a[1]);return 1;
      case 'HDEL': return a.reduce((n,f)=>n+(db.get(k)?.delete(f)?1:0),0);
      case 'HLEN': return db.get(k)?.size||0;
      case 'GET': return db.get(k)??null;
      case 'SET': if(a.includes('NX')&&db.has(k))return null;db.set(k,a[0]);return 'OK';
      case 'DEL': return +db.delete(k);
      case 'LPUSH': {const l=db.get(k)||[];l.unshift(a[0]);db.set(k,l);return l.length}
      case 'LRANGE': return (db.get(k)||[]).slice(+a[0],+a[1]+1);
      case 'LTRIM': db.set(k,(db.get(k)||[]).slice(+a[0],+a[1]+1));return 'OK';
      case 'EXPIRE': return 1;
      default: throw Error(op);
    }
  }
  globalThis.fetch=async(url,o)=>{assert.match(String(url),/^http:\/\/redis.test/);return new Response(JSON.stringify(JSON.parse(o.body).map(c=>({result:run(c)}))))};
  t.after(()=>globalThis.fetch=original);
  const call=async(body,extra={})=>{
    const res={statusCode:200,setHeader(){},status(c){this.statusCode=c;return this},json(b){this.body=b;return this}};
    await handler({method:body?'POST':'GET',headers:{'x-coloc-code':'test-local'},query:{w:String(w)},body,...extra},res);return res;
  };
  await t.test('lecture et écriture dimanche : compatibilité des dates déjà enregistrées',async()=>{
    db.set(`colocops:w:${w-1}:cal`,new Map([['2|6','X']]));
    db.set(`colocops:w:${w}:cal`,new Map([['2|0','L'],['2|5','LA'],['2|6','LS']]));
    const current=(await call(null,{query:{w:String(w),basis:'sun'}})).body;
    assert.deepEqual(current.cal[w],{'2|0':'X','2|1':'L','2|6':'LA'});assert.equal(current.cal[w+1],undefined);
    const plan=(await call(null,{query:{w:String(w),basis:'sun',plan:'1'}})).body;
    assert.equal(plan.cal[w+1]['2|0'],'LS');
    await call({a:'cal',w:w+1,p:2,d:0,f:'X',basis:'sun'});
    const legacy=(await call()).body;assert.equal(legacy.cal[w]['2|6'],'X');assert.equal(legacy.cal[w]['2|0'],'L');
    await call({a:'cal',w,p:2,d:2,f:'LSA',basis:'sun'});
    assert.equal((await call()).body.cal[w]['2|1'],'LSA');
    await call({a:'cal',w,p:2,d:2,f:'',basis:'sun'});
    assert.equal((await call()).body.cal[w]['2|1'],undefined);
  });
  await t.test('le dîner reste indépendant du découpage du calendrier',async()=>{
    const d=parisDate();
    await call({a:'dinner',d,p:2,s:'cuisine+1'});
    const state=(await call(null,{query:{w:String(w),basis:'sun',plan:'1',d}})).body;
    assert.deepEqual(state.dinner,{d,s:{'2':'cuisine+1'}});assert.equal(state.cal[w]['2|1'],'L');
  });
  await t.test('annuler le dîner restaure la case de ce soir et protège le choix fait dans Mes soirs',async()=>{
    const d=parisDate(), day=dayAt();
    const meal=(p,s)=>call({a:'dinner',d,p,s,sync:true});
    const calendar=(p,f)=>call({a:'cal',w,p,d:day,f,basis:'sun',sync:true});
    const state=async()=> (await call(null,{query:{w:String(w),basis:'sun',d}})).body;

    await calendar(0,'');
    assert.deepEqual((await meal(0,'oui')).body.evening,{s:'oui',f:'L'});
    assert.equal((await state()).cal[w][`0|${day}`],'L');
    assert.deepEqual((await meal(0,'')).body.evening,{s:'',f:''});
    assert.equal((await state()).cal[w][`0|${day}`],undefined);

    await calendar(0,'LSA');
    assert.deepEqual((await meal(0,'non')).body.evening,{s:'non',f:'X'});
    assert.deepEqual((await state()).dinner.s,{'0':'non','2':'cuisine+1'});
    assert.deepEqual((await meal(0,'cuisine+1')).body.evening,{s:'cuisine+1',f:'LSA'});
    assert.deepEqual((await meal(0,'')).body.evening,{s:'',f:'LSA'});

    await meal(0,'oui+1');
    assert.deepEqual((await calendar(0,'LS')).body.evening,{s:'oui+1',f:'LS'});
    assert.deepEqual((await meal(0,'')).body.evening,{s:'',f:'LS'});
    await meal(0,'oui');
    assert.deepEqual((await calendar(0,'X')).body.evening,{s:'',f:'X'});
    assert.deepEqual((await meal(0,'')).body.evening,{s:'',f:'X'});

    await meal(0,'oui');
    await call({a:'cal',w,p:0,d:day,f:'LSA',basis:'sun'});
    assert.deepEqual((await meal(0,'')).body.evening,{s:'',f:'LSA'});
  });
  let id;
  await t.test('date optionnelle, date impossible refusée et proposition publiée dans le fil',async()=>{
    const bad=await call({a:'acti',p:0,txt:'Dany',date:'2026-02-31'});assert.equal(bad.statusCode,400);
    const r=await call({a:'acti',p:0,txt:'Soirée Dany',date:'2026-11-20'});assert.equal(r.statusCode,200);id=r.body.id;
    const state=(await call()).body;assert.equal(state.actis[id].date,'2026-11-20');assert.equal(state.votes[id],'0');
    assert.equal(state.log.filter(e=>e.kind==='acti').length,1);assert.match(state.log[0].txt,/Soirée Dany/);
    assert.equal((await call()).body.log.length,state.log.length);
    assert.equal((await call({a:'acti',p:1,txt:'Apéro sans date'})).statusCode,200);
  });
  await t.test('réponses simultanées indépendantes, bascule et annulation explicites',async()=>{
    await Promise.all([call({a:'rsvp',id,p:1,s:'oui'}),call({a:'rsvp',id,p:2,s:'non'})]);
    let r=(await call()).body.rsvps;assert.equal(r[id+'|1'],'oui');assert.equal(r[id+'|2'],'non');
    await call({a:'rsvp',id,p:1,s:'non'});await call({a:'rsvp',id,p:0,s:''});await call({a:'rsvp',id,p:0,s:''});
    r=(await call()).body.rsvps;assert.equal(r[id+'|1'],'non');assert.equal(r[id+'|0'],'');
    assert.equal((await call({a:'rsvp',id,p:6,s:'oui'})).statusCode,400);
    assert.equal((await call({a:'rsvp',id,p:1,s:'peut-être'})).statusCode,400);
    assert.equal((await call({a:'rsvp',id:'absente',p:1,s:'oui'})).statusCode,404);
  });
  await t.test('seul l’organisateur actuel épingle, et seulement pour cette semaine',async()=>{
    assert.equal((await call({a:'pinacti',w,id,p:(org+1)%5,on:true})).statusCode,403);
    assert.equal((await call({a:'pinacti',w:w+1,id,p:org,on:true})).statusCode,400);
    assert.equal((await call({a:'pinacti',w,id,p:org,on:true})).statusCode,200);
    assert.equal((await call()).body.pinned,id);
    assert.equal((await call(null,{query:{w:String(w+1)}})).body.pinned,null);
    await call({a:'pinacti',w,id,p:org,on:false});assert.equal((await call()).body.pinned,null);
    await call({a:'pinacti',w,id,p:org,on:true});
  });
  await t.test('suppression réservée à l’auteur, réponses nettoyées et épingle masquée',async()=>{
    assert.equal((await call({a:'delacti',id,p:1})).statusCode,403);
    assert.equal((await call({a:'delacti',id,p:0})).statusCode,200);
    const state=(await call()).body;assert.equal(state.actis[id],undefined);assert.equal(state.votes[id],undefined);
    assert.equal(state.pinned,null);assert.ok(!Object.keys(state.rsvps).some(k=>k.startsWith(id+'|')));
  });
  await t.test('une acti datée disparaît à minuit Paris, même épinglée',async()=>{
    clock=Date.parse('2026-11-20T22:59Z');
    const proposal=await call({a:'acti',p:0,txt:'Soirée du jour',date:'2026-11-20'});
    assert.equal(proposal.statusCode,200);
    const todayId=proposal.body.id;
    await call({a:'rsvp',id:todayId,p:1,s:'oui'});
    await call({a:'pinacti',w,id:todayId,p:org,on:true});
    assert.equal((await call()).body.pinned,todayId);

    clock=Date.parse('2026-11-20T23:00Z');
    const state=(await call()).body;
    assert.equal(state.actis[todayId],undefined);
    assert.equal(state.votes[todayId],undefined);
    assert.equal(state.rsvps[todayId+'|1'],undefined);
    assert.equal(state.pinned,null);
    assert.ok(Object.values(state.actis).some(a=>a.txt==='Apéro sans date'));
    assert.ok(state.log.some(e=>e.txt.includes('Soirée du jour')));
    assert.equal((await call({a:'rsvp',id:todayId,p:1,s:'oui'})).statusCode,404);
    assert.equal((await call({a:'actidate',id:todayId,p:0,date:'2026-11-23'})).statusCode,404);
    assert.equal((await call({a:'acti',p:0,txt:'Hier',date:'2026-11-20'})).statusCode,400);
  });
  await t.test('le code coloc protège aussi les nouvelles actions',async()=>{
    assert.equal((await call({a:'rsvp',id,p:1,s:'oui'},{headers:{}})).statusCode,401);
  });
});
