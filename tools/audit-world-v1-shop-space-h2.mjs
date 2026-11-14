// CPU-only frozen H1 spatial audit and H2 bookshop dimensions. No server starts.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {getWorldSurface,resolveWorldStep,WORLD_LIMITS} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';

const frozen='.runtime/world-v1-published/20261114H1',worldPath=frozen+'/assets/world-v1/world.json';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const originalSha=sha(worldPath),w=read(worldPath);
const native=p=>({x:p[0],y:p[2],z:-p[1]});
const ids=[...(w.park?.components??[]),...(w.life?.components??[]),...(w.streets?.components??[]),...(w.adventures?.components??[]),w.academyAdventure?.assetId,w.forestAdventure?.assetId,w.quidditch?.assetId,...Object.values(w.indoorGamesG.assetIds)];
const architecture=[...new Set(ids.filter(Boolean))].map(id=>w[id]).filter(Boolean);
const regions=Array.isArray(w.regions)?w.regions:Object.values(w.regions);
const environment={
 colliders:[...regions.flatMap(r=>r.colliders??[]),...(read(frozen+'/assets/world-v1/terrain-extra-colliders.json').boxes??[]),...(w.practicals?.colliders??[]),...(w.corrections?.colliders??[]),...(w.seasonal?.colliders??[]),...(w.photoProps?.colliders??[]),...architecture.flatMap(r=>r.colliders??[])],
 walkSurfaces:[...regions.flatMap(r=>r.walkSurfaces??[]),...(w.corrections?.walkSurfaces??[]),...(w.seasonal?.walkSurfaces??[]),...architecture.flatMap(r=>r.walkSurfaces??[])],
 dayColliders:architecture.flatMap(r=>r.dayColliders??[]).concat(w.seasonal?.dayColliders??[]),
 nightColliders:architecture.flatMap(r=>r.nightColliders??[]).concat(w.seasonal?.nightColliders??[]),
 dayWalkSurfaces:architecture.flatMap(r=>r.dayWalkSurfaces??[]).concat(w.seasonal?.dayWalkSurfaces??[]),
 nightWalkSurfaces:architecture.flatMap(r=>r.nightWalkSurfaces??[]).concat(w.seasonal?.nightWalkSurfaces??[])
};

function routeCheck(points,e){
 let previous=points[0]&&native(points[0]),samples=0,minHeadClearance=Infinity;
 if(!previous)return{ok:false,reason:'no-route'};
 for(let j=1;j<points.length;j++){
  const a=previous,b=native(points[j]),steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.12));
  for(let i=1;i<=steps;i++){
   const raw={x:a.x+(b.x-a.x)*i/steps,y:previous.y,z:a.z+(b.z-a.z)*i/steps},surface=getWorldSurface(raw,e),q=surface?{...raw,y:surface.height}:null;
   if(!q||Math.abs(q.y-previous.y)>.45)return{ok:false,reason:'unsupported-step',at:raw,samples};
   const step=resolveWorldStep(previous,q,e);
   if(step.blocked)return{ok:false,reason:step.reason,at:q,samples};
   for(const c of e.colliders){const box=c.gameBounds??c;
    if(q.x+.35>box.minX&&q.x-.35<box.maxX&&q.z+.35>box.minZ&&q.z-.35<box.maxZ&&box.minY>q.y+.01)minHeadClearance=Math.min(minHeadClearance,box.minY-q.y);
   }
   previous=step.position;samples++;
  }
 }
 return{ok:true,samples,minHeadClearance:Number.isFinite(minHeadClearance)?minHeadClearance:null};
}

const rooms=w.indoorGamesG.rooms.filter(r=>r.id.startsWith('main-street-')||r.id.startsWith('entrance-'));
const measured=rooms.map(r=>{
 const h=r.stairwellLocal,stairArea=h?(h.maxX-h.minX)*(h.maxN-h.minN):0;
 const net=(r.width-.6)*(r.depth-.6),resident=w.indoorResidents.find(n=>n.roomId===r.id);
 const stairs=[];
 for(const phase of ['day','night'])for(const [floor,points]of(r.stairsRoutes??[]).entries()){
  const e=getWorldEnvironment(environment,phase);
  stairs.push({phase,floor:floor+1,up:routeCheck(points,e),down:routeCheck(points.toReversed(),e)});
 }
 return{id:r.id,sourcePrefix:r.sourcePrefix,outerMetres:[r.width,r.depth,r.height],centerNative:r.centerNative,
         storeys:r.levels??1,estimatedWallNetArea:net,stairwellArea:stairArea,estimatedGroundRemainingBeforeFurniture:net-stairArea,
         stairWidth:r.stairwellLocal?1.12:null,stairwellLocal:h,worktopWidthScale:r.worktopWidthScale??1,
         heldPropScale:r.heldPropScale??1,resident:resident?{castId:resident.castId,shape:resident.shape,route:resident.route}:null,
         stairs,limitations:['Area subtracts assumed 0.3m wall offset from the room record; exact wall finish is source geometry.','CPU route samples are a physics audit, not native browser walking or visual acceptance.']};
});

