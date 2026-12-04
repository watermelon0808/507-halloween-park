import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {emptyRideCycle,emptyShowPose,rideDisplayPose} from '../src/world-v1/ride-display.js';
import {Vector3,Quaternion,AnimationMixer,Group,Raycaster,Texture} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {sampleCoasterCarPose,withCoasterPlayback,MAIN_COASTER_CARS} from '../src/world-v1/coaster-playback.js';
import {getRideClipElapsed,withMainParkRidePlayback} from '../src/world-v1/ride-playback.js';
import {getRideSeatPose,worldDistance} from '../src/world-v1/game-rules.js';
import {createWorldV1Server} from '../world-v1-server.mjs';
import {MAIN_PARK_RIDE_OFFSETS,ridePlacementTransform} from '../src/world-v1/main-park-layout.js';
import {getPassengerVehicle} from '../src/world-v1/ride-scale-v5.js';
const rides=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides;

test('expanded carousel and ferris keep ten real seats aligned after the empty vehicle docks',async t=>{
  const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main',walletDb:':memory:'});
  t.after(()=>app.close());
  const {rideDefs}=await fetch(`http://127.0.0.1:${app.port}/api/world`).then(r=>r.json());
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(parser=>({name:'CPU_TEN_SEAT_CHECK',
    beforeRoot(){
      // This runner checks geometry with placeholder textures, including GLB
      // files whose embedded images use the browser's WebP decoder.
      for(const texture of parser.json.textures??[])delete texture.extensions?.EXT_texture_webp;
    },
    loadTexture:()=>Promise.resolve(new Texture()),
  }));
  const vec=p=>new Vector3(p.x,p.y,p.z);
  const seatHip=(def,index,elapsed)=>{
    const pose=getRideSeatPose(def,index,elapsed);
    return vec(pose.foot).addScaledVector(vec(pose.up),.94);
  };
  async function vehicle(id){
    const def=rideDefs[id], bytes=fs.readFileSync(new URL('../'+def.path,import.meta.url));
    const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const placement=ridePlacementTransform(MAIN_PARK_RIDE_OFFSETS[id]),root=new Group();
    root.position.set(placement.x,placement.y,placement.z);
    root.scale.setScalar(placement.scale);
    root.add(gltf.scene);
    const mixer=new AnimationMixer(gltf.scene);
    for(const clip of gltf.animations)mixer.clipAction(clip).play();
    return {def,gltf,sample(clip){mixer.setTime(clip);root.updateMatrixWorld(true);}};
  }
  await t.test('carousel docks after a whole turn with the same saddle under each rider',async()=>{
    const {def,gltf,sample}=await vehicle('carousel');
    const plan=emptyShowPose(def,3);
    assert.equal(plan.dock,21);
    const startAt=plan.parkAt+10;
    const waiting={phase:'boarding',startAt,emptyRunEndAt:plan.parkAt,stationOffset:plan.dock,
      emptyBrake:{at:3,clip:plan.clip,advance:plan.advance}};
    const saddles=def.seats.map(seat=>gltf.scene.getObjectByName(seat.id));
    sample(rideDisplayPose(def,waiting,plan.parkAt-1e-5).clipTime);
    const approaching=saddles.map(saddle=>saddle.getWorldPosition(new Vector3()));
    sample(rideDisplayPose(def,waiting,plan.parkAt).clipTime);
    saddles.forEach((saddle,i)=>assert.ok(saddle.getWorldPosition(new Vector3()).distanceTo(approaching[i])<.003));
    for(let k=0;k<=120;k++){
      const elapsed=def.duration*k/120;
      sample(rideDisplayPose(def,{...waiting,phase:'running'},startAt+elapsed).clipTime);
      saddles.forEach((saddle,i)=>assert.ok(saddle.getWorldPosition(new Vector3()).distanceTo(seatHip(def,i,elapsed))<.003));
    }
  });
  await t.test('each of eight indexed ferris cabins supports all ten passengers',async()=>{
    const {def,gltf,sample}=await vehicle('ferris'),packs=new Map([['ferris',{gltf}]]);
    const indices=def.boarding.boardableSeatIndices;
    for(let dock=0;dock<8;dock++){
      const state={phase:'running',startAt:100,stationOffset:dock*5.25};
      sample(rideDisplayPose(def,state,100).clipTime);
      const cabin=gltf.scene.getObjectByName('cabin_pivot-ferris-'+String(dock).padStart(2,'0'));
      const cushions=[];
      cabin.traverse(n=>{if(n.isMesh&&n.name.includes('cloth')&&!n.name.includes('door'))cushions.push(n);});
      const anchors=indices.map(index=>{
        assert.equal(getPassengerVehicle(packs,{id:'ferris',seatIndex:index},state),cabin);
        const hip=seatHip(def,index,0);
        for(const x of [-.16,0,.16])for(const z of [-.13,0,.13]){
          const ray=new Raycaster(hip.clone().add(new Vector3(x,.15,z)),new Vector3(0,-1,0),0,.22);
          assert.ok(ray.intersectObjects(cushions,false).length,`cabin ${dock}, seat ${index}, offset ${x}/${z}`);
        }
        return cabin.worldToLocal(hip);
      });
      for(let k=0;k<=72;k++){
        const elapsed=def.duration*k/72;
        sample(rideDisplayPose(def,state,100+elapsed).clipTime);
        anchors.forEach((anchor,i)=>assert.ok(cabin.localToWorld(anchor.clone()).distanceTo(seatHip(def,indices[i],elapsed))<.004));
      }
    }
  });
});
test('shipped empty main-park vehicles move and remain continuous through every boarding index',async t=>{
 const drop=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/drop.layout.json',import.meta.url))).rides.drop;
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 loader.register(()=>({name:'CPU_RIDE_TRACKS',loadTexture:()=>Promise.resolve(new Texture())}));
 const lengths={};
 for(const [id,original] of Object.entries({...rides,drop})){
  const def={...(id==='coaster'?withCoasterPlayback({...original,trackAssetId:'ride-coaster-track-main'}):withMainParkRidePlayback(id,original)),emptyShow:id,idleAtStation:true};
  const bytes=fs.readFileSync(new URL('../assets/world-v1/rides/'+id+'.glb',import.meta.url));
  const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const mixer=new AnimationMixer(gltf.scene);
  for(const clip of gltf.animations)mixer.clipAction(clip).play();
  const anchor={coaster:MAIN_COASTER_CARS[0],drop:'Park_drop-carriage'}[id]??original.seats[0].id;
  const tracked=gltf.scene.getObjectByName(anchor);
  assert.ok(tracked,id+' has authored vehicle anchor');
  function sample(clip){
   if(id==='coaster')sampleCoasterCarPose(clip,0,tracked.position,tracked.quaternion);
   else mixer.setTime(clip);
   gltf.scene.updateMatrixWorld(true);
   return tracked.getWorldPosition(new Vector3());
  }
  const idle=time=>rideDisplayPose(def,{phase:'idle',idleSince:0},time).clipTime;
  const station=sample(idle(0));let span=0;
  for(let n=1;n<=100;n++)span=Math.max(span,station.distanceTo(sample(idle(n*.1))));
  assert.ok(span>1,id+' idle vehicle moves over one metre');lengths[id]=Math.round(span*100)/100;
  for(let n=0;n<160;n++){
   const at=.01+n*.23,plan=emptyShowPose(def,at);
   const boarding={phase:'boarding',emptyRunEndAt:plan.parkAt,stationOffset:plan.dock,
    emptyBrake:{at,clip:plan.clip,advance:plan.advance},startAt:plan.parkAt+4};
   assert.ok(sample(idle(at)).distanceTo(sample(rideDisplayPose(def,boarding,at).clipTime))<.001,id+' ticket frame');
   assert.ok(sample(rideDisplayPose(def,boarding,plan.parkAt-.00001).clipTime).distanceTo(sample(rideDisplayPose(def,boarding,plan.parkAt).clipTime))<.002,id+' dock frame');
   if(plan.dock!==undefined){
    // The next car lines up with the original paths for boarding and stays
    // under the rider for the entire lap, including the carousel horse bob.
    for(const elapsed of [0,1.4,6.3,17.2,def.duration]){
     const pose=rideDisplayPose(def,{...boarding,phase:'running'},boarding.startAt+elapsed);
     for(const index of def.boarding.boardableSeatIndices){
      const atSeat=getRideSeatPose(def,index,elapsed);
      const candidates=pose.doorIndex!==undefined?[original.seats[pose.doorIndex]]:original.seats;
      const matched=candidates.some(seat=>{
       const p=getRideSeatPose(original,seat.index,pose.clipTime);
       return worldDistance(atSeat.position,p.position)<.002&&new Quaternion().fromArray(atSeat.rotation).angleTo(new Quaternion().fromArray(p.rotation))<.002;
      });
      assert.ok(matched,id+' rider remains aligned at '+elapsed);
     }
    }
   }
  }
 }
 t.diagnostic(JSON.stringify({idleAnchorExcursionMetres:lengths}));
});
test('four actual rides animate with no room state and close every restraint during empty operation',()=>{
 for(const def of Object.values(rides)){
  assert.notEqual(rideDisplayPose(def,null,2).clipTime,rideDisplayPose(def,null,3).clipTime);
  assert.equal(rideDisplayPose(def,null,3).gateOpen,0);
  const t=def.duration+2;assert.equal(rideDisplayPose(def,null,t).gateOpen,1);
  assert.equal(rideDisplayPose(def,null,t).clipTime,def.duration);
 }
});
test('an arriving passenger waits for the current empty run to finish, never teleports a moving train to frame zero',()=>{
 const def=rides.coaster,requestAt=17,park=emptyRideCycle(def,requestAt).parkAt,r={phase:'boarding',emptyRunEndAt:park,startAt:park+12};
 assert.equal(park,90);assert.equal(rideDisplayPose(def,r,18).clipTime,18);
 assert.equal(rideDisplayPose(def,r,park-.01).gateOpen,0);
 assert.equal(rideDisplayPose(def,r,park+1).clipTime,0);
 assert.equal(rideDisplayPose(def,r,park+1).gateOpen,1);
 r.phase='running';assert.equal(rideDisplayPose(def,r,r.startAt+5).clipTime,5);
 r.phase='idle';r.idleSince=200;assert.equal(rideDisplayPose(def,r,201).clipTime,1);
});

