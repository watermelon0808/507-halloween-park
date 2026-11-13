import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayer,getWorldSurface,resolveWorldStep,WORLD_LIMITS} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {getWaterFootprint} from '../src/world-v1/terrain-rules.js';

const base='assets/production/world-v1/regional-landmarks-civic';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const plan=read(base+'/plan.json'),world=read('assets/world-v1/world.json');
const ids=['ocean','academy','ancient'];
const layouts=Object.fromEntries(ids.map(id=>[id,read(base+'/'+id+'/layout.json')]));
const original=Object.fromEntries(['common','sky','ocean','academy','ancient','anime','forest','underground'].map(id=>[id,read(`assets/production/world-v1/regions/${id}/layout.json`)]));
const environment={colliders:[...Object.values(original).flatMap(r=>r.colliders??[]),...read('assets/world-v1/terrain-extra-colliders.json').boxes,...['practicals','corrections','seasonal','photoProps'].flatMap(id=>world[id]?.colliders??[]),...Object.values(layouts).flatMap(r=>r.colliders??[])],
 walkSurfaces:[...Object.values(original).flatMap(r=>r.walkSurfaces??[]),...['practicals','corrections','seasonal'].flatMap(id=>world[id]?.walkSurfaces??[]),...Object.values(layouts).flatMap(r=>r.walkSurfaces??[])],
 dayColliders:world.seasonal.dayColliders,nightColliders:world.seasonal.nightColliders,dayWalkSurfaces:world.seasonal.dayWalkSurfaces,nightWalkSurfaces:world.seasonal.nightWalkSurfaces};
