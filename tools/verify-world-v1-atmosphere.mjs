import fs from 'node:fs';
import crypto from 'node:crypto';
import {WORLD_V1_DATA as D} from '../src/world-v1/terrain-data.js';
import {getRoadSamples,getRoadHeightAt} from '../src/world-v1/terrain-rules.js';

const errors=[],assets=[],colliders=[];
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
for(const id of ['festival','icons']){
 const layout=read(`assets/world-v1/${id}/layout.json`),bytes=fs.readFileSync(`assets/world-v1/${id}.glb`);
 if(bytes.readUInt32LE(0)!==0x46546c67)throw new Error('Not GLB: '+id);
 const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12))),names=new Set(gltf.nodes.map(n=>n.name));
 for(const name of [...(layout.nightNodes||[]),...(layout.animations||[]).flatMap(a=>[a.node,...(a.wingNodes||[]).map(w=>w.node)])])if(!names.has(name))errors.push({kind:'missing-animation-node',id,name});
 for(const c of layout.colliders||[]){const b=c.gameBounds||c;if(!['minX','minY','minZ','maxX','maxY','maxZ'].every(k=>Number.isFinite(b[k])))errors.push({kind:'invalid-collider',id,collider:c.id});colliders.push({...b,id:c.id||id});}
 for(const l of layout.lightMarkers||[])if(!(l.game||[]).every(Number.isFinite)||!Number.isFinite(l.candela))errors.push({kind:'invalid-light',id,light:l.id});
 const primitives=gltf.meshes.flatMap(m=>m.primitives),uv=primitives.filter(p=>p.attributes.TEXCOORD_0!==undefined).length;
 if(uv!==primitives.length)errors.push({kind:'unwrapped-primitive',id,uv,primitives:primitives.length});
 if(!gltf.textures?.length)errors.push({kind:'missing-real-textures',id});
 if(layout.runtimeSha256&&layout.runtimeSha256!==sha(bytes))errors.push({kind:'stale-runtime-hash',id});
 if(layout.source&&layout.sourceSha256&&sha(fs.readFileSync(layout.source))!==layout.sourceSha256)errors.push({kind:'stale-source-hash',id});
 assets.push({id,bytes:bytes.length,sha256:sha(bytes),nodes:gltf.nodes.length,meshes:gltf.meshes.length,primitives:primitives.length,uvPrimitives:uv,textures:gltf.textures?.length||0,animatedRoots:layout.animations?.length||0,nightRoots:layout.nightNodes?.length||0,colliders:layout.colliders?.length||0});
}
const hit=(p,b)=>p.x>b.minX-.35&&p.x<b.maxX+.35&&p.z>b.minZ-.35&&p.z<b.maxZ+.35&&p.y<b.maxY-.015&&p.y+1.8>b.minY+.015;
let roadSamples=0,pathSamples=0,markers=0;
for(const road of D.roads){
 const points=getRoadSamples(road.id,1);
 for(let i=0;i<points.length;i++){
  const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],len=Math.hypot(b.x-a.x,b.z-a.z)||1,dx=(b.x-a.x)/len,dz=(b.z-a.z)/len;
  for(const lane of [0,-.5,.5,-1,1]){
   const p={x:points[i].x-dz*lane*(road.width/2-.35),y:points[i].y,z:points[i].z+dx*lane*(road.width/2-.35)};p.y=getRoadHeightAt(road.id,p.x,p.z);roadSamples++;
   for(const c of colliders)if(hit(p,c))errors.push({kind:'new-solid-blocks-public-road',road:road.id,lane,point:p,collider:c.id});
  }
 }
}
const rides=read('assets/world-v1/rides/layout.json');
for(const [id,ride]of Object.entries(rides.rides))for(const [seat,path]of Object.entries(ride.boarding.paths))for(let i=1;i<path.length;i++){
 const a=path[i-1],b=path[i],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/.3));
 for(let j=0;j<=n;j++){const t=j/n,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};pathSamples++;for(const c of colliders)if(hit(p,c))errors.push({kind:'new-solid-blocks-boarding',ride:id,seat,point:p,collider:c.id});}
}
for(const region of ['common','sky','forest','ocean','underground','academy','ancient','anime']){
 const layout=read(`assets/production/world-v1/regions/${region}/layout.json`);
 for(const m of layout.markers.filter(m=>['arrival','npc','core-play','building-entrance','ticket','exit'].includes(m.role))){const p={x:m.game[0],y:m.game[1],z:m.game[2]};markers++;for(const c of colliders)if(hit(p,c))errors.push({kind:'new-solid-blocks-marker',region,marker:m.id,collider:c.id});}
}
const icons=read('assets/world-v1/icons/layout.json');
const iconRegions=new Set((icons.landmarks||[]).map(l=>l.region));
for(const region of ['common','sky','forest','ocean','underground','academy','ancient','anime'])if(!iconRegions.has(region))errors.push({kind:'missing-regional-icon',region});
const report={time:new Date().toISOString(),passed:errors.length===0,scope:'New Blender scene assets, named animation pivots, UV/maps, solid clearance across public road lanes, original ride boarding paths and markers. Not visual approval or 20-device performance.',assets,roadSamples,boardingSamples:pathSamples,markers,errors};
fs.writeFileSync('output/world-v1-atmosphere-asset-verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({...report,errors:errors.slice(0,20)},null,2));if(errors.length)process.exitCode=1;
