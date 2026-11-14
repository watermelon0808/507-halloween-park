import fs from 'node:fs';
import crypto from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {loadParkCastView} from '../src/world-v1/park-cast-view.js';

const root=new URL('../',import.meta.url),world=JSON.parse(fs.readFileSync(new URL('assets/world-v1/world.json',root)));
const def=world.paradeCast.characters.find(d=>d.id==='jack-skellington');
globalThis.self=globalThis;
globalThis.createImageBitmap=async blob=>{const b=Buffer.from(await blob.arrayBuffer());return{width:b.readUInt32BE(16),height:b.readUInt32BE(20),close(){}};};
const source=fs.readFileSync(new URL('assets/production/world-v1/cast-second-f/second-05/staging/characters.glb',root));
const gltf=await new GLTFLoader().parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.length),'');
const stage={scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),async load(){return gltf;}};
const npc={id:'ride:coaster',role:'ride-ticket',rideId:'coaster',regionId:'common',position:{x:0,y:0,z:0},interactionRadius:4};
const view=await loadParkCastView({stage,world:{paradeCast:{characters:[def]}},npcs:[npc]});await view.loadServices([npc]);
function eyeRays(actor,fromZ){
  const results=[];
  for(const x of[-.101,.101]){
    const ray=new THREE.Raycaster(new THREE.Vector3(x,2.0915,fromZ),new THREE.Vector3(0,0,-Math.sign(fromZ)),0,8);
    const hit=ray.intersectObject(actor.group,true)[0],material=hit&&[hit.object.material].flat()[hit.face.materialIndex??0];
    results.push({x,fromZ,material:material?.name??null,position:hit?.point.toArray()??null,emissive:material?.emissive?.toArray()??null,emissiveIntensity:material?.emissiveIntensity??null,mapPresent:!!material?.map});
  }return results;
}
const actor=view.createServiceActor(npc);actor.group.visible=true;actor.update(1/60,{time:0});
const defaultState={yaw:actor.group.rotation.y,negativeZViewer:eyeRays(actor,-3),positiveZViewer:eyeRays(actor,3)};
let time=0;for(let i=0;i<120;i++){time+=1/60;actor.update(1/60,{time,conversing:true,playerPosition:{x:0,y:0,z:-4}});}
const converseState={yaw:actor.group.rotation.y,negativeZViewer:eyeRays(actor,-3),positiveZViewer:eyeRays(actor,3)};
const report={scope:'Actual F GLB and existing G1 service-actor update on CPU. No lighting/render or screenshot equivalence is claimed.',id:def.id,assetId:def.assetId,runtimeSha256:crypto.createHash('sha256').update(source).digest('hex'),declaredForwardAxis:def.art.forwardAxis,nativeGeometry:'Blender +N is game -Z after glTF Y-up export; eye lenses lie on negative game Z.',defaultState,converseState,sourceLocations:{defaultYaw:'src/world-v1/park-cast-view.js:11',targetYaw:'src/world-v1/park-cast-view.js:13',targetFormula:'atan2(actor.x-player.x,actor.z-player.z)',overwrite:'src/world-v1/named-npc-art.js:140 writes the supplied yaw once after mixer.update; native clips do not control group yaw.',caller:'src/world-v1/client.js:336 passes predicted.position with wave/conversing each posed tick.'},conclusion:'Default PI presents the rear of the skull to a negative-Z viewer; 120 actual conversational updates turn the same actor to zero yaw and reveal dark eye geometry. This does not rule out global lighting/bloom overexposure.'};
fs.writeFileSync(new URL('output/H-jack-facing-diagnosis.json',root),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({defaultYaw:defaultState.yaw,converseYaw:converseState.yaw,defaultNegativeMaterials:defaultState.negativeZViewer.map(r=>r.material),converseNegativeMaterials:converseState.negativeZViewer.map(r=>r.material)}));actor.dispose();view.dispose();