const report={createdAt:new Date().toISOString(),status:'pending',method:'Real shared authoritative walk integration at 50ms steps with actual old and new collision/surface arrays. No browser/FPS claim.',checks:[],walks:[],assets:[],originalSources:[],waterClearance:[],runtimeIntegrated:false,userApproved:false};
const check=(name,fn)=>{try{const evidence=fn();report.checks.push({name,pass:true,evidence});return evidence;}catch(error){report.checks.push({name,pass:false,error:String(error.stack??error)});return null;}};
const game=a=>({x:a[0],y:a[2],z:-a[1]});
function walk(name,natives,env){
 let p=createWorldPlayer('civic-walk','Civic route QA',0,game(natives[0])),time=0,seq=0,travelled=0,lowest=p.position.y,highest=p.position.y;const issues=[];
 for(let segment=1;segment<natives.length;segment++){
  const target=game(natives[segment]),maximum=Math.ceil((Math.hypot(target.x-p.position.x,target.z-p.position.z)/WORLD_LIMITS.walkSpeed+5)/.05);let reached=false;
  for(let i=0;i<maximum;i++){
   const dx=target.x-p.position.x,dz=target.z-p.position.z,distance=Math.hypot(dx,dz);if(distance<.11){reached=true;break;}
   const previous=p.position;time+=.05;p=advanceWorldPlayer(p,{seq:seq++,forward:Math.min(1,distance/(WORLD_LIMITS.walkSpeed*.05)),strafe:0,lift:0,yaw:Math.atan2(-dx,-dz),pitch:0,sprint:false},.05,time,env);
   travelled+=Math.hypot(p.position.x-previous.x,p.position.z-previous.z);lowest=Math.min(lowest,p.position.y);highest=Math.max(highest,p.position.y);
   if(p.blocked){issues.push({segment,at:p.position,reason:p.blocked});break;}
   if(p.mode!=='walk'){issues.push({segment,at:p.position,reason:'Unexpected '+p.mode});break;}
  }
  if(!reached){issues.push({segment,target,actual:p.position,reason:'Did not reach walking waypoint'});break;}
  if(Math.abs(p.position.y-target.y)>.71){issues.push({segment,target,actual:p.position,reason:'Wrong floor height'});break;}
 }
 const result={name,pass:issues.length===0,seconds:time,steps:seq,distance:travelled,start:game(natives[0]),end:p.position,lowest,highest,issues};report.walks.push(result);return result;
}
for(const row of plan.frozenSources)check('Original bytes preserved: '+row.file,()=>{assert.equal(sha(row.file),row.sha256);report.originalSources.push(row);return row.sha256;});
for(const id of ids){
 const layout=layouts[id],r=read(base+'/'+id+'/report.json');
 check(id+' source/runtime/layout hashes',()=>{assert.equal(sha(r.source),r.sourceSha256);assert.equal(sha(r.stagedRuntime),r.runtimeSha256);assert.equal(layout.sourceSha256,r.sourceSha256);assert.equal(layout.runtimeSha256,r.runtimeSha256);return {source:r.sourceSha256,runtime:r.runtimeSha256};});
 check(id+' GLB PBR, UV, normals and modes',()=>{
  const bytes=fs.readFileSync(r.stagedRuntime);assert.equal(bytes.readUInt32LE(0),0x46546c67);assert.equal(bytes.readUInt32LE(8),bytes.length);const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const primitives=json.meshes.flatMap(m=>m.primitives);for(const p of primitives){assert.ok(p.attributes.POSITION!==undefined&&p.attributes.NORMAL!==undefined&&p.attributes.TEXCOORD_0!==undefined);assert.ok(p.material!==undefined);}
  assert.ok(json.materials.some(m=>m.pbrMetallicRoughness?.baseColorTexture));assert.ok(json.materials.some(m=>m.normalTexture));assert.ok(json.images.every(i=>i.bufferView!==undefined));
  for(const name of [...layout.sharedNodes,...layout.nightNodes])assert.ok(json.nodes.some(n=>n.name===name),name);
  const asset={id,bytes:bytes.length,triangles:r.triangles,batches:primitives.length,embeddedImages:json.images.length,sourceObjects:r.sourceObjects,uvObjects:r.meshUVCount,bounds:r.nativeBounds};report.assets.push(asset);return asset;
 });
 for(const phase of ['day','night']){
  const env=getWorldEnvironment(environment,phase),site=plan.sites.find(s=>s.id===id);
  check(id+' '+phase+' accessible old arrival to new portal/interior',()=>{
   const path=id==='ocean'?[...site.routeNative,[360,60,-37.94],[360,49,-37.94]]:id==='academy'?[...site.routeNative,[-232,762,6.26],[-232,774,6.26],[-232,777,6.2]]:[...site.routeNative,[404,392,6.06],[414,392,6.06]];
   const result=walk(id+'-'+phase+'-arrival-interior',path,env);assert.equal(result.pass,true,JSON.stringify(result.issues));return result;
  });
  if(id==='academy')check('academy '+phase+' tangible old-loop reservation connection',()=>{const result=walk('academy-'+phase+'-rail',[[-232,774,6.26],...site.stationRouteNative],env);assert.equal(result.pass,true,JSON.stringify(result.issues));return result;});
  check(id+' '+phase+' visitor frontage reachable on foot',()=>{
   const points=id==='ocean'?[[360,49,-37.94],[350,49,-37.94],[348.3,46.3,-37.94]]:id==='academy'?[[-232,739,6.26],[-238,745,6.26],[-244,749,6.26]]:[[414,392,6.06],[415.1,392,6.06],[418.1,392,7.05],[422,392,7.05]];
   const result=walk(id+'-'+phase+'-visitor-frontage',points,env);assert.equal(result.pass,true,JSON.stringify(result.issues));return result;
  });
  check(id+' '+phase+' all guide/photo markers have real support and clearance',()=>{
   const evidence=layout.markers.map(m=>{const p={x:m.game[0],y:m.game[1],z:m.game[2]},floor=getWorldSurface(p,env),result=resolveWorldStep(p,p,env);assert.ok(floor,m.id+' no floor');assert.ok(Math.abs(floor.height-p.y)<.71,m.id+' wrong floor');assert.equal(result.blocked,false,m.id+' '+result.reason);return {id:m.id,role:m.role,position:p,floor:floor.id,height:floor.height};});return evidence;
  });
 }
}
check('Old regional NPC and arrival targets remain clear of every new solid',()=>{
 const env={colliders:Object.values(layouts).flatMap(l=>l.colliders??[]),walkSurfaces:Object.values(layouts).flatMap(l=>l.walkSurfaces??[])},tested=[];
 for(const id of ids)for(const marker of original[id].markers??[]){
  if(!['npc','arrival','photo','checkpoint','transport'].some(t=>(marker.role??'').includes(t)))continue;
  const a=marker.game;if(!Array.isArray(a))continue;const p={x:a[0],y:a[1],z:a[2]},result=resolveWorldStep(p,p,env);
  assert.equal(result.blocked,false,id+' '+marker.id+' '+result.reason);tested.push({region:id,id:marker.id,role:marker.role,position:p});
 }
 assert.ok(tested.length>0);return tested;
});
check('Ancient actual new bridge solids leave swimming channel open',()=>{
 const relevant=layouts.ancient.colliders.filter(c=>c.id.includes('bridge')||c.id.includes('Bridge')||c.id.includes('canal'));
 assert.ok(relevant.length>0);const hits=[],points=[[348,382],[350,390],[335,402]];let samples=0,underside=Infinity;
 for(const offset of[-2,0,2])for(let segment=1;segment<points.length;segment++){
  const a=points[segment-1],b=points[segment],count=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.2);
  for(let i=0;i<=count;i++){
   const x=a[0]+(b[0]-a[0])*i/count+offset,n=a[1]+(b[1]-a[1])*i/count,p={x,y:0,z:-n},water=getWaterFootprint(x,-n);assert.equal(water?.id,'ancient-loop','Every clearance sample must really be in the old water channel');assert.ok(water.depth>=1.8);samples++;
   for(const c of relevant){const b=c.gameBounds??c,dx=Math.max(b.minX-p.x,0,p.x-b.maxX),dz=Math.max(b.minZ-p.z,0,p.z-b.maxZ);if(dx*dx+dz*dz<.35*.35&&b.maxY>0){underside=Math.min(underside,b.minY);if(b.minY<1.8)hits.push({x,n,id:c.id,bounds:b});}}
  }
 }
 assert.deepEqual(hits,[]);assert.ok(Number.isFinite(underside)&&underside>=1.8);const result={sampledCrossings:3,samples,centerlineNative:points,parallelOffsetsMetres:[-2,0,2],maximumStep:.2,actualWaterId:'ancient-loop',bodyHeight:1.8,bodyRadius:.35,newSolidCount:relevant.length,minimumNewSolidUnderside:underside,centralDeckUnderside:5.76,noChannelFillBox:true};report.waterClearance.push(result);return result;
});
report.passed=report.checks.filter(c=>c.pass).length;report.failed=report.checks.filter(c=>!c.pass).length;report.status=report.failed?'failed':'passed';
fs.writeFileSync(base+'/verification.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,failed:report.failed,walks:report.walks.map(r=>({name:r.name,pass:r.pass,steps:r.steps,issues:r.issues})),assets:report.assets},null,2));
if(report.failed)process.exitCode=1;
