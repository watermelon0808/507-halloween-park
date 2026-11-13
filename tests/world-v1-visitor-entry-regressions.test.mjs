import test from 'node:test';
import assert from 'node:assert/strict';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldSurface,resolveWorldStep,worldDistance} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';

const START=Date.UTC(2026,10,14,2,0)/1000;
const REGIONS=['sky','ocean','underground','forest','academy','ancient','anime'];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const yawTo=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
const arrivedNotice=m=>m.type==='notice'&&/已抵达|已到达|已经抵达|已经到达/.test(m.message);

async function fixture(t,roomId){
  let time=START,echo=0,seq=0;
  const app=await createWorldV1Server({port:0,host:'127.0.0.1',now:()=>time});t.after(()=>app.close());
  const catalog=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json());
  const base={colliders:catalog.worldColliders,walkSurfaces:catalog.walkSurfaces,dayColliders:catalog.dayColliders,nightColliders:catalog.nightColliders,dayWalkSurfaces:catalog.dayWalkSurfaces,nightWalkSurfaces:catalog.nightWalkSurfaces};
  const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw)));t.after(()=>ws.close());
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  const wait=async(predicate,after=0)=>{const until=Date.now()+4000;while(Date.now()<until){const value=messages.slice(after).find(predicate);if(value)return value;await pause(5);}throw new Error('Visitor WSS timeout: '+JSON.stringify(messages.slice(-3)));};
  const send=message=>ws.send(JSON.stringify(message));
  send({type:'join',room:roomId,name:'试玩同学'});const welcome=await wait(m=>m.type==='welcome'),room=app.rooms.get(roomId);
  const player=()=>room.players.get(welcome.id);
  const command=async message=>{const after=messages.length,token=++echo;send(message);send({type:'ping',echo:token});await wait(m=>m.type==='pong'&&m.echo===token,after);return messages.slice(after);};
  const advance=async next=>{assert.ok(next>=time);const after=messages.length;time=next;app.tick();await command({type:'ping',echo:++echo});const state=await wait(m=>m.type==='state'&&m.time===time,after);return state;};
  const input=async(forward=0,yaw=player().yaw)=>command({type:'input',seq:++seq,forward,strafe:0,lift:0,yaw,pitch:0,sprint:false});
  const environment=mode=>getWorldEnvironment(base,mode);
  const placeNear=async id=>{
    await input(0);const actor=room.namedNPCs[id],env=environment(room.dayMode==='day'?'day':'night');assert.ok(actor,'Real room actor '+id);let target;
    for(const radius of[1.25,1.7,2.1]){
      for(let i=0;i<16&&!target;i++){
        const a=i*Math.PI/8,q={x:actor.position.x+Math.cos(a)*radius,y:actor.position.y,z:actor.position.z+Math.sin(a)*radius},surface=getWorldSurface(q,env);if(!surface||Math.abs(surface.height-q.y)>.5)continue;q.y=surface.height;const safe=resolveWorldStep(q,q,env);if(!safe.blocked&&safe.mode==='walk')target=q;
      }
      if(target)break;
    }
    assert.ok(target,'At least one real walkable visitor position near '+id);const p=player();p.position={...target};p.velocity={x:0,y:0,z:0};p.yaw=yawTo(p.position,actor.position);p.updatedAt=time;
    await advance(time+.05);assert.equal(player().grounded,true);assert.equal(player().mode,'walk');return target;
  };
  const until=async(predicate,seconds=8)=>{const end=time+seconds;while(!predicate()&&time<end)await advance(Math.min(end,time+.1));assert.ok(predicate(),'Condition did not complete within '+seconds+' injected seconds');};
  return{app,catalog,room,messages,welcome,player,command,advance,input,environment,placeNear,until,get time(){return time;}};
}

