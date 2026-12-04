import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createWorldV1Server } from '../world-v1-server.mjs';
import { isInsideWardrobe, normalizeWardrobe, WARDROBE_DEFAULT, wardrobeKey } from '../src/world-v1/wardrobe.js';
import { normalizeFaceShape } from '../src/world-v1/face-shape.js';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';

test('wardrobe validates catalog entries and both horizontal and vertical room bounds',()=>{
  assert.deepEqual(normalizeWardrobe({character:'http://other',head:'__proto__',bag:'pack'}),{...WARDROBE_DEFAULT,bag:'pack'});
  assert.deepEqual(normalizeWardrobe({character:'po',head:'mask',bag:'kinchaku',outfit:'velvet'}),{...WARDROBE_DEFAULT,character:'po'});
  assert.deepEqual(normalizeWardrobe({head:'mask',bag:'ema'}),{...WARDROBE_DEFAULT,head:'mask',bag:'ema'});
  assert.deepEqual(normalizeWardrobe({head:'foam-blade',face:'ghost-paint'}),{...WARDROBE_DEFAULT,head:'foam-blade',face:'ghost-paint'});
  assert.deepEqual(normalizeWardrobe({head:'mask',face:'raven-mask'}),{...WARDROBE_DEFAULT,head:'mask'});
  assert.deepEqual(normalizeWardrobe({character:'skeleton',head:'foam-blade',face:'raven-mask'}),{...WARDROBE_DEFAULT,character:'skeleton'});
  const sculpt={...WARDROBE_DEFAULT,character:'visitor-female',head:'foam-blade',face:'raven-mask',faceShape:normalizeFaceShape({eyeSpacing:.22,hair:'brown'})};
  assert.deepEqual(normalizeWardrobe(sculpt),sculpt);
  assert.notEqual(wardrobeKey(sculpt),wardrobeKey({...sculpt,character:'visitor'}));
  assert.notEqual(wardrobeKey(sculpt),wardrobeKey({...sculpt,faceShape:normalizeFaceShape({eyeSpacing:.24,hair:'brown'})}));
  assert.notEqual(wardrobeKey(WARDROBE_DEFAULT),wardrobeKey({...WARDROBE_DEFAULT,face:'raven-mask'}));
  assert.equal(isInsideWardrobe({x:-41,y:4.025,z:32}),true);
  for(const p of [{x:-39,y:4,z:37.5},{x:-41,y:12,z:32},{x:0,y:4,z:68}])assert.equal(isInsideWardrobe(p),false);
});

