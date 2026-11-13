import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createNamedNPCs,advanceNamedNPCs,interactNamedNPC,publicNamedNPCs,getNamedNPCDefinitions} from '../src/world-v1/named-npcs.js';
import {createWorldPlayer,worldDistance} from '../src/world-v1/game-rules.js';
import {createHostParade} from '../src/world-v1/parade-rules.js';

const definitions=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/named-npc-placements.json',import.meta.url))).characters;
const epoch=1000;
const environment={dayMode:'night',colliders:[],walkSurfaces:definitions.map(d=>({id:d.id+'-test-floor',gameVertices:[[d.home.x-45,d.home.y,d.home.z-45],[d.home.x+45,d.home.y,d.home.z-45],[d.home.x+45,d.home.y,d.home.z+45],[d.home.x-45,d.home.y,d.home.z+45]]}))};
function fixture(){
  const states=createNamedNPCs(definitions,epoch),players=new Map();let time=epoch;
  const at=(t,parade=null,env=environment)=>{advanceNamedNPCs(states,{time:t,players,parade,environment:env,definitions});time=t;return states;};
  const add=(id,npc)=>{const p=createWorldPlayer(id,id,time,{...states[npc].position,x:states[npc].position.x+1});players.set(id,p);return p;};
  const press=(id,p,t=time)=>interactNamedNPC(states,id,p,{time:t,environment,definitions});
  return{states,players,at,add,press,get time(){return time;}};
}
function nofaceOffer(f,p){f.press('noface',p);f.at(epoch+1.4);assert.equal(f.states.noface.phase,'offer');f.at(epoch+2.61);}
function catGuide(f,p){f.press('nyanko',p);f.at(epoch+1.25);assert.equal(p.action.kind,'npc-offer');f.at(epoch+3.31);assert.equal(f.states.nyanko.phase,'guide');}
function hagridFeed(f,p){f.press('hagrid',p);f.at(epoch+1.25);assert.equal(p.action.kind,'npc-receive');f.at(epoch+2.5);assert.equal(f.states.hagrid.phase,'await-feed');}
function finite(value){if(typeof value==='number')assert.ok(Number.isFinite(value));else if(value&&typeof value==='object')for(const v of Object.values(value))finite(v);}