test('all seven region map destinations land within default-E range for day/night and normal/giant visitors',async t=>{
  const f=await fixture(t,'visitor-entry');let verified=0;
  for(const mode of['day','night'])for(const giant of[false,true])for(const region of REGIONS)await t.test(`${region} / ${mode} / ${giant?'giant':'normal'}`,async()=>{
    await f.command({type:'host',action:mode});
    // Authority-only size setup is the same narrow fixture used by other
    // server tests. No giant timestamp or target position is trusted from WS.
    const initial=f.player();initial.giantUntil=giant?f.time+15:0;
    const before=f.messages.length,reply=await f.command({type:'travel',destination:region,position:{x:999,y:999,z:999},giantUntil:f.time+99999});
    const travel=reply.find(m=>m.type==='action'&&m.playerId===initial.id&&m.action.kind==='zone-transit'&&m.action.zoneId===region)?.action;
    assert.ok(travel,'Server accepted trusted region destination');assert.equal(travel.startAt,f.time);assert.equal(travel.recoverAt,travel.startAt+5);assert.ok(reply.some(m=>m.type==='notice'&&m.message.includes('准备')));
    const state=await f.advance(travel.endAt+.05),p=f.player(),host=f.catalog.npcs.find(n=>n.id===region+'-host'),env=f.environment(mode);
    assert.ok(host);assert.equal(p.mode,'walk');assert.equal(p.grounded,true);assert.ok(giant?p.giantUntil>f.time:p.giantUntil===0);
    assert.ok(worldDistance(p.position,host.position)<=host.interactionRadius+.15,JSON.stringify({region,mode,giant,position:p.position,host:host.position,distance:worldDistance(p.position,host.position)}));
    assert.equal(getWorldSurface(p.position,env).height,p.position.y);assert.equal(resolveWorldStep(p.position,p.position,{...env,radius:giant?1.05:.35,bodyHeight:giant?5.4:1.8}).blocked,false);
    assert.deepEqual(state.players.find(q=>q.id===p.id).position,p.position);
    const dialogue=(await f.command({type:'interact',npcId:host.id})).find(m=>m.type==='dialogue'&&m.npcId===host.id);
    assert.ok(dialogue,'Default E at the actual landing must produce a real dialogue');assert.ok(dialogue.choices.some(c=>c.id==='start'));assert.ok(dialogue.line.length>0);
    await f.advance(f.time+.2);
    const arrivals=f.messages.slice(before).filter(arrivedNotice);assert.equal(arrivals.length,1,'Arrival must replace the preparing notice once, not repeat every tick');
    const notices=f.messages.slice(before).filter(m=>m.type==='notice');assert.ok(arrivedNotice(notices.at(-1)),'The final travel notice must say the visitor has arrived');
    verified++;
  });
  t.diagnostic(JSON.stringify({verified,required:28,regions:7,modes:2,bodySizes:2,scope:'One real local WebSocket client, server-injected monotonic clock, actual catalog colliders/walk surfaces; no browser/GPU or external-device claim.'}));
});

test('actual WSS No-Face greeting, held palm and timed receive produce one real souvenir without changing the region quest',async t=>{
  const f=await fixture(t,'visitor-noface');await f.command({type:'host',action:'day'});await f.placeNear('noface');const quest=structuredClone(f.player().quest);
  const greeting=await f.command({type:'interact',npcId:'noface'});assert.ok(greeting.some(m=>m.type==='notice'&&m.message.includes('无脸男')));assert.equal(f.room.namedNPCs.noface.phase,'greet');
  await f.until(()=>f.room.namedNPCs.noface.phase==='offer'&&f.time>=f.room.namedNPCs.noface.clipAt+1.2);
  const offered=f.room.namedNPCs.noface;assert.equal(offered.holdAt,1.2);assert.equal(f.player().souvenirs,undefined);
  const receive=(await f.command({type:'interact',npcId:'noface'})).find(m=>m.type==='action'&&m.action.kind==='npc-receive');assert.ok(receive);assert.equal(receive.action.prop,'ticket');assert.ok(receive.action.effectAt>receive.action.startAt+.3);
  await f.advance(receive.action.effectAt-.01);assert.equal(f.player().souvenirs,undefined);
  const touched=await f.advance(receive.action.effectAt+.02);assert.deepEqual(f.player().souvenirs,['noface-ticket']);assert.deepEqual(touched.players.find(p=>p.id===f.welcome.id).souvenirs,['noface-ticket']);assert.equal(f.room.namedNPCs.noface.holdAt,undefined);
  await f.until(()=>f.room.namedNPCs.noface.phase==='idle',5);assert.deepEqual(f.player().quest,quest);assert.equal(f.player().souvenirs.filter(id=>id==='noface-ticket').length,1);
});