test('normal entrance has no exhibit platforms; only the indoor room can open and save a wardrobe',async t=>{
  const midday=Date.UTC(2026,11,4,4)/1000;
  const service=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',walletDb:':memory:',now:()=>midday});
  t.after(()=>service.close());
  const data=await (await fetch('http://127.0.0.1:'+service.port+'/api/world')).json();
  assert.ok(!data.world.entranceExhibits);
  assert.ok(!data.worldColliders.some(c=>c.id?.startsWith('entrance-exhibit:')));
  const room=data.world.park.wardrobe,stop=data.world.park.destinations.find(n=>n.id==='wardrobe');
  assert.ok(isInsideWardrobe(data.npcs.find(n=>n.id==='park-wardrobe-host').position,room));
  const asPoint=([x,y,z])=>({x,y,z});
  const entrance=asPoint(data.world.park.arrivalSpawn),door=asPoint(room.door),landing=asPoint(stop.position);
  assert.ok(door.x>entrance.x&&door.z<entrance.z);
  assert.ok(room.portal[0]<door.x&&landing.x>door.x,'west-facing door opens onto the plaza');
  assert.ok(isInsideWardrobe(landing,room));
  assert.equal(isInsideWardrobe({x:-41,y:4.025,z:32},room),false);
  const environment={colliders:data.worldColliders,walkSurfaces:data.walkSurfaces,radius:.35,bodyHeight:1.8};
  let walker=entrance;
  for(const target of [asPoint([10,4.064,66]),asPoint([10,4.064,46]),asPoint(room.portal),door,landing]){
    const start={...walker},steps=Math.ceil(Math.hypot(target.x-start.x,target.z-start.z)/.1);
    for(let i=1;i<=steps;i++){
      const desired={x:start.x+(target.x-start.x)*i/steps,y:walker.y,z:start.z+(target.z-start.z)*i/steps};
      desired.y=getWorldSurface(desired,environment).height;
      const resolved=resolveWorldStep(walker,desired,environment);
      assert.equal(resolved.blocked,false,'entrance walk blocked at '+JSON.stringify(desired));
      walker=desired;
    }
  }
  assert.ok(isInsideWardrobe(walker,room));
  const outsideSide={x:21,y:walker.y,z:42},throughWall={...outsideSide,x:22.2};
  assert.equal(resolveWorldStep(outsideSide,throughWall,environment).blocked,true);
  const walls=data.worldColliders.filter(c=>c.id.startsWith('v5:entrance:wardrobe '));
  assert.ok(walls.some(c=>c.id.endsWith('east masonry wall'))&&walls.some(c=>c.id.endsWith('west pier north')));
  assert.ok(!data.worldColliders.some(c=>/^(?:w1:wardrobe-entrance:|w1:arrival-landmarks:(?:Atelier |Wardrobe ))/i.test(c.id)),'legacy wardrobe still blocks the plaza');
  const peer=new WebSocket('ws://127.0.0.1:'+service.port+'/ws');
  t.after(()=>peer.terminate());
  await once(peer,'open');
  function exchange(request,accept){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{peer.off('message',onMessage);reject(new Error('Timed out: '+request.type));},5000);
      function onMessage(raw){
        const message=JSON.parse(raw);
        if(!accept(message))return;
        clearTimeout(timer);peer.off('message',onMessage);resolve(message);
      }
      peer.on('message',onMessage);peer.send(JSON.stringify(request));
    });
  }
  const join=await exchange({type:'join',room:'WARDROBE',name:'试衣游客',appearance:{head:'cap',faceShape:{jaw:4,noseLength:-.258,skin:'amber',hair:'__proto__',photo:'sample'},image:'sample'}},m=>m.type==='welcome');
  const self=()=>service.rooms.get('WARDROBE').players.get(join.id);
  assert.equal(self().appearance.head,'cap');
  assert.deepEqual(self().appearance,{...WARDROBE_DEFAULT,head:'cap',faceShape:normalizeFaceShape({jaw:1,noseLength:-.26,skin:'amber'})});
  const open={type:'interact',npcId:'park-wardrobe-host'};
  const wear={type:'wardrobe',appearance:{character:'skeleton',head:'hat',outfit:'jade',bag:'pouch'}};
  assert.match((await exchange(open,m=>m.type==='notice')).message,/广场东侧/);
  assert.ok((await exchange(wear,m=>m.type==='wardrobe-result')).error);
  assert.equal(self().appearance.head,'cap');
  self().position=landing;
  assert.equal((await exchange(open,m=>m.type==='wardrobe-open')).appearance.head,'cap');
  assert.deepEqual((await exchange(wear,m=>m.type==='wardrobe-result')).appearance,wear.appearance);
  assert.deepEqual(self().appearance,wear.appearance);
  const halloween={type:'wardrobe',appearance:{...WARDROBE_DEFAULT,head:'foam-blade',face:'ghost-paint',faceShape:normalizeFaceShape({eyeSpacing:.2,hair:'plum'})}};
  assert.deepEqual((await exchange(halloween,m=>m.type==='wardrobe-result')).appearance,halloween.appearance);
  assert.deepEqual(self().appearance,halloween.appearance);
  const female={type:'wardrobe',appearance:{...halloween.appearance,character:'visitor-female'}};
  assert.deepEqual((await exchange(female,m=>m.type==='wardrobe-result')).appearance,female.appearance);
  assert.deepEqual(self().appearance,female.appearance);
});