test('definitions and snapshots contain four real actors with no private qualification data',()=>{
  assert.equal(getNamedNPCDefinitions({namedNPCs:{characters:definitions}}),definitions);assert.deepEqual(getNamedNPCDefinitions({}),[]);
  const f=fixture(),snapshot=publicNamedNPCs(f.states);assert.equal(snapshot.length,4);assert.equal(snapshot.find(n=>n.id==='hagrid-creature').characterId,'hagrid');
  assert.ok(snapshot.every(s=>!Object.hasOwn(s,'_private')));finite(snapshot);snapshot[0].position.x=900;assert.notEqual(f.states.noface.position.x,900);
  assert.deepEqual(f.press('unknown',f.add('p','noface')),{handled:false});
});
test('No-Face performs greeting and palm hold, then awards only on actual receive contact and recovers',()=>{
  const f=fixture(),p=f.add('a','noface'),originalQuest=structuredClone(p.quest);nofaceOffer(f,p);
  assert.equal(f.states.noface.holdAt,1.2);assert.equal(p.souvenirs,undefined);assert.equal(f.press('noface',p).event.action.kind,'npc-receive');
  assert.ok(p.action.effectAt>f.time+.3);f.at(f.time+.34);assert.equal(p.souvenirs,undefined);f.at(f.time+.02);assert.deepEqual(p.souvenirs,['noface-ticket']);assert.equal(f.states.noface.holdAt,undefined);
  p.action=null;f.at(epoch+4.3);assert.equal(f.states.noface.phase,'celebrate');f.at(epoch+6);assert.equal(f.states.noface.phase,'idle');assert.deepEqual(p.quest,originalQuest);
  f.press('noface',p);f.at(epoch+7.4);f.at(epoch+8.61);f.press('noface',p);f.at(epoch+9);assert.deepEqual(p.souvenirs,['noface-ticket']);
});
test('No-Face has a polite queue, rejects air/giant/ride, times out and cannot award after a teleport or disconnect',()=>{
  const f=fixture(),p=f.add('a','noface'),other=f.add('b','noface');nofaceOffer(f,p);assert.match(f.press('noface',other).notice,/同学/);
  f.press('noface',p);p.travelEpoch=1;f.at(f.time+.5);assert.equal(p.souvenirs,undefined);assert.equal(p.action.cancelled,true);
  const cases=[{mode:'fly'},{grounded:false},{giantUntil:epoch+200},{ride:{id:'coaster'}}];
  for(const patch of cases){const one=fixture(),q=one.add('q','noface');Object.assign(q,patch);assert.ok(one.press('noface',q).error);assert.equal(one.states.noface.ownerId,null);}
  const timeout=fixture(),q=timeout.add('q','noface');nofaceOffer(timeout,q);timeout.at(epoch+10.8);assert.equal(q.souvenirs,undefined);assert.notEqual(timeout.states.noface.phase,'offer');
  const gone=fixture(),r=gone.add('r','noface');nofaceOffer(gone,r);gone.press('noface',r);gone.players.delete(r.id);gone.at(epoch+3);assert.equal(r.souvenirs,undefined);assert.equal(gone.states.noface.ownerId,null);
});
test('No-Face contact range is rechecked rather than trusting the original E press',()=>{
  const f=fixture(),p=f.add('p','noface');nofaceOffer(f,p);f.press('noface',p);p.position.x+=12;f.at(f.time+.1);assert.equal(p.souvenirs,undefined);assert.equal(f.states.noface.phase,'recover');f.at(f.time+.4);assert.equal(f.states.noface.ownerId,null);
});
test('cat takes a snack, guides by real walking, waits for a lagging visitor, and completes single-player only at the end',()=>{
  const f=fixture(),p=f.add('p','nyanko'),quest=structuredClone(p.quest);catGuide(f,p);assert.equal(f.states.nyanko.interaction.step,'guide');
  p.position.x-=10;const stopped={...f.states.nyanko.position};f.at(epoch+4);assert.equal(f.states.nyanko.phase,'wait');f.at(epoch+15);assert.deepEqual(f.states.nyanko.position,stopped);assert.equal(p.souvenirs,undefined);
  p.position={...f.states.nyanko.position};for(let i=1;i<=140;i++){p.position={...f.states.nyanko.position};f.at(epoch+15+i*.1);}
  assert.deepEqual(p.souvenirs,['nyanko-guide']);assert.ok(worldDistance(stopped,f.states.nyanko.position)>2);assert.deepEqual(p.quest,quest);
});
test('cat guide accepts a second visitor, rewards both once, then walks back without replacing the actor',()=>{
  const f=fixture(),p=f.add('p','nyanko');catGuide(f,p);const b=f.add('b','nyanko');assert.match(f.press('nyanko',b).notice,/加入/);const actor=f.states.nyanko;
  for(let i=1;i<=125;i++){for(const q of[p,b])q.position={...actor.position};f.at(epoch+3.31+i*.1);}
  assert.deepEqual(p.souvenirs,['nyanko-guide']);assert.deepEqual(b.souvenirs,['nyanko-guide']);assert.equal(f.states.nyanko,actor);assert.ok(['celebrate','follow-return'].includes(actor.phase));
  let returned=false;for(let i=1;i<=120;i++){f.at(epoch+15.81+i*.1);if(worldDistance(actor.position,definitions.find(d=>d.id==='nyanko').home)<.08){returned=true;break;}}assert.ok(returned);
});
test('cat guide does not grant a delayed, disconnected or teleported participant an automatic completion',()=>{
  const f=fixture(),p=f.add('p','nyanko');catGuide(f,p);p.position.x+=12;f.at(epoch+20);assert.equal(p.souvenirs,undefined);assert.equal(f.states.nyanko.phase,'wait');p.travelEpoch=2;f.at(epoch+20.2);assert.equal(f.states.nyanko.ownerId,null);assert.equal(p.souvenirs,undefined);
});
test('Hagrid hands over qualified feed, real cub eats and responds, preserving ordinary quest progress',()=>{
  const f=fixture(),p=f.add('p','hagrid'),quest=structuredClone(p.quest);const unqualified=f.add('other','hagrid-creature');assert.match(f.press('hagrid-creature',unqualified).notice,/海格/);
  hagridFeed(f,p);assert.equal(p.souvenirs,undefined);p.position={...f.states['hagrid-creature'].position,x:f.states['hagrid-creature'].position.x+.8};
  const action=f.press('hagrid-creature',p).event.action;assert.equal(action.kind,'npc-feed');assert.equal(f.states.hagrid.clip,'interact');assert.equal(f.states['hagrid-creature'].clip,'creature_eat');
  f.at(f.time+.4);assert.equal(p.souvenirs,undefined);f.at(f.time+1.7);assert.equal(f.states['hagrid-creature'].clip,'creature_happy');assert.deepEqual(p.souvenirs,['hagrid-care']);f.at(f.time+2);assert.equal(f.states['hagrid-creature'].clip,'creature_idle');assert.deepEqual(p.quest,quest);
  assert.match(f.press('hagrid-creature',p).notice,/海格/);
});
test('Hagrid does not award for interrupted contact or transfer feed qualification across travel epochs',()=>{
  const f=fixture(),p=f.add('p','hagrid');hagridFeed(f,p);p.travelEpoch=1;f.at(f.time+.1);p.position={...f.states['hagrid-creature'].position};assert.match(f.press('hagrid-creature',p).notice,/海格/);assert.equal(p.souvenirs,undefined);
  const g=fixture(),q=g.add('q','hagrid');hagridFeed(g,q);q.position={...g.states['hagrid-creature'].position};g.press('hagrid-creature',q);q.mode='fly';g.at(g.time+.5);assert.equal(q.souvenirs,undefined);assert.equal(g.states['hagrid-creature'].ownerId,null);
});
test('parade temporarily moves the same three guests, keeps cat/Hagrid on ground and restores only one actor per id',()=>{
  const f=fixture(),parade=createHostParade(epoch,12),actors={...f.states};f.at(epoch+.1,parade);assert.equal(f.states.noface.phase,'depart');f.at(epoch+.7,parade);assert.ok(f.states.noface.opacity>0&&f.states.noface.opacity<1);
  f.at(epoch+1.4,parade);assert.equal(f.states.noface.phase,'parade');assert.equal(f.states.noface.opacity,0);f.at(epoch+21,parade);
  for(const id of['nyanko','hagrid'])assert.equal(f.states[id].position.y,4);assert.ok(Math.abs(f.states.noface.position.y-4.12)<1e-8);assert.ok(Math.abs(f.states['hagrid-creature'].position.y-definitions.find(d=>d.id==='hagrid').home.y)<1e-8);
  const p=f.add('p','noface');assert.match(f.press('noface',p).notice,/巡游|夜游/);f.at(epoch+21.1,null);assert.equal(f.states.noface.phase,'return');assert.ok(f.states.noface.opacity<.025);f.at(epoch+22.5,null);
  for(const id of['noface','nyanko','hagrid']){assert.equal(f.states[id],actors[id]);assert.ok(worldDistance(f.states[id].position,definitions.find(d=>d.id===id).home)<.001);assert.equal(f.states[id].opacity,1);}
  assert.equal(publicNamedNPCs(f.states).length,4);
});
test('daylight cancels a parade and parade departure cannot finish an interrupted cub feed',()=>{
  const f=fixture(),p=f.add('p','hagrid');hagridFeed(f,p);p.position={...f.states['hagrid-creature'].position};f.press('hagrid-creature',p);const parade=createHostParade(f.time,22);f.at(f.time+.1,parade);f.at(f.time+3,parade);assert.equal(p.souvenirs,undefined);assert.equal(f.states['hagrid-creature'].phase,'idle');
  f.at(f.time+.1,parade,{...environment,dayMode:'day'});assert.equal(f.states.hagrid.phase,'return');f.at(f.time+1.3,null,{...environment,dayMode:'day'});assert.equal(f.states.hagrid.opacity,1);
});
test('late absolute-time parade snapshots stay on the current route after a long scheduler gap',()=>{
  const f=fixture(),parade=createHostParade(epoch,4);f.at(epoch+.1,parade);f.at(epoch+100,parade);
  for(const id of['noface','nyanko','hagrid']){assert.equal(f.states[id].phase,'parade');assert.equal(f.states[id].clip,'parade');assert.ok(f.states[id].opacity>.9);assert.ok(Math.abs(f.states[id].position.x)<4);}
  finite(publicNamedNPCs(f.states));
});
test('daily wander uses safe surface/collision movement and is stable at different update rates',()=>{
  const a=fixture(),b=fixture();for(let i=1;i<=360;i++)a.at(epoch+i/60);for(let i=1;i<=24;i++)b.at(epoch+i*.25);
  for(const id of['noface','nyanko','hagrid']){assert.ok(worldDistance(a.states[id].position,definitions.find(d=>d.id===id).home)>.1);assert.ok(worldDistance(a.states[id].position,b.states[id].position)<.10);}
  const c=fixture(),home={...c.states.noface.position},wall={id:'test-closed-gate',minX:home.x+.5,maxX:home.x+.6,minZ:home.z-3,maxZ:home.z+3,minY:home.y,maxY:home.y+4};for(let i=1;i<=80;i++)c.at(epoch+i*.1,null,{...environment,colliders:[wall]});assert.ok(c.states.noface.position.x<home.x+.5);finite(publicNamedNPCs(c.states));
});
test('bad clocks, replayed E, and long future jumps neither corrupt snapshots nor manufacture rewards',()=>{
  const f=fixture(),p=f.add('p','noface');assert.ok(f.press('noface',p,NaN).error);assert.ok(f.press('noface',p,epoch+3600).error);f.at(epoch+1);assert.ok(f.press('noface',p,epoch).error);const saved=structuredClone(publicNamedNPCs(f.states));f.at(NaN);assert.deepEqual(publicNamedNPCs(f.states),saved);
  const g=fixture(),q=g.add('q','noface');nofaceOffer(g,q);g.press('noface',q);g.at(epoch+20000);assert.equal(q.souvenirs,undefined);finite(publicNamedNPCs(g.states));
});
test('No-Face can greet at conversation distance while Cat/Hagrid first ask a distant visitor to move closer',()=>{
  for(const id of['noface','nyanko','hagrid']){const f=fixture(),p=f.add('p',id);p.position.x=f.states[id].position.x+2.8;const response=f.press(id,p);if(id==='noface')assert.equal(f.states[id].phase,'greet');else{assert.match(response.notice,/靠近/);assert.equal(f.states[id].phase,'idle');assert.equal(p.action,null);}}
});
test('Cat and Hagrid recheck physical reach after greeting rather than handing objects to a visitor who backed away',()=>{
  for(const id of['nyanko','hagrid']){
    const f=fixture(),p=f.add('p',id);f.press(id,p);p.position.x=f.states[id].position.x+2.8;f.at(epoch+1.25);
    assert.equal(p.action,null,id+' cannot start a distant handoff');assert.match(f.states[id].line,/靠近/);assert.match(f.states[id].prompt,/靠近/);assert.equal(f.states[id].ownerId,null);assert.equal(f.states.hagrid._private.feedHolders[p.id],undefined);assert.equal(p.souvenirs,undefined);
  }
});
test('every actual receive/offer contact rechecks 1.55 metres and cancels without a reward or feed entitlement',()=>{
  for(const id of['noface','nyanko','hagrid']){
    const f=fixture(),p=f.add('p',id);
    if(id==='noface'){nofaceOffer(f,p);f.press(id,p);}else{f.press(id,p);f.at(epoch+1.25);}
    const effect=p.action.effectAt;p.position.x=f.states[id].position.x+1.56;f.at(effect+.01);
    assert.equal(p.action.npcContactApplied,undefined,id+' must not apply remote contact');assert.equal(p.action.cancelled,true);assert.match(f.states[id].line,/靠近/);assert.match(f.states[id].prompt,/靠近/);assert.equal(p.souvenirs,undefined);assert.equal(f.states.hagrid._private.feedHolders[p.id],undefined);
  }
});
test('the inclusive reach boundary accepts a genuinely close handoff after the greeting check',()=>{
  const f=fixture(),p=f.add('p','hagrid');f.press('hagrid',p);p.position.x=f.states.hagrid.position.x+1.55;f.at(epoch+1.25);assert.equal(p.action.kind,'npc-receive');f.at(p.action.effectAt+.01);assert.equal(p.action.npcContactApplied,true);assert.ok(f.states.hagrid._private.feedHolders[p.id]);
});
test('an out-of-reach cub feed retains unused feed and makes Hagrid recover from the interrupted care gesture',()=>{
  const f=fixture(),p=f.add('p','hagrid');hagridFeed(f,p);p.position={...f.states['hagrid-creature'].position,x:f.states['hagrid-creature'].position.x+1};f.press('hagrid-creature',p);const effect=p.action.effectAt;p.position.x=f.states['hagrid-creature'].position.x+1.56;f.at(effect+.01);
  assert.equal(p.action.npcContactApplied,undefined);assert.equal(p.action.cancelled,true);assert.ok(f.states.hagrid._private.feedHolders[p.id]);assert.equal(f.states.hagrid.phase,'recover');assert.match(f.states['hagrid-creature'].line,/靠近/);assert.equal(p.souvenirs,undefined);
});
test('daily patrol stops for a normal visitor within four metres and resumes after the visitor leaves',()=>{
  for(const id of['noface','nyanko','hagrid']){
    const f=fixture();f.at(epoch+6);const stopped={...f.states[id].position},p=f.add('p',id);p.position.x=stopped.x+3.9;f.at(epoch+7);assert.deepEqual(f.states[id].position,stopped);assert.equal(f.states[id].phase,'idle');f.at(epoch+10);assert.deepEqual(f.states[id].position,stopped);
    p.position.x=stopped.x+20;f.at(epoch+16);assert.ok(worldDistance(f.states[id].position,stopped)>.1,id+' resumes ordinary patrol');
  }
});
test('flying, giant and more distant visitors do not stop daily patrol; active close-range guiding still moves',()=>{
  for(const patch of[{mode:'fly'},{giantUntil:epoch+100},{}]){
    const f=fixture(),p=f.add('p','nyanko');Object.assign(p,patch);if(!Object.keys(patch).length)p.position.x+=5;f.at(epoch+6);assert.ok(worldDistance(f.states.nyanko.position,definitions.find(d=>d.id==='nyanko').home)>.1);
  }
  const f=fixture(),p=f.add('p','nyanko');catGuide(f,p);const start={...f.states.nyanko.position};for(let i=1;i<=20;i++){p.position={...f.states.nyanko.position};f.at(epoch+3.31+i*.1);}assert.ok(worldDistance(f.states.nyanko.position,start)>1.8,'The patrol pause cannot freeze an active guide');
});
