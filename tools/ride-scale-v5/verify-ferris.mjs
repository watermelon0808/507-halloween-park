import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {AnimationMixer,Group,Raycaster,Texture,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createWorldV1Server} from '../../world-v1-server.mjs';
import {getRideSeatPose,getWorldSurface,resolveWorldStep} from '../../src/world-v1/game-rules.js';
import {MAIN_PARK_RIDE_OFFSETS,ridePlacementTransform} from '../../src/world-v1/main-park-layout.js';
import {rideDisplayPose} from '../../src/world-v1/ride-display.js';
import {createMainParkRideLighting} from '../../src/world-v1/main-park-ride-lights.js';
import {getPassengerVehicle} from '../../src/world-v1/ride-scale-v5.js';

const file=rel=>new URL('../../'+rel,import.meta.url);
const sha=b=>createHash('sha256').update(b).digest('hex');
const app=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',walletDb:':memory:'});
try {
  const origin='http://127.0.0.1:'+app.port;
  const data=await fetch(origin+'/api/world').then(r=>r.json());
  const def=data.rideDefs.ferris,entry=data.assets.find(e=>e.id==='ride-ferris');
  assert.equal(entry.url,'/assets/world-v1/ride-scale-v5/ferris.glb');
  const bytes=Buffer.from(await (await fetch(origin+entry.url)).arrayBuffer());
  assert.equal(sha(bytes),entry.sha256);
  assert.deepEqual(gunzipSync(readFileSync(file(entry.url.slice(1)+'.gz'))),bytes);
  const loader=new GLTFLoader();
  loader.register(()=>({name:'CPU_RIDE_TRANSFORMS',loadTexture:()=>Promise.resolve(new Texture())}));
  const model=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const transform=ridePlacementTransform(MAIN_PARK_RIDE_OFFSETS.ferris),root=new Group();
  root.scale.setScalar(transform.scale);root.position.set(transform.x,transform.y,transform.z);root.add(model.scene);
  const nodes=model.scene,arm=new AnimationMixer(nodes);
  for(const clip of model.animations) arm.clipAction(clip).play();
  const tools=createMainParkRideLighting();
  tools.install('ride-ferris',nodes);
  assert.deepEqual(tools.stats()[0],{id:'ride-ferris',accents:3,fixtures:96,pooledSources:0});
  const anchors=def.seats.map(({id})=>nodes.getObjectByName(id)).filter(Boolean);
  assert.equal(anchors.length,8);
  const packs=new Map([['ferris',{gltf:model}]]);
  const base=vec=>new Vector3(vec.x,vec.y,vec.z);
  function sample(clip){arm.setTime(clip);root.updateMatrixWorld(true);}
  sample(0);
  const geometry=nodes.getObjectByName('W1_rotor__E2_iron').geometry;
  const a=geometry.attributes.position;
  let r=0;
  for(let i=0;i<a.count;i++)r=Math.max(r,Math.hypot(a.getX(i),a.getY(i)));
  const diameter=r*2*transform.scale;
  assert.ok(Math.abs(diameter-87.04)<.01);
  let maxEye=0,maxFoot=0,maxSecondHip=0,angles=0,samples=0,cushionRays=0;
  const p=new Vector3(),direction=new Vector3(),quat=anchors[0].quaternion.clone();
  for(let dockIndex=0;dockIndex<8;dockIndex++){
    const offset=dockIndex*5.25;
    const state={phase:'running',startAt:100,stationOffset:offset};
    const cabin=getPassengerVehicle(packs,{id:'ferris',seatIndex:0},state);
    assert.equal(cabin.name,'cabin_pivot-ferris-'+String(dockIndex).padStart(2,'0'));
    assert.equal(getPassengerVehicle(packs,{id:'ferris',seatIndex:8},state),cabin);
    sample(rideDisplayPose(def,state,100).clipTime);
    const hip=anchors[dockIndex].getWorldPosition(new Vector3());
    const right=hip.clone().add(new Vector3(1.12,0,0));
    const rightLocal=cabin.worldToLocal(right.clone());
    const cushions=[];
    cabin.traverse(node=>{if(node.isMesh&&node.name.includes('cloth'))cushions.push(node);});
    for(const center of [hip,right])for(const dx of [-.18,0,.18])for(const dz of [-.1,0,.1]){
      const ray=new Raycaster(center.clone().add(new Vector3(dx,.15,dz)),new Vector3(0,-1,0),0,.22);
      const hits=ray.intersectObjects(cushions,false);
      assert.ok(hits.length,'seat width or depth falls off the upholstered bench');
      assert.ok(Math.abs(center.y-hits[0].point.y)<.05);
      cushionRays++;
    }
    for(let tick=0;tick<=def.duration*60;tick++){
      const elapsed=tick/60;
      const pose=rideDisplayPose(def,state,100+elapsed);
      sample(pose.clipTime);
      const physical=anchors[pose.doorIndex??0];
      physical.getWorldQuaternion(quat);
      direction.set(0,1,0).applyQuaternion(quat);
      physical.getWorldPosition(p);
      const frame=getRideSeatPose(def,0,elapsed);
      const second=getRideSeatPose(def,8,elapsed);
      const secondHip=base(second.foot).addScaledVector(base(second.up),.94);
      maxSecondHip=Math.max(maxSecondHip,cabin.localToWorld(rightLocal.clone()).distanceTo(secondHip));
      assert.ok(Math.abs(base(second.foot).distanceTo(base(frame.foot))-1.12)<1e-5);
      const foot=p.clone().addScaledVector(direction,-.94),eye=p.clone().addScaledVector(direction,.67);
      maxFoot=Math.max(maxFoot,foot.distanceTo(base(frame.foot)));
      maxEye=Math.max(maxEye,eye.distanceTo(base(frame.eye)));
      angles=Math.max(angles,Math.acos(Math.min(1,direction.dot(base(frame.up)))));
      samples++;
    }
  }
  assert.ok(maxEye<.003&&maxFoot<.003&&maxSecondHip<.003&&angles<.0001,JSON.stringify({maxEye,maxFoot,maxSecondHip,angles}));
  sample(0);
  const hub=nodes.getObjectByName('rotor').getWorldPosition(new Vector3());
  const seat=anchors[0].getWorldPosition(new Vector3());
  const cabin=getPassengerVehicle(packs,{id:'ferris',seatIndex:0},{stationOffset:0});
  const opaque=[];
  cabin.traverse(n=>{if(n.isMesh&&!n.name.includes('glass'))opaque.push(n);});
  const eye=seat.clone().add(new Vector3(0,.67,0));
  const rays=new Raycaster(eye,new Vector3(0,0,1),.01,5);
  let clearSightlines=0;
  for(const yaw of [-.12,0,.12])for(const pitch of [-.15,0,.15]){
    rays.ray.direction.set(Math.sin(yaw),Math.sin(pitch),Math.cos(yaw)).normalize();
    assert.equal(rays.intersectObjects(opaque,false).length,0,'opaque fitting in front of seated eye');
    clearSightlines++;
  }
  const route=def.boarding,deck=def.walkSurfaces.find(row=>row.id==='Ferris_loading_platform');
  const floorHeight=deck.gameVertices[0][1];
  assert.ok(Math.abs(floorHeight-12.58)<1e-4);
  assert.equal(route.path.length,18);assert.deepEqual(route.boardableSeatIndices,[0,8]);
  assert.deepEqual(route.exitPaths[0].at(-1),route.exit);
  assert.deepEqual(route.paths[8].slice(0,-1),route.path);
  assert.deepEqual(route.exitPaths[8].slice(1),route.exitPath);
  assert.deepEqual(route.exitPaths[8][0],route.paths[8].at(-1));
  assert.ok(Math.abs(base(route.paths[8].at(-1)).x-seat.x-1.12)<.001);
  const environment={colliders:data.worldColliders,walkSurfaces:data.walkSurfaces};
  const landing=route.path[1], landingIndex=route.exitPath.findIndex(p=>base(p).distanceTo(base(landing))<1e-6);
  assert.ok(landingIndex>=13&&landingIndex<route.exitPath.length-2);
  const ticketHost=data.npcs.find(n=>n.id==='ride:ferris');
  const exitToHost=base(route.exit).distanceTo(base(ticketHost.position));
  assert.ok(exitToHost>2,'disembarking on top of the ticket host');
  let aisleClearChecks=0,largestGradeError=0;
  let prior=base(landing);
  for(let k=landingIndex+1;k<route.exitPath.length;k++){
    const start=base(route.exitPath[k-1]),end=base(route.exitPath[k]),steps=Math.ceil(start.distanceTo(end)/.2);
    for(let i=1;i<=steps;i++){
      const target=start.clone().lerp(end,i/steps);
      const motion=resolveWorldStep(prior,target,environment);
      assert.equal(motion.blocked,false,'blocked exit aisle at '+ target.toArray() +' by '+motion.reason);
      largestGradeError=Math.max(largestGradeError,Math.abs(motion.position.y-target.y));
      prior=base(motion.position);aisleClearChecks++;
    }
  }
  assert.ok(largestGradeError<.23,'exit path departs from walkable ground: '+largestGradeError);
  assert.ok(prior.distanceTo(base(route.exit))<.015);
  assert.equal(getWorldSurface(route.exit,environment).height,route.exit.y);
  const report={asset:entry,diameterMetres:diameter,armClips:model.animations.length,gondolas:anchors.length,
    occupiedCycleSeconds:def.duration,stationIndicesTested:8,framesTested:samples,sampleHz:60,
    maxHipDerivedEyeErrorMetres:maxEye,maxFootErrorMetres:maxFoot,maxCabinTiltRadians:angles,
    sharedBenchSeparationMetres:1.12,cushionRays,maxSecondHipErrorMetres:maxSecondHip,
    physicalAxleWorldXYZ:hub.toArray(),stationHipWorldXYZ:seat.toArray(),fixedPlatformY:floorHeight,
    approachWaypoints:route.path.length,boardingStairs:def.walkSurfaces.filter(v=>v.id.includes('boarding_steps')).length,
    unobstructedCabinWindowSightlines:clearSightlines,accessibleSeatIndices:route.boardableSeatIndices,
    exitAislePhysicsChecks:aisleClearChecks,maxAisleGroundErrorMetres:largestGradeError,exitToTicketHostMetres:exitToHost,exitWorldXYZ:route.exit,
    readFromServer:entry.url,lighting:tools.stats()[0]};
  writeFileSync(file('output/main-park-v5/ride-scale-review/ferris-runtime-checks.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report));tools.dispose();
}finally{await app.close();}
