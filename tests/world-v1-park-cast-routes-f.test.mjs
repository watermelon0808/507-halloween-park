import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildParkCastConfig,createParkCast,advanceParkCast,publicParkCast,serviceCastBindings} from '../src/world-v1/park-cast.js';
import {getWorldCollidersInBounds,getWorldSurface,resolveWorldStep,worldDistance} from '../src/world-v1/game-rules.js';
import {getWaterVolume,isInDryCityAir,WORLD_V1_DATA as D} from '../src/world-v1/terrain-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';

const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url))),world=read('assets/world-v1/world.json');
// Match the server's complete authored physics, including terrain extras and
// phase-only dressing. An empty synthetic map cannot prove the bay is wet.
const regions=['common','sky','forest','underground','ocean','academy','ancient','anime'].map(id=>world.regions.find(r=>r.id===id)?.colliders?world.regions.find(r=>r.id===id):read('assets/production/world-v1/regions/'+id+'/layout.json'));
const componentIds=[...(world.park?.components??[]),...(world.life?.components??[]),...(world.streets?.components??[]),...(world.adventures?.components??[]),world.academyAdventure?.assetId,world.forestAdventure?.assetId];
const architecture=[...new Set(componentIds.filter(Boolean))].map(id=>world[id]).filter(Boolean),shared=[...regions,world.practicals,world.corrections,world.seasonal,world.photoProps,...architecture].filter(Boolean),phases=[world.seasonal,...architecture].filter(Boolean);
const environment={colliders:[...shared.flatMap(l=>l.colliders??[]),...read('assets/world-v1/terrain-extra-colliders.json').boxes],walkSurfaces:shared.flatMap(l=>l.walkSurfaces??[]),dayColliders:phases.flatMap(l=>l.dayColliders??[]),nightColliders:phases.flatMap(l=>l.nightColliders??[]),dayWalkSurfaces:phases.flatMap(l=>l.dayWalkSurfaces??[]),nightWalkSurfaces:phases.flatMap(l=>l.nightWalkSurfaces??[])},config=buildParkCastConfig(world,environment);
const point=(d,p)=>({...p,y:p.y+d.footOffset});
function clear(d,p,e){
 const f=point(d,p),r=d.collisionRadius,h=d.bodyHeight;
 for(const c of getWorldCollidersInBounds(e.colliders,{minX:f.x-r,maxX:f.x+r,minY:f.y,maxY:f.y+h,minZ:f.z-r,maxZ:f.z+r})){const b=c.gameBounds??c;if(f.y+h<=b.minY+.01||f.y>=b.maxY-.025)continue;const dx=Math.max(b.minX-f.x,0,f.x-b.maxX),dz=Math.max(b.minZ-f.z,0,f.z-b.maxZ);assert.ok(dx*dx+dz*dz>=r*r,`${d.id} intersects ${c.id}`);}
}
function samples(d,step=1){const out=[d.route[0]];for(let i=1;i<d.route.length;i++){const a=d.route[i-1],b=d.route[i],n=Math.ceil(worldDistance(a,b)/step);for(let j=1;j<=n;j++){const t=j/n;out.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});}}return out;}

test('real river spirit and Dagon stay half immersed in the actual bay, outside the air dome in both phases',()=>{
 for(const id of ['river-spirit','dagon']){const d=config.characters.find(d=>d.id===id);assert.ok(d,id+' actual reviewed source must be integrated for this world check');assert.equal(d.waterId,'bay');assert.ok(d.route.length>3);assert.ok(d.closedRoute);assert.notEqual(d.route[0].y,-38);
  for(const p of samples(d,.7)){const f=point(d,p),w=getWaterVolume(f);assert.equal(w?.id,'bay');assert.ok(f.y<w.surface&&f.y+d.height>w.surface);assert.ok(Math.abs((w.surface-f.y)/d.height-.55)<.002);for(let i=0;i<12;i++){const a=i/12*Math.PI*2,q={x:f.x+Math.cos(a)*d.collisionRadius,y:f.y,z:f.z+Math.sin(a)*d.collisionRadius};assert.ok(getWaterVolume(q),'entire marine envelope must be wet');for(const t of[0,.5,1])assert.equal(isInDryCityAir({...q,y:q.y+d.bodyHeight*t}),false);}for(const phase of['day','night'])clear(d,p,getWorldEnvironment(environment,phase));}
 }
});

test('every real airborne guest keeps its full body inside valid flight space and authored clearances',()=>{
 const guests=config.characters.filter(d=>d.locomotion==='air');assert.ok(guests.length>=4);
 for(const d of guests)for(const p of samples(d,2)){const f=point(d,p);assert.ok(f.y+d.bodyHeight<=D.flight.max);for(const phase of['day','night']){const e=getWorldEnvironment(environment,phase);clear(d,p,e);const s=resolveWorldStep(f,f,{...e,mode:'fly',radius:d.collisionRadius<=3?d.collisionRadius:0,bodyHeight:d.bodyHeight});assert.equal(s.blocked,false,d.id+':'+s.reason);assert.equal(s.mode,'fly');const ground=getWorldSurface(f,e);if(ground)assert.ok(f.y>=ground.height+.35);}}
});

test('actual long and tall land models retain their source depth, radius and height instead of player clamps',()=>{
 const cat=config.characters.find(d=>d.id==='catbus'),misuzu=config.characters.find(d=>d.id==='misuzu');assert.ok(cat&&misuzu);assert.ok(cat.collisionRadius>3,'cat bus depth must count, even beyond the player solver 3m radius contract');assert.ok(misuzu.bodyHeight>3.5,'horse yokai cannot use 2.8m head clearance');
 for(const d of[cat,misuzu])for(const p of samples(d,1.5))for(const phase of['day','night'])clear(d,p,getWorldEnvironment(environment,phase));
 assert.ok(config.diagnostics.every(d=>['patrol','short-patrol','stationary','unavailable'].includes(d.status)));
});

