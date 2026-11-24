import assert from 'node:assert/strict';
import {once} from 'node:events';
import test from 'node:test';
import {WebSocket} from 'ws';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {isMainParkPosition,MAIN_PARK_CLOSED_NOTICE} from '../src/world-v1/main-park-scope.js';
import {readWorldCatalog} from './world-v1-api-fixture.mjs';

test('main park scopes downloads, land/water/flight movement and destination entry on the real server',async t=>{
  let time=1.79e9;
  const app=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',now:()=>time});
  t.after(()=>app.close());
  const api=await readWorldCatalog(app.port);
  assert.equal(api.world.parkScope.id,'main');
  assert.deepEqual(api.world.regions.map(region=>region.id),['common']);
  assert.equal(api.world.parkScope.closedRegionIds.length,7);
  assert.ok(api.npcs.every(npc=>npc.regionId==='common'&&isMainParkPosition(npc.position)));
  assert.ok(api.world.park.destinations.every(destination=>destination.regionId==='common'));
  assert.ok(api.world.indoorDestinations.length>0&&api.world.indoorDestinations.every(destination=>destination.regionId==='common'));
  assert.ok(api.world.indoorGamesG.rooms.some(room=>room.id==='main-street-books'));
  assert.ok(api.assets.some(asset=>asset.id==='ride-coaster'));
  assert.ok(api.assets.every(asset=>!api.world.parkScope.closedRegionIds.includes(asset.id)));
  const closedUrl='/assets/world-v1/k-delivery-01/sky-island-H-08.glb';
  const closedAsset=await fetch(`http://127.0.0.1:${app.port}${closedUrl}`,{method:'HEAD'});
  assert.equal(closedAsset.status,404);

  const environment=getWorldEnvironment({colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,
    dayColliders:api.dayColliders,dayWalkSurfaces:api.dayWalkSurfaces},'day');
  const shore={x:0,y:4,z:85.4};
  shore.y=getWorldSurface(shore,environment).height;
  const boundaries=[
    {from:shore,to:{...shore,z:86.4},mode:'walk'},
    {from:{x:177.5,y:120,z:-330},to:{x:179,y:120,z:-330},mode:'fly'},
    {from:{x:177.5,y:-4,z:-80},to:{x:179,y:-4,z:-80},mode:'dive'},
  ];
  for(const {from,to,mode}of boundaries){
    assert.ok(!resolveWorldStep(from,from,{...environment,mode}).blocked,`valid boundary start for ${mode}`);
    const step=resolveWorldStep(from,to,{...environment,mode});
    assert.ok(step.blocked&&step.reason.startsWith('main-park-boundary:'),`boundary stops ${mode}: ${step.reason}`);
  }

  const ws=new WebSocket(`ws://127.0.0.1:${app.port}/ws`),messages=[];
  t.after(()=>ws.terminate());
  ws.on('message',data=>messages.push(JSON.parse(data.toString())));
  await once(ws,'open');
  let sequence=0;
  const request=async message=>{
    const start=messages.length,echo=++sequence;
    ws.send(JSON.stringify(message));
    const pong=new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>{ws.off('message',listener);reject(new Error(`No response to ${message.type}`));},2000);
      function listener(data){
        const reply=JSON.parse(data.toString());
        if(reply.type!=='pong'||reply.echo!==echo)return;
        clearTimeout(timeout);
        ws.off('message',listener);
        resolve(messages.slice(start));
      }
      ws.on('message',listener);
    });
    ws.send(JSON.stringify({type:'ping',echo}));
    return pong;
  };
  const joined=await request({type:'join',room:'MAIN_PARK_SCOPE',name:'Test guest'});
  const welcome=joined.find(message=>message.type==='welcome');
  const player=()=>app.rooms.get(welcome.room).players.get(welcome.id);
  const initial={...player().position};
  assert.ok(isMainParkPosition(initial));
  for(const message of [
    {type:'travel',destination:'sky'},
    {type:'travel',destination:'landmark:ocean'},
    {type:'travel',destination:'room:ancient'},
    {type:'interact',npcId:'entry-guide',choice:'travel:academy'},
    {type:'quidditch',action:'join'},
  ]){
    const replies=await request(message);
    assert.ok(replies.some(reply=>reply.type==='notice'&&reply.message===MAIN_PARK_CLOSED_NOTICE));
    assert.deepEqual(player().position,initial);
    assert.ok(!player().action);
  }
  const openDestinations=[...new Set([...api.world.park.destinations.map(d=>d.id),...api.world.indoorDestinations.map(d=>d.id),
    'ride:ferris','ride:carousel','ride:pirate','ride:coaster','photo','entry'])];
  for(const destination of openDestinations){
    const replies=await request({type:'travel',destination});
    const notice=replies.find(reply=>reply.type==='notice')?.message;
    assert.equal(player().action?.kind,'zone-transit',`${destination}: ${notice}`);
    assert.ok(isMainParkPosition(player().action.target),destination);
    time+=6;
    app.tick();
    assert.ok(isMainParkPosition(player().position),destination);
    assert.ok(!player().action,destination);
  }
  assert.equal(player().travelEpoch,openDestinations.length);
});