const center=[24.5,110,4.16],yaw=-Math.PI/2;
const local=(x,n,h=.08)=>[center[0]+x*Math.cos(yaw)-n*Math.sin(yaw),center[1]+x*Math.sin(yaw)+n*Math.cos(yaw),center[2]+h];
const footprint={minX:18,maxX:31,minN:103,maxN:117,minH:4.16,maxH:13.16};
const nearby=environment.colliders.filter(c=>{
 const b=c.gameBounds??c;
 return b.minX<footprint.maxX&&b.maxX>footprint.minX&&b.minZ<-footprint.minN&&b.maxZ>-footprint.maxN&&b.minY<footprint.maxH&&b.maxY>footprint.minH+.65;
}).map(c=>({id:c.id,bounds:c.gameBounds??c,existingBooksRelated:/BOOKS|main-street-books/i.test(c.id??'')}));
const migration={
 status:'CPU dimensional proposal; no Blender construction or runtime registration yet',roomId:'main-street-books',
 originalSources:[{role:'shell',file:'assets/production/world-v1/interiors-g/shell-derivatives/common/editable.blend',sha256:'0bbd4eb40e9cbc2709d29da1b5b07855bc3bb94ecd7c563568ab1e466c5d8dd8',selector:'E2_shop_BOOKS source geometry and matching shell colliders'},
                  {role:'furniture-and-stairs',file:'assets/production/world-v1/interiors-g/editable-interiors-g-reviewed.blend',sha256:'8582536cb8c3fb4b70669a5e3cb6332f7f012a93374a7deb2563460645643219',selector:'G_ROOM_main-street-books_* roots and their own descendants/roomId physics'}],
 proposedMetres:{width:14,depth:13,height:9,storeys:2,storeyHeight:4.5,clearDoorWidth:2.8,clearDoorHeight:3.2,mainAisle:2.4,operationSquare:2,stairWidth:1.8,halfFlightRun:4.5,halfFlightRise:2.25,risersPerHalfFlight:14,riserHeight:2.25/14,treadDepth:4.5/14,minLandingDepth:1.8,targetHeadClearance:2.4},
 centerNative:center,yawNative:yaw,frontWallRemainsNativeX:18,footprint,
 doorOffsetLocalX:-2.03,
 entranceRouteNative:[local(-2.03,-9),local(-2.03,-6.5),local(-2.03,-4.6),local(-1.5,-2.7),local(-1.5,1.5)],
 bookRouteNative:[local(-4.3,-1.5),local(-1.5,-1.5),local(-1.5,1.9),local(-4.3,2.4)],
 stairApproachNative:[local(-1.5,-2.7),local(-1.5,-4.2),local(3.5,-4.2),local(3.5,-3)],
 fixtureNative:{console:local(-3.8,3.7),source:local(-4.3,-1.5),output:local(-4.3,3.7),npcGreeting:local(-4.3,5.0),npcPreparing:local(-2.7,5.0)},
 stairwellLocal:{minX:2.5,maxX:6.4,minN:-4.1,maxN:3.4,firstFlightCenterX:3.5,returnFlightCenterX:5.3,startN:-3},
 retain:['room id and book-family gameplay','original front street axis','source credits and original editable masters','NPC actual complete-model envelope'],
 synchronize:['shell mesh/reveals/cornices/roof','all source-derived wall/floor/ceiling colliders','authored stair treads/landing walk surfaces and floor void','room/console/fixtures/item nodes/carry contact/socket metadata','npcSocket/npcWorkSockets/indoorResidents complete-model route','routeNative/stairsRoutes/access and return markers','interiorBounds/room width-depth-height','world asset replacement and lossless delivery registry only after reviewed source export'],
 pendingFootprintColliders:nearby,
 requiredEvidence:['Blender front/side/interior day-night and stair eye-height views','CPU capsule route over every tread both ways, including entry-to-stair approach','actual first/third-person native walk into store, gameplay pick/carry/put/stamp, two floors and return','NPC walk/greet full animation envelope beside player and counter','no enlargement of runtime root without matching authored source/physics']
};
for(const source of migration.originalSources)if(sha(source.file)!==source.sha256)throw Error('Source changed: '+source.file);
if(sha(worldPath)!==originalSha)throw Error('Frozen world changed during read-only audit');
const report={schemaVersion:1,build:w.build,worldSha256:originalSha,limits:WORLD_LIMITS,blenderExecuted:false,browserOpened:false,worldWritten:false,
 measured,migration,scope:'Frozen H1 file-based dimensional/physics audit. Planned geometry is not built, reviewed or integrated.'};
const out='output/shop-space-h2';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/cpu-plan.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({report:out+'/cpu-plan.json',rooms:measured.length,stairsChecked:measured.flatMap(r=>r.stairs).length,failedStairDirections:measured.flatMap(r=>r.stairs.flatMap(s=>['up','down'].filter(k=>!s[k].ok).map(k=>({room:r.id,phase:s.phase,floor:s.floor,direction:k,...s[k]})))),unrelatedFootprintColliders:nearby.filter(r=>!r.existingBooksRelated).map(r=>r.id)}));
