import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const runtime=process.env.COLLISION_RUNTIME||'.runtime/507-vfx-001-playable';
const port=process.env.COLLISION_PORT||9031;
const mod=name=>import(pathToFileURL(path.join(project,runtime,'src/world-v1',name+'.js')));
const {resolveWorldStep,getWorldCollidersInBounds,getWorldSurface}=await mod('game-rules');
const {getWorldEnvironment}=await mod('environment');
const {createCharacterCollision}=await mod('character-collision');
const a=await fetch('http://127.0.0.1:'+port+'/api/world').then(r=>r.json());
const register=createCharacterCollision(a.world,a.npcs),fixed=register.inventory();
const base={colliders:a.worldColliders,walkSurfaces:a.walkSurfaces,nightColliders:a.nightColliders,dayColliders:a.dayColliders,dayWalkSurfaces:a.dayWalkSurfaces,nightWalkSurfaces:a.nightWalkSurfaces};
const env=mode=>({...getWorldEnvironment(base,mode),characterBodies:register});
const report={origin:port,runtime,build:a.world.build,server:a.serverInstanceId,assets:a.assets.map(x=>({id:x.id,kind:x.kind,url:x.url})),registrations:{},architecture:[],actors:[],motion:[],invariants:[]};
function pathProbe(start,end,e,mode='walk'){
 const n=Math.max(1,Math.ceil(Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z)/.16));
 let p={...start};
 for(let i=1;i<=n;i++){
  const t=i/n;
  const q={x:start.x+(end.x-start.x)*t,y:mode==='walk'?p.y:start.y+(end.y-start.y)*t,z:start.z+(end.z-start.z)*t};
  const step=resolveWorldStep(p,q,{...e,mode,actorId:'visitor'});
  if(step.blocked)return {pass:false,id:step.reason,stop:p};
  p=step.position;
 }
 return {pass:true,stop:p};
}
for(const mode of ['day','night']){
 const e=env(mode),invalid=[],unindexed=[],families={};
 for(const c of e.colliders){
  const b=c.gameBounds??c, axes=['X','Y','Z'];
  const family=c.id.replace(/-[0-9].*$/,'').split(':').slice(0,2).join(':');
  families[family]=(families[family]??0)+1;
  if(axes.some(k=>!Number.isFinite(b['min'+k])||!Number.isFinite(b['max'+k])||b['max'+k]<b['min'+k])){invalid.push(c.id);continue;}
  if(!getWorldCollidersInBounds(e.colliders,b).includes(c))unindexed.push(c.id);
 }
 report.registrations[mode]={solids:e.colliders.length,floors:e.walkSurfaces.length,invalid,unindexed,families};
 const rooms=a.world.indoorGamesG.rooms;
 for(const r of rooms){
  const {x,y,z}=r.room,front={x:Math.sin(r.yawNative),z:Math.cos(r.yawNative)},right={x:front.z,z:-front.x};
  const pos=(lat,depth,dy=0)=>({x:x+right.x*lat+front.x*depth,y:y+dy,z:z+right.z*lat+front.z*depth});
  const outside=r.entry,inside={x:outside.x-front.x*3.6,y,z:outside.z-front.z*3.6};
  // Outdoor pavilions use an authored network of curved approach samples.
  const open=r.id.startsWith('service-common');
  let entryProbe;
  if(open){
   const points=r.samples||[],stop=points.at(-1);
   let previous=points[0],count=0;
   for(const next of points.slice(1)){
    entryProbe=pathProbe(previous,next,e);
    if(!entryProbe.pass)break;
    count++;previous=entryProbe.stop;
   }
   entryProbe={...entryProbe,segments:count,authoredSegments:points.length-1,end:stop};
  }else entryProbe=pathProbe({...outside,y},inside,e);
  const sides=[];
  for(const [label,l,d,dl,dd] of [['left',-r.width/2,0,1,0],['right',r.width/2,0,-1,0],['back',0,-r.depth/2,0,1]]){
   for(const dy of [0,Math.min(3,r.height*.48)]){
    sides.push({label,dy,...pathProbe(pos(l-dl*2,d-dd*2,dy),pos(l+dl*2,d+dd*2,dy),e,dy?'fly':'walk')});
   }
  }
  report.architecture.push({mode,id:r.id,open,entryProbe,sides});
 }
 const ward=a.world.park.wardrobe,b=ward.bounds,midX=(b.minX+b.maxX)/2,midZ=(b.minZ+b.maxZ)/2;
 const center={x:midX,y:ward.landing[1],z:midZ};
 report.architecture.push({mode,id:'wardrobe',entryProbe:pathProbe({x:ward.portal[0],y:ward.portal[1],z:ward.portal[2]},{x:ward.landing[0],y:ward.landing[1],z:ward.landing[2]},e),sides:[['east',b.maxX+1,midZ,b.maxX-1,midZ],['south',midX,b.maxZ+1,midX,b.maxZ-1],['north',midX,b.minZ-1,midX,b.minZ+1]].map(([label,x,z,x1,z1])=>({label,...pathProbe({...center,x,z},{...center,x:x1,z:z1},e)}))});
 report.architecture.push({mode,id:'eclipse-gate',entryProbe:pathProbe({x:0,y:4.1,z:30},{x:0,y:4.1,z:20},e)});
 for(const b of fixed){
  const hits=[];
  for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const from={x:b.x+dx*(b.radius+.9),y:b.y+.03,z:b.z+dz*(b.radius+.9)};
   const to={x:b.x-dx*(b.radius+.9),y:b.y+.03,z:b.z-dz*(b.radius+.9)};
   hits.push({kind:'body',hit:register.hit(from,to,.35,1.8,'visitor'),world:pathProbe(from,to,e,'fly')});
  }
  const overhead={x:b.x,y:b.y+b.height+.09,z:b.z};
  report.actors.push({mode,id:b.id,radius:b.radius,height:b.height,hits,overhead:register.hit(overhead,{...overhead,z:b.z+.5},.35,1.8,'visitor')});
 }
}
const at=(x,y=0,z=0)=>({x,y,z});
const moving=createCharacterCollision(), p={id:'self',position:at(-2),giantUntil:0},other={id:'peer',position:at(0),giantUntil:0};
moving.update([p,other],[],[],10);
for(const [label,from,to,h,expected] of [
 ['full swept dash through peer',at(-2),at(2),1.8,'player:peer'],
 ['above peer',at(-2,2),at(2,2),1.8,null],
 ['descent into peer',at(0,5),at(0,-2),1.8,'player:peer'],
 ['self excluded',at(-2),at(-3),1.8,null],
 ['already overlapping, escape',at(-.2),at(-2),1.8,null],
 ['already overlapping, cannot cross centre',at(-.2),at(2),1.8,'player:peer'],
 ['diagonal at separate height and time',at(-2,2.2),at(2,1.8),1.8,null]]){
 const got=moving.hit(from,to,.35,h,'self');report.invariants.push({label,got,expected,pass:got===expected});
}
moving.update([p,{...other,giantUntil:25}],[],[],10);
report.invariants.push({label:'giant peer at shoulder height',pass:moving.hit(at(-2,4),at(2,4),.35,1.8,'self')==='player:peer'});
moving.update([p],[{id:'guest',position:at(0),opacity:1}],[{id:'parade',position:at(0),opacity:0}],10);
report.invariants.push({label:'animated NPC',pass:moving.hit(at(-2),at(2),.35,1.8,'self')==='actor:guest'});
moving.update([p],[],[{id:'parade',position:at(0),opacity:0}],10);
report.invariants.push({label:'invisible NPC',pass:moving.hit(at(-2),at(2),.35,1.8,'self')===null});
const out=path.join(os.homedir(),'Desktop','507_VFX_001_REVIEW','碰撞');
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'collision-survey.json'),JSON.stringify(report,null,2));
console.log('entities',fixed.length,'invariants',report.invariants.filter(x=>!x.pass));
console.table(report.architecture.filter(r=>r.mode==='day').map(r=>({id:r.id,entry:r.entryProbe?.pass,why:r.entryProbe?.id,sides:r.sides?.filter(s=>s.pass).map(s=>s.label+s.dy).join(',')})));