test('shorter scenic rides ease from and back to their authored stations with the seats and model aligned',()=>{
  for(const [id,duration] of Object.entries({ferris:33,carousel:28})){
    const original=rides[id],def=withMainParkRidePlayback(id,original);
    assert.equal(def.duration,duration);
    assert.equal(getRideClipElapsed(def,0),0);
    assert.equal(getRideClipElapsed(def,duration),original.duration);
    const at=time=>getRideClipElapsed(def,time);
    assert.ok(at(.2)-at(.1)<(at(11)-at(10))*.01);
    assert.ok(at(11)-at(10)>1);
    assert.ok(at(duration-.1)-at(duration-.2)<(at(11)-at(10))*.01);
    for(const time of [0,.35,5.6,11.3,duration-.15,duration]){
      const display=rideDisplayPose(def,{phase:'running',startAt:100},100+time);
      assert.equal(display.gateOpen,0);
      for(const seat of def.seats){
        const rendered=getRideSeatPose(original,seat.index,display.clipTime);
        const rider=getRideSeatPose(def,seat.index,time);
        assert.ok(worldDistance(rendered.position,rider.position)<.002);
        assert.ok(worldDistance(rendered.eye,rider.eye)<.002);
      }
    }
  }
});

test('pirate swing gains speed and amplitude over several rounds and returns to the same physical station',()=>{
  const original=rides.pirate,def=withMainParkRidePlayback('pirate',original);
  const station=getRideSeatPose(original,0,0),start=getRideSeatPose(def,0,0),end=getRideSeatPose(def,0,def.duration);
  assert.ok(worldDistance(station.position,start.position)<.002);
  assert.deepEqual(start.position,end.position);
  let lastAngle=0,lastDirection=0,turns=0;
  const peakByStage=[0,0,0],speedByStage=[0,0,0];
  for(let i=1;i<=Math.floor(def.duration*20);i++){
    const elapsed=i/20,pose=getRideSeatPose(def,0,elapsed),angle=Math.atan2(pose.up.x,pose.up.y),change=angle-lastAngle;
    const clip=rideDisplayPose(def,{phase:'running',startAt:0},elapsed).clipTime;
    assert.ok(worldDistance(pose.position,getRideSeatPose(original,0,clip).position)<1e-8);
    const stage=elapsed<7.6?0:elapsed>def.duration-6.5?2:1;
    peakByStage[stage]=Math.max(peakByStage[stage],Math.abs(angle));
    speedByStage[stage]=Math.max(speedByStage[stage],Math.abs(change*20));
    if(Math.abs(change)>1e-7){const sign=Math.sign(change);if(lastDirection&&sign!==lastDirection)turns++;lastDirection=sign;}
    lastAngle=angle;
  }
  assert.ok(turns>=12);
  assert.ok(peakByStage[1]>.80&&peakByStage[1]<.86);
  assert.ok(peakByStage[1]>peakByStage[0]*2.5&&peakByStage[1]>peakByStage[2]*2);
  assert.ok(speedByStage[1]>speedByStage[0]*3&&speedByStage[1]>speedByStage[2]*2);
});