test('actual WSS Nyanko receives a snack and walks a single visitor to the verified endpoint',async t=>{
  const f=await fixture(t,'visitor-nyanko');await f.command({type:'host',action:'day'});await f.placeNear('nyanko');const quest=structuredClone(f.player().quest),start={...f.room.namedNPCs.nyanko.position};
  await f.command({type:'interact',npcId:'nyanko'});await f.until(()=>f.player().action?.kind==='npc-offer');assert.equal(f.player().action.prop,'treat');assert.equal(f.player().souvenirs,undefined);
  await f.until(()=>f.room.namedNPCs.nyanko.phase==='guide');const end=f.time+18;
  while(!f.player().souvenirs?.includes('nyanko-guide')&&f.time<end){
    const npc=f.room.namedNPCs.nyanko,p=f.player(),d=worldDistance(p.position,npc.position);await f.input(d>1.4?.65:0,yawTo(p.position,npc.position));await f.advance(f.time+.1);
  }
  await f.input(0);assert.ok(f.player().souvenirs?.includes('nyanko-guide'),'Following through real movement packets must finish the route');assert.ok(worldDistance(start,f.room.namedNPCs.nyanko.position)>4.8);
  const route=f.catalog.world.namedNPCs.characters.find(d=>d.id==='nyanko').path;assert.ok(worldDistance(f.room.namedNPCs.nyanko.position,route.at(-1))<.1);assert.ok(worldDistance(f.player().position,f.room.namedNPCs.nyanko.position)<=5);assert.deepEqual(f.player().quest,quest);
  assert.ok(f.messages.some(m=>m.type==='state'&&m.players.some(p=>p.id===f.welcome.id&&p.action?.kind==='npc-offer')));assert.ok(f.messages.some(m=>m.type==='state'&&m.namedNPCs.some(n=>n.id==='nyanko'&&n.clip==='walk')));
});

test('actual WSS Hagrid gives feed and a visitor walks to the separate creature, feeds it and receives its response',async t=>{
  const f=await fixture(t,'visitor-hagrid');await f.command({type:'host',action:'day'});await f.placeNear('hagrid');const quest=structuredClone(f.player().quest);
  await f.command({type:'interact',npcId:'hagrid'});await f.until(()=>f.player().action?.kind==='npc-receive');assert.equal(f.player().action.prop,'feed');
  await f.until(()=>f.player().action?.npcContactApplied===true);await f.until(()=>f.room.namedNPCs.hagrid.phase==='await-feed');
  const walkingEnd=f.time+8;
  while(worldDistance(f.player().position,f.room.namedNPCs['hagrid-creature'].position)>1.6&&f.time<walkingEnd){const target=f.room.namedNPCs['hagrid-creature'].position;await f.input(.65,yawTo(f.player().position,target));await f.advance(f.time+.1);}
  await f.input(0);assert.ok(worldDistance(f.player().position,f.room.namedNPCs['hagrid-creature'].position)<2.5,'The real separate cub is reachable on foot');
  const feed=(await f.command({type:'interact',npcId:'hagrid-creature'})).find(m=>m.type==='action'&&m.action.kind==='npc-feed');assert.ok(feed,'Qualified real WSS visitor can feed the cub');assert.equal(feed.action.prop,'feed');assert.equal(f.room.namedNPCs.hagrid.clip,'interact');assert.equal(f.room.namedNPCs['hagrid-creature'].clip,'creature_eat');
  await f.advance(feed.action.effectAt+.02);assert.equal(f.player().souvenirs,undefined);await f.until(()=>f.room.namedNPCs['hagrid-creature'].phase==='happy');assert.deepEqual(f.player().souvenirs,['hagrid-care']);
  const happy=await f.advance(f.time+.1);assert.ok(happy.namedNPCs.some(n=>n.id==='hagrid-creature'&&n.clip==='creature_happy'));await f.until(()=>f.room.namedNPCs['hagrid-creature'].phase==='idle');assert.deepEqual(f.player().quest,quest);assert.equal(f.player().souvenirs.filter(id=>id==='hagrid-care').length,1);
});
