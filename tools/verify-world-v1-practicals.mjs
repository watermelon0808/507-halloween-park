import fs from 'node:fs';
import crypto from 'node:crypto';
import {WORLD_V1_DATA as D} from '../src/world-v1/terrain-data.js';
import {getRoadSamples,getRoadHeightAt} from '../src/world-v1/terrain-rules.js';
const layout=JSON.parse(fs.readFileSync('assets/world-v1/practicals/layout.json','utf8')),errors=[],radius=.35,height=1.8;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hit=(p,b)=>p.x>b.minX-radius&&p.x<b.maxX+radius&&p.z>b.minZ-radius&&p.z<b.maxZ+radius&&p.y<b.maxY-.005&&p.y+height>b.minY+.005;
let roadSamples=0,pathSamples=0;
for(const road of D.roads){const points=getRoadSamples(road.id,1);for(let i=0;i<points.length;i++){const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],l=Math.hypot(b.x-a.x,b.z-a.z)||1,dx=(b.x-a.x)/l,dz=(b.z-a.z)/l;for(const lane of[0,-.5,.5,-1,1]){const p={x:points[i].x-dz*lane*(road.width/2-radius),y:points[i].y,z:points[i].z+dx*lane*(road.width/2-radius)};p.y=getRoadHeightAt(road.id,p.x,p.z);roadSamples++;for(const box of layout.colliders)if(hit(p,box))errors.push({kind:'public-road',road:road.id,lane,point:p,fixture:box.id});}}}
const rides=JSON.parse(fs.readFileSync('assets/world-v1/rides/layout.json','utf8'));
for(const [id,ride]of Object.entries(rides.rides))for(const [seat,path]of Object.entries(ride.boarding.paths))for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)/.3));for(let j=0;j<=n;j++){const t=j/n,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};pathSamples++;for(const box of layout.colliders)if(hit(p,box))errors.push({kind:'boarding',ride:id,seat,point:p,fixture:box.id});}}
for(const region of['common','sky','forest','ocean','underground','academy','ancient','anime']){
 const l=JSON.parse(fs.readFileSync(`assets/production/world-v1/regions/${region}/layout.json`,'utf8'));
 for(const marker of l.markers.filter(m=>['arrival','npc','core-play','building-entrance','ticket','exit'].includes(m.role))){const p={x:marker.game[0],y:marker.game[1],z:marker.game[2]};for(const box of layout.colliders)if(hit(p,box))errors.push({kind:'marker',region,marker:marker.id,point:p,fixture:box.id});}
 for(const surface of l.walkSurfaces.filter(s=>/stair|tread|steps/i.test(s.id)&&s.gameVertices))for(const box of layout.colliders){const x=(box.minX+box.maxX)/2,z=(box.minZ+box.maxZ)/2,vs=surface.gameVertices;let inside=false;for(let i=0,j=vs.length-1;i<vs.length;j=i++){if((vs[i][2]>z)!==(vs[j][2]>z)&&x<(vs[j][0]-vs[i][0])*(z-vs[i][2])/(vs[j][2]-vs[i][2])+vs[i][0])inside=!inside;}if(inside&&Math.abs(box.minY-vs[0][1])<.7)errors.push({kind:'lamp-on-authorized-stair',region,surface:surface.id,fixture:box.id});}
}
const bytes=fs.readFileSync(layout.runtime);if(sha(bytes)!==layout.runtimeSha256)errors.push({kind:'runtime-sha'});if(sha(fs.readFileSync(layout.source))!==layout.sourceSha256)errors.push({kind:'source-sha'});
const n=bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,20+n)),names=new Set(g.nodes.map(n=>n.name));
for(const binding of layout.bindings){if(!names.has(binding.rootNode))errors.push({kind:'missing-bound-fixture-node',node:binding.rootNode});if(!binding.ride||binding.localMatrixGameColumnMajor?.length!==16)errors.push({kind:'missing-binding-basis',node:binding.rootNode});}
const markerIds=new Set();for(const marker of layout.lightMarkers){if(markerIds.has(marker.id))errors.push({kind:'duplicate-light-id',id:marker.id});markerIds.add(marker.id);if(![...marker.native,...marker.game,marker.candela].every(Number.isFinite))errors.push({kind:'nonfinite-marker',id:marker.id});}
const report={passed:errors.length===0,time:new Date().toISOString(),fixtureGroups:layout.fixtures.length,newColumnColliders:layout.colliders.length,lightMarkers:layout.lightMarkers.length,roadSamples,boardingPathSamples:pathSamples,runtimeBytes:bytes.length,sourceSha256:layout.sourceSha256,runtimeSha256:layout.runtimeSha256,errors};fs.writeFileSync('output/world-v1-practicals-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(errors.length)process.exitCode=1;
