import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {AnimationMixer, Group, Quaternion, Texture, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {createWorldV1Server} from '../../world-v1-server.mjs';
import {getRideSeatPose} from '../../src/world-v1/game-rules.js';
import {MAIN_PARK_RIDE_OFFSETS, ridePlacementTransform} from '../../src/world-v1/main-park-layout.js';
import {rideDisplayPose} from '../../src/world-v1/ride-display.js';
import {westRideFixturePosition} from '../../src/world-v1/west-ride-scale-v5.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = path.join(root,'output/main-park-v5/ride-scale-review');
const prefix = {carousel:'W1_rotor-carousel__', pirate:'W1_swing-pirate__', drop:'Park_drop-static_'};
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
function decode(bytes) {
  const n=bytes.readUInt32LE(12),doc=JSON.parse(bytes.subarray(20,20+n)),bin=bytes.subarray(28+n);
  const views=doc.bufferViews.map(view=>{
    const e=view.extensions?.EXT_meshopt_compression;
    if(!e)return bin.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);
    const dst=new Uint8Array(e.count*e.byteStride);
    MeshoptDecoder.decodeGltfBuffer(dst,e.count,e.byteStride,bin.subarray(e.byteOffset,e.byteOffset+e.byteLength),e.mode,e.filter);
    return Buffer.from(dst);
  });
  return {doc,views};
}
const v=new Vector3(),q=new Quaternion(),up=new Vector3();
const vec=p=>new Vector3(p.x,p.y,p.z);
await MeshoptDecoder.ready;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register(()=>({name:'RIDE_NUMERICAL_QA',loadTexture:()=>Promise.resolve(new Texture())}));
const app=await createWorldV1Server({port:0,host:'127.0.0.1',parkScope:'main'});
try {
  const origin='http://127.0.0.1:'+app.port;
  const data=await (await fetch(origin+'/api/world')).json();
  const results={};
  for(const id of Object.keys(prefix)){
    const def=data.rideDefs[id];
    const asset=data.world.assets.find(a=>a.id==='ride-'+id);
    assert.equal(asset.url,'/assets/world-v1/ride-scale-v5/'+id+'.glb');
    const bytes=Buffer.from(await(await fetch(origin+asset.url)).arrayBuffer());
    assert.equal(hash(bytes),asset.sha256);
    assert.deepEqual(bytes,gunzipSync(fs.readFileSync(path.join(root,asset.url.slice(1)+'.gz'))));
    const base=decode(fs.readFileSync(path.join(root,'assets/world-v1/rides/'+id+'.glb')));
    const current=decode(bytes);
    const {doc,views}=current;
    assert.equal(doc.scenes[doc.scene??0].extras.rideScaleV5,true);
    assert.deepEqual(doc.nodes,base.doc.nodes);assert.deepEqual(doc.animations,base.doc.animations);
    let imagesChecked=0, protectedMeshes=0, changedMeshes=0, sampledVertices=0;
    const changedViews=new Set();
    for(const [i,image] of doc.images.entries()){
      const before=base.views[base.doc.images[i].bufferView];
      const actual=image.uri?Buffer.from(await(await fetch(new URL(image.uri,origin+asset.url))).arrayBuffer()):views[image.bufferView];
      assert.equal(hash(before),hash(actual));imagesChecked++;
    }
    for(const node of doc.nodes.filter(n=>n.mesh!==undefined)){
      const structural=node.name.startsWith(prefix[id]);
      if(!structural)protectedMeshes++;
      let changed=false;
      for(const p of doc.meshes[node.mesh].primitives){
        const a=doc.accessors[p.attributes.POSITION],position=views[a.bufferView],before=base.views[a.bufferView];
        const stride=doc.bufferViews[a.bufferView].byteStride??12;
        if(!structural){assert.deepEqual(before,position);continue;}
        changedViews.add(a.bufferView);changedViews.add(doc.accessors[p.attributes.NORMAL].bufferView);
        for(let j=0;j<a.count;j++){
          const at=(a.byteOffset??0)+j*stride;
          const old=[0,4,8].map(k=>before.readFloatLE(at+k));
          const next=[0,4,8].map(k=>position.readFloatLE(at+k));
          const expected=westRideFixturePosition(id,old);
          assert.ok(Math.hypot(...expected.map((x,i)=>next[i]-x))<.00001,id+' geometry-to-light profile');
          if(old.some((x,i)=>x!==next[i]))changed=true;
          sampledVertices++;
        }
      }
      if(changed)changedMeshes++;
    }
    if(id==='drop')changedViews.add(doc.accessors[doc.animations[0].samplers[0].output].bufferView);
    const imageViews=new Set(base.doc.images.map(i=>i.bufferView));
    for(let i=0;i<views.length;i++)if(!changedViews.has(i)&&!imageViews.has(i))assert.deepEqual(base.views[i],views[i],id+' untouched buffer '+i);
    const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
    const group=new Group(),place=ridePlacementTransform(MAIN_PARK_RIDE_OFFSETS[id]);
    group.position.set(place.x,place.y,place.z);group.scale.setScalar(place.scale);group.add(gltf.scene);
    const mixer=new AnimationMixer(gltf.scene);
    for(const clip of gltf.animations)mixer.clipAction(clip).play();
    const setTime=time=>{mixer.setTime(time);group.updateMatrixWorld(true);};
    setTime(0);
    const carriage=id==='drop'?gltf.scene.getObjectByName('Park_drop-carriage'):null;
    const carriageY=carriage?.getWorldPosition(v).y;
    let maxSeatEyeError=0,closedError=0,checks=0,carriageRise=0,idleExcursion=0;
    const reference=carriage??gltf.scene.getObjectByName(def.seats[0].id);
    const idle=t=>rideDisplayPose(def,{phase:'idle',idleSince:0},t).clipTime;
    setTime(idle(0));const rest=reference.getWorldPosition(new Vector3());
    for(let n=1;n<=75;n++){setTime(idle(n/15));idleExcursion=Math.max(idleExcursion,rest.distanceTo(reference.getWorldPosition(v)));}
    assert.ok(idleExcursion>1,id+' empty motion');
    const steps=Math.ceil(def.duration*30);
    for(let frame=0;frame<=steps;frame++){
      const time=def.duration*frame/steps;
      const state={phase:'running',startAt:100};
      setTime(rideDisplayPose(def,state,100+time).clipTime);
      for(const seat of def.seats){
        const modelEye=new Vector3(),pose=getRideSeatPose(def,seat.index,time);
        if(carriage){
          const y=carriage.getWorldPosition(v).y-carriageY;
          carriageRise=Math.max(carriageRise,y);
          modelEye.copy(vec(seat.samples[0].eye));modelEye.y+=y;
        }else{
          const anchor=gltf.scene.getObjectByName(seat.id);
          anchor.getWorldPosition(modelEye);
          const offset=vec(seat.samples[0].eye).sub(vec(seat.samples[0].position)).length();
          up.set(0,1,0).applyQuaternion(anchor.getWorldQuaternion(q));modelEye.addScaledVector(up,offset);
        }
        maxSeatEyeError=Math.max(maxSeatEyeError,modelEye.distanceTo(vec(pose.eye)));checks++;
      }
    }
    for(const seat of def.seats){
      const from=getRideSeatPose(def,seat.index,0),to=getRideSeatPose(def,seat.index,def.duration);
      closedError=Math.max(closedError,vec(from.position).distanceTo(vec(to.position)));
    }
    assert.ok(maxSeatEyeError<.018,id+' seat/vehicle error '+maxSeatEyeError);
    assert.ok(closedError<.002,id+' return to station '+closedError);
    if(carriage)assert.ok(Math.abs(carriageRise-36.22912)<.004,'drop travel');
    for(const index of def.boarding.boardableSeatIndices){
      assert.ok(def.boarding.paths[index].length>=3);
      assert.ok((def.boarding.exitPaths?.[index]??def.boarding.exitPath).length>=3);
    }
    results[id]={url:asset.url,bytes:bytes.length,sha256:asset.sha256,imagesChecked,protectedMeshes,changedMeshes,
      deformerVerticesChecked:sampledVertices,seats:def.seats.length,boardable:def.boarding.boardableSeatIndices,
      eyeComparisons:checks,maxSeatEyeErrorM:maxSeatEyeError,returnToStationErrorM:closedError,idleExcursionM:idleExcursion,...carriage&&{carriageTravelM:carriageRise}};
  }
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'west-runtime-checks.json'),JSON.stringify({source:'Isolated main-scope world-v1 authority and installed Three.js GLTFLoader, 30 Hz clip samples',results},null,2)+'\n');
  console.log(results);
}finally{
  await app.close();
}
