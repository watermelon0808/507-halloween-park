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
  assert.equal(api.world.mainParkSkyline.assetId,'main-park-skyline');
  assert.deepEqual(api.world.mainParkSkyline.offset,[-50,35,200]);
  assert.ok(api.assets.some(asset=>asset.id==='main-park-skyline'));
  assert.ok(!api.assets.some(asset=>asset.id==='sky-district-lod-H-08'));
  assert.ok(api.assets.every(asset=>!api.world.parkScope.closedRegionIds.includes(asset.id)));
  assert.equal(api.world.photoProps,undefined);
  assert.equal(api.world.paradeCast,undefined);
  assert.equal(api.world.indoorResidents?.length??0,0);
  const activeStaff=api.npcs.filter(npc=>npc.visibleNPC&&npc.serviceCastId);
  const staffArt=new Map(api.world.parkServiceCast.characters.map(character=>[character.id,character.assetId]));
  assert.deepEqual(new Set(activeStaff.map(npc=>npc.serviceCastId)),new Set(staffArt.keys()));
  assert.deepEqual(new Set(api.assets.filter(asset=>asset.id.startsWith('parade-cast-')).map(asset=>asset.id)),new Set(staffArt.values()));
  assert.equal(activeStaff.length,19);
  assert.equal(activeStaff.filter(npc=>npc.role==='room-host').length,11);
  assert.ok(activeStaff.some(npc=>npc.role==='guide')&&activeStaff.some(npc=>npc.role==='park-guide'));
  assert.deepEqual(api.npcs.filter(npc=>npc.serviceAvatar).map(npc=>[npc.id,npc.serviceAvatar]),[['park-wardrobe-host','slime-alchemist']]);
  assert.equal(activeStaff.filter(npc=>npc.role==='ride-ticket').length,5);
  assert.ok(api.assets.every(asset=>!asset.id.startsWith('user-photo-')));
  assert.ok(api.worldColliders.every(collider=>!collider.id?.startsWith('user-photo:')));
  assert.ok(api.world.park.destinations.some(destination=>destination.id==='photo'));
  const closedUrl='/assets/world-v1/k-delivery-01/sky-island-H-08.glb';
  const closedAsset=await fetch(`http://127.0.0.1:${app.port}${closedUrl}`,{method:'HEAD'});
  assert.equal(closedAsset.status,404);
  const activeStaffAsset=api.assets.find(asset=>asset.id===staffArt.get('halloween-mayor'));
  assert.equal((await fetch(`http://127.0.0.1:${app.port}${activeStaffAsset.url}`,{method:'HEAD'})).status,200);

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
  const roomStaff=activeStaff.find(npc=>npc.id==='room-host:main-street-clockwork');
  assert.ok((await request({type:'interact',npcId:roomStaff.id})).some(reply=>reply.type==='notice'&&/走进房间/.test(reply.message)));
  const afterTravel={...player().position};
  player().position={...roomStaff.position};
  assert.ok((await request({type:'interact',npcId:roomStaff.id})).some(reply=>reply.type==='dialogue'&&reply.npcId===roomStaff.id&&/工作台/.test(reply.line)));
  player().position=afterTravel;
  // An indoor target used to bypass the daytime lock in the main park.
  await request({type:'host',action:'day'});
  player().indoorGamesG={targets:[{position:{...player().position}}]};
  for(const kind of ['cast','giant']){
    const replies=await request({type:'action',kind,element:'lightning'});
    assert.equal(replies.some(m=>m.type==='notice'||m.type==='action'),false);
    assert.ok(!player().action);
  }
  delete player().indoorGamesG;
  await request({type:'host',action:'night'});
  for(const element of ['fire','water','lightning','ice','shadow']){
    const replies=await request({type:'action',kind:'cast',element});
    assert.ok(replies.some(m=>m.type==='action'&&m.action.kind==='element-'+element),element);
    time+=4;app.tick();
  }
  await request({type:'host',action:'day'});
  await request({type:'action',kind:'broom'});
  assert.equal(player().action?.kind,'broom-takeoff');
});
