import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Matrix4,Quaternion,Vector3} from 'three';
import {getWorldSurface,resolveWorldStep,getWorldCollidersInBounds} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
const OUT='assets/production/world-v1/streetscape-f',json=f=>JSON.parse(fs.readFileSync(f)),sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const plan=json(OUT+'/plan.json'),index=json(OUT+'/index.json'),layouts=index.packs.map(p=>json(p.layout));
const api=await fetch('http://127.0.0.1:8790/api/world').then(r=>r.json());
const base={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
const added={colliders:layouts.flatMap(l=>l.colliders),walkSurfaces:[]};
const combined={...base,colliders:[...base.colliders,...added.colliders]};
const report={createdAt:new Date().toISOString(),method:'Inspect actual exported GLB and source hashes; sample authoritative current whole-world collision plus new furniture. Baseline blockers recorded separately from new regressions. Not a browser FPS or art acceptance test.',checks:[],assets:[],corridors:[],runtimeIntegrated:false,userApproved:false};
function check(name,fn){try{const evidence=fn();report.checks.push({name,pass:true,evidence});return evidence;}catch(e){report.checks.push({name,pass:false,error:e.message});}}
for(const file of plan.frozen)check('Frozen '+file.file,()=>{assert.equal(sha(file.file),file.sha256);return file.sha256;});
for(const l of layouts){
 check(l.id+' hashes',()=>{assert.equal(sha(l.source),l.sourceSha256);assert.equal(sha(l.runtime),l.runtimeSha256);return {source:l.sourceSha256,runtime:l.runtimeSha256};});
 check(l.id+' actual geometry, PBR, vertex AO and phase nodes',()=>{
  const raw=fs.readFileSync(l.runtime),len=raw.readUInt32LE(12),g=JSON.parse(raw.toString('utf8',20,20+len)),bin=20+len+8;
  assert.equal(raw.readUInt32LE(0),0x46546c67);assert.equal(raw.readUInt32LE(8),raw.length);
  let triangles=0,vertexCount=0,aoMin=1,aoMax=0,aoSamples=0;const bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
  const read=(a,i,k)=>{const v=g.bufferViews[a.bufferView],size={5121:1,5123:2,5126:4}[a.componentType],components=Number(a.type.slice(3))||1,offset=bin+(v.byteOffset||0)+(a.byteOffset||0)+i*(v.byteStride||size*components)+k*size;return a.componentType===5121?raw.readUInt8(offset)/255:a.componentType===5123?raw.readUInt16LE(offset)/65535:raw.readFloatLE(offset);};
  function inspect(id,parent){const n=g.nodes[id],m=parent.clone().multiply(n.matrix?new Matrix4().fromArray(n.matrix):new Matrix4().compose(new Vector3(...n.translation||[0,0,0]),new Quaternion(...n.rotation||[0,0,0,1]),new Vector3(...n.scale||[1,1,1])));
   if(n.mesh!==undefined)for(const p of g.meshes[n.mesh].primitives){for(const role of ['POSITION','NORMAL','TEXCOORD_0','COLOR_0'])assert.ok(p.attributes[role]!==undefined,'Missing '+role);const a=g.accessors[p.attributes.POSITION],colors=g.accessors[p.attributes.COLOR_0];triangles+=g.accessors[p.indices].count/3;vertexCount+=a.count;
    for(let i=0;i<a.count;i++){const v=new Vector3(read(a,i,0),read(a,i,1),read(a,i,2)).applyMatrix4(m);for(let k=0;k<3;k++){const c=v.getComponent(k);assert.ok(Number.isFinite(c));bounds.min[k]=Math.min(bounds.min[k],c);bounds.max[k]=Math.max(bounds.max[k],c);}const ao=read(colors,i,0);assert.ok(Number.isFinite(ao)&&ao>0&&ao<=1);aoMin=Math.min(aoMin,ao);aoMax=Math.max(aoMax,ao);aoSamples++;}
   }for(const id of n.children||[])inspect(id,m);
  }
  for(const id of g.scenes[g.scene||0].nodes)inspect(id,new Matrix4());
  for(const name of [...l.sharedNodes,...l.dayNodes,...l.nightNodes])assert.ok(g.nodes.some(n=>n.name===name));
  assert.ok(g.images.length>=3&&g.images.every(i=>i.bufferView!==undefined));assert.ok(g.materials.some(m=>m.pbrMetallicRoughness?.baseColorTexture));assert.ok(g.materials.some(m=>m.pbrMetallicRoughness?.metallicRoughnessTexture));assert.ok(g.materials.some(m=>m.normalTexture));assert.equal(triangles,l.triangles);assert.ok(aoMin<.9&&aoMax>.98);
  const stats={id:l.id,bytes:raw.length,triangles,meshes:g.meshes.length,materials:g.materials.length,embeddedImages:g.images.length,vertexCount,aoSamples,aoMin,aoMax,bounds};report.assets.push(stats);return stats;
 });
 const street=plan.streets.find(s=>s.id===l.id),u={x:(street.b.x-street.a.x)/street.length,z:(street.b.z-street.a.z)/street.length};
 for(const phase of ['day','night']){
  const original=getWorldEnvironment(base,phase),env=getWorldEnvironment(combined,phase),issues=[],newIssues=[];let samples=0,centerlineIssues=0;
  for(let s=0;s<=street.length;s+=.5)for(const side of [-2.15,-1.05,0,1.05,2.15]){
   const p={x:street.a.x+u.x*s-u.z*side,y:street.a.y+(street.b.y-street.a.y)*s/street.length+.5,z:street.a.z+u.z*s+u.x*side},surface=getWorldSurface(p,original,.65);
   if(!surface){issues.push({at:p,side,reason:'Existing terrain has no supported floor'});if(side===0)centerlineIssues++;continue;}p.y=surface.height;
   const a=resolveWorldStep(p,p,{...original,radius:.35,bodyHeight:1.8}),b=resolveWorldStep(p,p,{...env,radius:.35,bodyHeight:1.8}),newOnly=resolveWorldStep(p,p,{...added,radius:.35,bodyHeight:1.8});samples++;
   if(a.blocked){issues.push({at:p,side,reason:a.reason});if(side===0)centerlineIssues++;}
   if(newOnly.blocked||!a.blocked&&b.blocked)newIssues.push({at:p,side,reason:newOnly.reason||b.reason});
  }
  const result={region:l.regionId,phase,samples,testedWidth:5,newIssues:newIssues.slice(0,12),newBlockedSamples:newIssues.length,baselineBlockedSamples:issues.length,baselineCenterlineBlockedSamples:centerlineIssues,baselineExamples:issues.slice(0,8)};report.corridors.push(result);
  check(l.id+' '+phase+' new furniture preserves 5m corridor',()=>{assert.equal(newIssues.length,0,JSON.stringify(newIssues.slice(0,2)));return result;});
 }
}
check('NPCs and ride arrival/departure points clear of newly added solids',()=>{
 const points=api.npcs.map(n=>({id:n.id,p:n.position}));for(const [id,r]of Object.entries(api.rideDefs))for(const t of ['entrance','exit'])if(r.boarding?.[t])points.push({id:id+'-'+t,p:r.boarding[t]});
 for(const n of api.world.namedNPCs?.characters||[])for(const p of [n.home,...n.path||[]])points.push({id:n.id,p});
 for(const {id,p}of points){const result=resolveWorldStep(p,p,{...added,radius:.55,bodyHeight:1.8});assert.equal(result.blocked,false,id+': '+result.reason);}return {samples:points.length};
});
check('Reserved forest and academy adventure corridors retain geometry clearance',()=>{
 const reserves=[{minX:-308,maxX:-269,minY:5,maxY:16,minZ:-362.4,maxZ:-353.6},{minX:-151,maxX:-109,minY:8,maxY:30,minZ:-716,maxZ:-660}];let samples=0;
 for(const r of reserves)for(const c of getWorldCollidersInBounds(added.colliders,r)){const b=c.gameBounds??c;assert.ok(b.maxX<=r.minX||b.minX>=r.maxX||b.maxY<=r.minY||b.minY>=r.maxY||b.maxZ<=r.minZ||b.minZ>=r.maxZ,c.id);samples++;}return {reservedVolumes:reserves,samples};
});
report.passed=report.checks.every(c=>c.pass);report.totals={checks:report.checks.length,passed:report.checks.filter(c=>c.pass).length,bytes:report.assets.reduce((n,a)=>n+a.bytes,0),triangles:report.assets.reduce((n,a)=>n+a.triangles,0),meshes:report.assets.reduce((n,a)=>n+a.meshes,0)};
fs.writeFileSync(OUT+'/verification.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,totals:report.totals,failed:report.checks.filter(c=>!c.pass),corridors:report.corridors.map(c=>({region:c.region,phase:c.phase,newBlocked:c.newBlockedSamples,baselineBlocked:c.baselineBlockedSamples,baselineCenter:c.baselineCenterlineBlockedSamples}))},null,2));if(!report.passed)process.exitCode=1;