const definition=(id,fields={})=>({id,assetId:'parade-cast-fixture',regionId:'common',locomotion:'land',height:1.8,radius:.3,art:{characterRoot:'fixture'},...fields});
const fixture=d=>({paradeCast:{characters:[d]},regions:[{id:'common',gameOrigin:[0,4,-80]}],'street-common':{authoredPaths:[{gamePoints:[[0,4,-80],[0,4,-84],[0,4,-88]]}]}});
const box=(id,minX,maxX,minY,maxY,minZ,maxZ)=>({id,gameBounds:{minX,maxX,minY,maxY,minZ,maxZ}});
test('a truly tall model is rejected under a roof that a clamped 2.8m player envelope would have passed',()=>{
 const d=definition('tall-fixture',{height:7,radius:1.1}),e={colliders:[box('low-roof',-50,50,8,12,-150,-20)],walkSurfaces:[]},c=buildParkCastConfig(fixture(d),e);assert.equal(c.characters.length,0);assert.equal(c.diagnostics[0].status,'unavailable');assert.ok(c.diagnostics[0].bodyHeight>7);assert.match(c.diagnostics[0].reason,/complete model/);
});
test('flying route height is raised above real obstruction instead of blindly adding three metres',()=>{
 const d=definition('air-fixture',{locomotion:'air'}),e={colliders:[box('roof',-50,50,6,14,-150,-20)],walkSurfaces:[]},c=buildParkCastConfig(fixture(d),e),actor=c.characters[0];assert.ok(actor);assert.ok(actor.route.every(p=>p.y>14));for(const p of actor.route)clear(actor,p,e);
});
test('a checked solitary placement stays idle; unsafe routes are not described as walking',()=>{
 const e={walkSurfaces:[],colliders:[box('west',-550,-1,3,20,-950,100),box('east',1,550,3,20,-950,100),box('north',-1,1,3,20,-950,-81),box('south',-1,1,3,20,-79,100)]},c=buildParkCastConfig(fixture(definition('still-fixture')),e),d=c.characters[0];assert.ok(d);assert.equal(d.routeStatus,'stationary');const state=createParkCast(c,0),before=publicParkCast(state)[0];assert.equal(before.clip,'idle');advanceParkCast(state,{time:.1});const after=publicParkCast(state)[0];assert.equal(after.clip,'idle');assert.deepEqual(after.position,before.position);
});
test('water and airborne guests retain checked local positions during parade and public snapshot fields remain compatible',()=>{
 const state=createParkCast(config,100),ids=config.characters.filter(d=>['water','air'].includes(d.locomotion)).map(d=>d.id),parade={id:'safe-regional-participation',startAt:0,seed:1,duration:400,routeSeconds:230,staggerSeconds:0,castIds:ids};advanceParkCast(state,{time:100.1,parade});
 for(const id of ids){const d=config.characters.find(d=>d.id===id),s=state.states.get(id);assert.equal(s.phase,'parade');assert.equal(d.paradePlacement,'regional-safe-route');assert.ok(s.position.x>d.route[0].x-150&&s.position.x<d.route[0].x+150);if(d.locomotion==='water')assert.ok(getWaterVolume(point(d,s.position)));else{assert.ok(s.position.y>=Math.min(...d.route.map(p=>p.y))-.001);assert.ok(s.position.y<=Math.max(...d.route.map(p=>p.y))+.001);}}
 assert.deepEqual(Object.keys(publicParkCast(state)[0]).sort(),['id','position','yaw','phase','phaseAt','clip','clipAt','opacity'].sort());
});

test('all real 100-identity service bindings use a fitting upright land costume and preserve dedicated guest sources',()=>{
 assert.equal(world.paradeCast.characters.length,100);
 const desks=['common','sky','ocean','underground','forest','academy','ancient','anime'].flatMap(regionId=>['region-host','ride-ticket','wardrobe-host','fishing','guide'].map(role=>({id:regionId+':'+role,regionId,role,rideId:'coaster'}))),bindings=serviceCastBindings(desks,world.paradeCast.characters);
 assert.equal(Object.keys(bindings).length,desks.length);
 for(const id of Object.values(bindings)){const d=world.paradeCast.characters.find(d=>d.id===id),b=d.boundsNative??d.art?.boundsNative,r=Math.max(d.radius??0,Math.hypot(Math.max(Math.abs(b.min[0]),Math.abs(b.max[0])),Math.max(Math.abs(b.min[1]),Math.abs(b.max[1]))));assert.equal(d.locomotion,'land',id+' cannot stand a water/air guest at a desk');assert.ok(r<=1.1);assert.ok(d.height>=.9&&d.height<2.6);assert.ok(!['noface','nyanko','hagrid','catbus','jiji','coraline-cat','dante','yakul','forest-spirit','calcifer'].includes(id));}
 assert.notEqual(bindings['sky:region-host'],'haku');assert.ok(!['dagon','river-spirit'].includes(bindings['ocean:region-host']));
 const haku=world.paradeCast.characters.find(d=>d.id==='haku'),water=world.paradeCast.characters.find(d=>d.id==='river-spirit');assert.deepEqual(serviceCastBindings(desks,[haku,water]),{},'no unsafe fallback when every available model flies or swims');
 assert.deepEqual(serviceCastBindings([{id:'hagrid',role:'named-character',regionId:'academy'}],world.paradeCast.characters),{},'dedicated source remains owned by its NPC system');
});
