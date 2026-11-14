import fs from'node:fs';import{createHash}from'node:crypto';
import{WORLD_V1_DATA as D}from'../src/world-v1/terrain-data.js';
import{getWorldSurface,getWorldCollidersInBounds,resolveWorldStep}from'../src/world-v1/game-rules.js';
import{getWorldEnvironment}from'../src/world-v1/environment.js';
import{getWaterVolume}from'../src/world-v1/terrain-rules.js';
const OUT='assets/production/world-v1/streetscape-f';fs.mkdirSync(OUT,{recursive:true});
const api=await fetch('http://127.0.0.1:8790/api/world').then(r=>r.json()),sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const base={colliders:api.worldColliders,walkSurfaces:api.walkSurfaces,dayColliders:api.dayColliders,nightColliders:api.nightColliders,dayWalkSurfaces:api.dayWalkSurfaces,nightWalkSurfaces:api.nightWalkSurfaces};
const modes=['day','night'].map(mode=>({mode,env:getWorldEnvironment(base,mode)}));
const specs={common:{a:[0,4,-105],b:[0,4,-165]},sky:{a:[100,100,-825],b:[100,100,-885]},ocean:{a:[335,-38,-86],b:[335,-38,-146]},underground:{a:[-260,-50,-575],b:[-206,-50,-588]},forest:{a:[-257,7,-341],b:[-207,6,-330]},academy:{a:[-104,10,-680],b:[-48,9,-692]},ancient:{a:[310,4,-382],b:[310,4.1,-330]},anime:{a:[249,4,-690],b:[309,4,-690]}};
const colors={common:'#efb46c',sky:'#93b9f1',ocean:'#52c9ba',underground:'#eb8b49',forest:'#90bb7b',academy:'#b597dc',ancient:'#e6a26e',anime:'#d17bbf'};
const protectedPoints=api.npcs.filter(n=>n.role!=='wind-ring').map(n=>({id:n.id,...n.position,r:n.visibleNPC===false?3:4}));
for(const d of api.world.namedNPCs?.characters||[])for(const p of[d.home,...d.path])protectedPoints.push({id:d.id,...p,r:3});
for(const r of Object.values(api.rideDefs))for(const p of[r.boarding?.entrance,r.boarding?.exit].filter(Boolean))protectedPoints.push({id:r.id,...p,r:5});
const blockedReserves=p=>p.x>=-309&&p.x<=-268&&p.z>=-363&&p.z<=-352||p.x>=-155&&p.x<=-108&&p.z>=-719&&p.z<=-657;
function floor(raw,env){const p={x:raw.x,y:raw.y+.5,z:raw.z},s=getWorldSurface(p,env);if(!s||Math.abs(s.height-raw.y)>2)return null;return{x:p.x,y:s.height,z:p.z};}
function fits(center,yaw,w=4.6,d=2.6){const u={x:Math.cos(yaw),z:Math.sin(yaw)},v={x:-u.z,z:u.x};let min=Infinity,max=-Infinity;for(const{env}of modes)for(const x of[-w/2,0,w/2])for(const z of[-d/2,0,d/2]){const p=floor({x:center.x+u.x*x+v.x*z,y:center.y,z:center.z+u.z*x+v.z*z},env);if(!p||getWaterVolume(p)||blockedReserves(p))return null;min=Math.min(min,p.y);max=Math.max(max,p.y);const body=resolveWorldStep(p,p,{...env,radius:.24,bodyHeight:3.7});if(body.blocked)return null;if(protectedPoints.some(n=>Math.abs(p.y-n.y)<7&&Math.hypot(p.x-n.x,p.z-n.z)<n.r+.8))return null;}return max-min<.7?{height:max+.025,variation:max-min}:null;}
const streets=[];for(const[id,spec]of Object.entries(specs)){
 const a={x:spec.a[0],y:spec.a[1],z:spec.a[2]},b={x:spec.b[0],y:spec.b[1],z:spec.b[2]},length=Math.hypot(b.x-a.x,b.z-a.z),u={x:(b.x-a.x)/length,z:(b.z-a.z)/length},v={x:-u.z,z:u.x},items=[],path=[];
 for(let s=0;s<=length;s+=2){const p=floor({x:a.x+u.x*s,y:a.y+(b.y-a.y)*s/length,z:a.z+u.z*s},modes[0].env);if(p)path.push([p.x,p.y,p.z]);}
 for(let i=0,s=5;s<length-2;s+=8,i++)for(const side of[-1,1]){
  let choice=null;for(const lateral of[5.4,6.4,7.4,8.4])for(const along of[0,2,-2]){if(choice)break;const center={x:a.x+u.x*(s+along)+v.x*lateral*side,y:a.y+(b.y-a.y)*s/length,z:a.z+u.z*(s+along)+v.z*lateral*side},yaw=Math.atan2(u.z,u.x),fit=fits(center,yaw);if(fit)choice={...center,y:fit.height,variation:fit.variation,lateral,along:s+along,yaw,side,index:i};}
  if(choice)items.push({...choice,id:`street-${id}-${side<0?'l':'r'}-${i}`,kind:i%3===0?'canopy-stall':i%3===1?'rest-and-planter':'lantern-wayfinding'});
 }
 // Keep only genuinely supported 5 m walking corridors. Some authored plazas
 // have large opaque scenery; those get fixtures on another candidate segment.
 streets.push({id:'street-'+id,regionId:id,color:colors[id],a,b,length,clearWidth:5,items,path,minimumCenterSpacing:8,status:'Actual whole-world CPU placement checked, staged art pending'});console.log(JSON.stringify({region:id,items:items.length,path:path.length}));
}
const report={schemaVersion:1,createdAt:new Date().toISOString(),coordinateContract:'Blender native X,N,H -> exported game X,H,-N; already applied, no second rotation.',sourceBasis:api.world.assets.map(a=>({id:a.id,sha256:a.sha256})),frozen:[{file:'src/world-v1/terrain-rules.js',sha256:sha('src/world-v1/terrain-rules.js')},{file:'assets/production/world-v1/terrain/shared-terrain.json',sha256:sha('assets/production/world-v1/terrain/shared-terrain.json')}],streets,userApproved:false,runtimeIntegrated:false};fs.writeFileSync(OUT+'/plan.json',JSON.stringify(report,null,2)+'\n');
