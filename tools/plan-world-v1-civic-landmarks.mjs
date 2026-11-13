import fs from 'node:fs';
import crypto from 'node:crypto';
import { getWorldSurface, resolveWorldStep } from '../src/world-v1/game-rules.js';
import { getWaterFootprint } from '../src/world-v1/terrain-rules.js';
import { getWorldEnvironment } from '../src/world-v1/environment.js';
const root = process.cwd(), out = 'assets/production/world-v1/regional-landmarks-civic';
fs.mkdirSync(out, { recursive: true });
const read = file => JSON.parse(fs.readFileSync(file));
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const world = read('assets/world-v1/world.json');
const regions = Object.fromEntries(['common','sky','ocean','academy','ancient','anime','forest','underground'].map(id => [id, read(`assets/production/world-v1/regions/${id}/layout.json`)]));
const environment = { colliders: [...Object.values(regions).flatMap(r => r.colliders ?? []), ...read('assets/world-v1/terrain-extra-colliders.json').boxes,
  ...['practicals','corrections','seasonal','photoProps'].flatMap(id => world[id]?.colliders ?? [])],
  walkSurfaces: [...Object.values(regions).flatMap(r => r.walkSurfaces ?? []), ...['practicals','corrections','seasonal'].flatMap(id => world[id]?.walkSurfaces ?? [])],
  dayColliders: world.seasonal.dayColliders, nightColliders: world.seasonal.nightColliders,
  dayWalkSurfaces: world.seasonal.dayWalkSurfaces, nightWalkSurfaces: world.seasonal.nightWalkSurfaces };
const sites = [
  { id:'ocean', name:'海底王冠神殿', originNative:[360,49,-38], width:40, depth:24, height:24, yaw:Math.PI, frontageNative:[360,64,-38],
    routeNative:[[350,90,-38],[354,79,-38],[360,66,-38]],
    description:'A southern royal shell hall with a real open north entrance, half-shell vaulted court, curved column galleries and pearl-shop windows. Outer wings stay below the existing ellipsoidal air dome; the central crown reaches24m, below the dome ceiling. Existing northern tide palace and west gate remain.' },
  { id:'academy', name:'黑月列车城堡', originNative:[-232,759,6.2], width:48, depth:32, height:45, yaw:0, frontageNative:[-232,739,6.2],
    routeNative:[[-130,675,10],[-190,690,7.84],[-211,718,6.2],[-232,739,6.2]],
    stationRouteNative:[[-232,775,6.2],[-236,810,4.1],[-212,836,4.1],[-190,844,4.3]],
    description:'An asymmetric railway clock tower and lower castle hall enclose a walk-through station court, iron-and-glass platform canopy, ticket and luggage frontage. Existing library, greenhouse, lessons and arena remain separate.' },
  { id:'ancient', name:'百鬼照夜楼', originNative:[414,392,6], width:44, depth:32, height:40, yaw:-Math.PI/2, frontageNative:[396,392,6],
    routeNative:[[300,380,4],[310,380,4],[326,392,6],[398,392,6]],
    description:'A tall timber theatre-city gate with three deeply curved tiled roofs, joined dougong, paper-lantern market arcade and open photo courtyard. A new supported ramp and arched footbridge cross the eastern canal to a grounded raised stone plinth. Old water-street shops, stage and mask icon remain.' },
];
for (const site of sites) {
  const [x,n,h] = site.originNative, swap = Math.abs(Math.sin(site.yaw)) > .7;
  const halfX = (swap ? site.depth : site.width)/2, halfN = (swap ? site.width : site.depth)/2;
  site.footprintNative = { minX:x-halfX,maxX:x+halfX,minN:n-halfN,maxN:n+halfN };
  site.samples = [];
  for (const dx of [-halfX,0,halfX]) for (const dn of [-halfN,0,halfN]) {
    const p={x:x+dx,y:h,z:-n-dn}, floor=getWorldSurface(p,environment), water=getWaterFootprint(p.x,p.z);
    site.samples.push({native:[p.x,-p.z,floor?.height], terrainFloor:floor?.height, floorKind:floor?.id, waterDepth:water?.depth??null});
  }
  site.existingStructuralOverlap = environment.colliders.filter(c=>{
    const b=c.gameBounds??c;
    return b.maxY>h+.7&&b.minY<h+site.height&&b.minX<site.footprintNative.maxX&&b.maxX>site.footprintNative.minX&&b.minZ<-site.footprintNative.minN&&b.maxZ>-site.footprintNative.maxN;
  }).map(c=>({id:c.id,bounds:c.gameBounds??c}));
  site.routeChecks = [];
  for (const phase of ['day','night']) {
    const env=getWorldEnvironment(environment,phase); const blocked=[];
    for(let segment=1;segment<site.routeNative.length;segment++){
      const a=site.routeNative[segment-1],b=site.routeNative[segment],distance=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.ceil(distance/.5);
      for(let i=0;i<=count;i++){
        const t=i/count,p={x:a[0]+(b[0]-a[0])*t,y:a[2]+(b[2]-a[2])*t,z:-(a[1]+(b[1]-a[1])*t)},floor=getWorldSurface(p,env),r=resolveWorldStep(p,p,env);
        if(r.blocked)blocked.push({native:[p.x,-p.z,p.y],reason:r.reason});
      }
    }
    site.routeChecks.push({phase,existingBlocked:blocked});
  }
}
const frozenFiles=['assets/production/world-v1/terrain/shared-terrain.json','src/world-v1/terrain-rules.js',
  ...['ocean','academy','ancient'].flatMap(id=>[`assets/production/world-v1/regions/${id}/editable.blend`,`assets/world-v1/regions/${id}.glb`,`assets/production/world-v1/regions/${id}/redwood-basecolor.png`]),
  'assets/production/world-v1/seasonal/editable.blend','assets/world-v1/seasonal.glb'];
const plan={schemaVersion:1,status:'Root-coordinated sites; Blender architecture staged for visual review, not user-approved',coordinates:'Blender metres X,N,H. Game X,H,-N; no extra origin transform at runtime.',
  dome:{centerNative:[350,90,-38],radius:72,height:30},sites,frozenSources:frozenFiles.filter(f=>fs.existsSync(f)).map(file=>({file,sha256:sha(file)})),
  sourceCredits:['assets/production/entrance-lake-v2/textures/sources.json','assets/production/entrance-lake-v2/textures/baked/material-bake-report.json'],userApproved:false};
fs.writeFileSync(out+'/plan.json',JSON.stringify(plan,null,2)+'\n');
console.log(JSON.stringify(sites.map(s=>({id:s.id,origin:s.originNative,ground:s.samples,overlaps:s.existingStructuralOverlap.length,overlapIds:s.existingStructuralOverlap.slice(0,8).map(x=>x.id),route:s.routeChecks.map(x=>({phase:x.phase,blocked:x.existingBlocked.length,reasons:[...new Set(x.existingBlocked.map(x=>x.reason))].slice(0,6)}))})),null,2));
