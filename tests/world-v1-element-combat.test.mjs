import test from 'node:test';
import assert from 'node:assert/strict';
import {createElementCombat,advanceElementCombat,publicElementCombat,ELEMENT_PROJECTILES} from '../src/world-v1/element-combat.js';
import {createWorldPlayer,startWorldAction,advanceWorldPlayerToTime,worldLookDirection,traceWorldRay} from '../src/world-v1/game-rules.js';

// The ray solver still uses the real park terrain. These projectile fixtures
// are above it, so only an explicitly authored test wall blocks a shot.
const BASE={x:0,y:100,z:0},near=(a,b,e=.00001)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
function player(id='p',position=BASE){return createWorldPlayer(id,id,0,position);}
function aim(p,yaw=0,pitch=0){p.aimYaw=yaw;p.aimPitch=pitch;return p;}
function cast(p,element,time=0){const r=startWorldAction(p,{kind:'cast',element},time);assert.equal(r.error,undefined);Object.assign(p,r.player);return p.action;}
function target(id,position={x:0,y:101.3,z:-9},extra={}){return{id,position,radius:.65,combattable:true,...extra};}
function setup(p=player(),targets=[],environment={}){const state=createElementCombat(0),players=new Map([[p.id,p]]),hits=[],events=[];return{state,players,hits,events,tick(time){const r=advanceElementCombat(state,{time,players,targets,environment});hits.push(...r.hits);events.push(...r.events);return r;}};}
function shoot(h,p,element,time=Math.max(h.state.time+.01,p.action?.endAt+.1||0)){const a=cast(p,element,time);h.tick(a.effectAt);h.tick(a.effectAt+.5);return a;}

test('an oblique lightning hit preserves the ray distance while its surface glow lies flush against the wall or ramp',()=>{
 const environment={colliders:[{id:'wall',minX:-30,maxX:30,minY:90,maxY:120,minZ:-8,maxZ:-7}]};
 const direction={x:.7,y:0,z:-1},plain=traceWorldRay(BASE,direction,28,environment),wall=traceWorldRay(BASE,direction,28,environment,true);
 assert.equal(wall.distance,plain.distance);near(wall.contact.z,-7);assert.deepEqual(wall.normal,{x:0,y:0,z:1});
 const p=aim(player(),-.6),action=cast(p,'lightning'),h=setup(p,[],environment);h.tick(action.effectAt);
 assert.equal(h.events.length,1);near(h.events[0].position.z,-7);assert.deepEqual(h.events[0].normal,wall.normal);
 assert.deepEqual(publicElementCombat(h.state).flashes[0].contact,h.events[0].position);
 const ramp={walkSurfaces:[{id:'ramp',vertices:[[-10,97,-10],[10,101,-10],[10,101,10],[-10,97,10]]}]};
 const land=traceWorldRay({x:0,y:104,z:0},{x:.4,y:-1,z:.3},20,ramp,true);
 assert.equal(land.id,'ramp');near(land.contact.y,99+.2*land.contact.x);
 near(land.normal.x,-.2/Math.hypot(1,.2));near(land.normal.y,1/Math.hypot(1,.2));near(land.normal.z,0);
});

test('fire has actual windup and travels 24m/s instead of hitting its distant aim immediately',()=>{
 const p=aim(player()),a=cast(p,'fire'),h=setup(p,[target('far')]);
 h.tick(a.effectAt-.001);assert.equal(h.state.projectiles.length,0);assert.equal(h.hits.length,0);
 h.tick(a.effectAt);assert.equal(h.state.projectiles.length,1);near(h.state.projectiles[0].position.z,0);assert.equal(h.hits.length,0);
 h.tick(a.effectAt+.1);near(h.state.projectiles[0].position.z,-2.4);assert.equal(h.hits.length,0);
 h.tick(a.effectAt+.5);assert.equal(h.hits.length,1);assert.equal(h.hits[0].targetId,'far');assert.equal(h.state.projectiles.length,0);
 assert.ok(h.hits[0].time>a.effectAt+.3);assert.ok(h.hits[0].position.z>-9);
});

test('actual moving-player inputs rotate aim during windup; the released shot uses current hand position and yaw/pitch',()=>{
 let p=aim(player()),a=cast(p,'fire');
 const controls={seq:1,forward:0,strafe:1,lift:0,sprint:false,yaw:0,pitch:0,aimYaw:-Math.PI/2,aimPitch:.25};
 p=advanceWorldPlayerToTime(p,controls,.2,{});p=advanceWorldPlayerToTime(p,{...controls,seq:2},.4,{});p=advanceWorldPlayerToTime(p,{...controls,seq:3},a.effectAt,{});
 assert.ok(p.position.x>1.9);assert.ok(p.position.z===0);assert.equal(p.action.direction.z<1e-8,true);
 const d=worldLookDirection(controls.aimYaw,controls.aimPitch),origin={x:p.position.x,y:p.position.y+1.3,z:p.position.z},t=target('new-aim',{x:origin.x+d.x*8,y:origin.y+d.y*8,z:origin.z+d.z*8}),h=setup(p,[t,target('old-aim')]);
 h.tick(a.effectAt);const orb=h.state.projectiles[0];near(orb.origin.x,origin.x);near(orb.direction.x,d.x);near(orb.direction.y,d.y);near(orb.direction.z,d.z);
 h.tick(a.effectAt+.45);assert.deepEqual(h.hits.map(x=>x.targetId),['new-aim']);
});

test('a delayed authority tick catches up at most 120ms from the real release, never full windup distance',()=>{
 const p=aim(player()),a=cast(p,'fire'),h=setup(p,[target('far')]);h.tick(a.effectAt+.3);
 assert.equal(h.hits.length,0);assert.equal(h.state.projectiles.length,1);near(h.state.projectiles[0].travelled,24*.12);
});

test('a delayed release keeps its action direction even if a later view has already arrived',()=>{
 const p=aim(player(),Math.PI),a=cast(p,'water'),h=setup(p);
 p.aimYaw=0;
 h.tick(a.effectAt+.03);
 near(h.state.projectiles[0].direction.z,1);
 near(h.state.projectiles[0].position.z,ELEMENT_PROJECTILES.water.speed*.03);
});

test('authored thin wall blocks a swept projectile even across a long server tick',()=>{
 const wall={id:'thin-arch-wall',gameBounds:{minX:-2,maxX:2,minY:99,maxY:104,minZ:-4.03,maxZ:-4}},p=aim(player()),a=cast(p,'fire'),h=setup(p,[target('behind-wall')],{colliders:[wall]});
 h.tick(a.effectAt);const r=h.tick(a.effectAt+.8);assert.equal(r.hits.length,0);assert.equal(h.state.projectiles.length,0);
 assert.equal(r.events.length,1);assert.equal(r.events[0].type,'impact');near(r.events[0].position.z,-4+ELEMENT_PROJECTILES.fire.radius);
});

test('projectile volume hits an edge wall even when its centre ray clears it',()=>{
 const wall={id:'corner',gameBounds:{minX:.15,maxX:1,minY:100,maxY:103,minZ:-4.1,maxZ:-4}},p=aim(player()),a=cast(p,'fire'),h=setup(p,[target('behind-edge')],{colliders:[wall]});
 h.tick(a.effectAt);h.tick(a.effectAt+.5);assert.equal(h.hits.length,0);assert.equal(h.events.length,1);near(h.events[0].position.z,-4);
});

test('nearest target consumes the projectile; subsequent frames cannot duplicate the hit or respawn one action',()=>{
 const p=aim(player()),a=cast(p,'water'),h=setup(p,[target('far',{x:0,y:101.3,z:-10}),target('near',{x:0,y:101.3,z:-5})]);
 h.tick(a.effectAt);for(let i=1;i<=30;i++)h.tick(a.effectAt+i*.05);
 assert.deepEqual(h.hits.map(x=>x.targetId),['near']);assert.equal(new Set(h.hits.map(x=>x.projectileId)).size,1);assert.equal(h.state.projectiles.length,0);
});

test('range expiration is harmless and an authored deck blocks a downward projectile',()=>{
 const p=aim(player(),0,-Math.PI/2),a=cast(p,'fire'),h=setup(p,[target('underground',{x:0,y:-20,z:0})]);
 h.tick(a.effectAt);h.tick(a.effectAt+1.3);assert.equal(h.hits.length,0); // range 30 cannot reach ground from y=101
 assert.equal(h.state.projectiles.length,0);assert.equal(h.events.length,0);
 // Move to a real authored elevated deck instead of inventing a physics floor.
 const q=aim(player('deck',{x:0,y:12,z:0}),0,-Math.PI/2),b=cast(q,'fire'),deck={id:'real-test-deck',gameVertices:[[-5,10,-5],[5,10,-5],[5,10,5],[-5,10,5]]},g=setup(q,[target('under-deck',{x:0,y:8,z:0})],{walkSurfaces:[deck]});
 g.tick(b.effectAt);g.tick(b.effectAt+.4);assert.equal(g.hits.length,0);assert.equal(g.events.length,1);assert.ok(g.events[0].position.y>=9.8);
});

test('water extinguishes a burning target into one steam reaction, preserving wet status',()=>{
 const p=aim(player()),t=target('guard',{x:0,y:101.3,z:-5}),h=setup(p,[t]);shoot(h,p,'fire',0);assert.ok(h.hits[0].status.burningUntil>h.state.time);
 shoot(h,p,'water');assert.equal(h.hits.length,2);assert.equal(h.hits[1].reaction,'steam');assert.equal(h.hits[1].status.burningUntil,0);assert.ok(h.hits[1].status.wetUntil>h.state.time);assert.equal(h.state.reactions.filter(r=>r.type==='steam').length,1);
});

test('a wet target hit by fire produces steam and consumes wetness rather than igniting',()=>{
 const p=aim(player()),h=setup(p,[target('guard',{x:0,y:101.3,z:-5})]);shoot(h,p,'water',0);shoot(h,p,'fire');const hit=h.hits.at(-1);
 assert.equal(hit.reaction,'steam');assert.equal(hit.status.wetUntil,0);assert.equal(hit.status.burningUntil,0);
});

test('opposing moving fire and water orbs collide into spatial steam before either reaches a player',()=>{
 const p=aim(player('fire')),q=aim(player('water',{x:0,y:100,z:-12}),Math.PI),a=cast(p,'fire',.2),b=cast(q,'water',0),h=setup(p,[target('beyond',{x:0,y:101.3,z:-20})]);
 near(a.effectAt,b.effectAt);h.players.set(q.id,q);h.tick(a.effectAt);assert.equal(h.state.projectiles.length,2);h.tick(a.effectAt+.5);
 assert.equal(h.hits.length,0);assert.equal(h.state.projectiles.length,0);const steam=h.state.reactions.find(x=>x.type==='steam');assert.ok(steam);assert.ok(steam.position.z< -5&&steam.position.z> -8);assert.deepEqual(new Set(steam.actorIds),new Set(['fire','water']));
});

test('wet lightning chains only to two nearby visible wet foes, not a dry or wall-occluded target',()=>{
 const p=aim(player()),a=target('primary',{x:0,y:101.3,z:-6}),b=target('wet-close',{x:2,y:101.3,z:-6}),c=target('wet-next',{x:-3,y:101.3,z:-6}),dry=target('dry',{x:1,y:101.3,z:-8}),hidden=target('wet-hidden',{x:0,y:101.3,z:-10}),h=setup(p,[a,b,c,dry,hidden],{colliders:[{id:'chain-wall',gameBounds:{minX:-.5,maxX:.5,minY:100,maxY:103,minZ:-8.6,maxZ:-8.4}}]});
 for(const t of[a,b,c,hidden])h.state.statuses.set('shared:'+t.id,{wetUntil:10,burningUntil:0,frozenUntil:0,exposedUntil:0,lastReactionAt:-Infinity});
 const action=cast(p,'lightning');h.tick(action.effectAt);assert.deepEqual(h.hits.map(x=>x.targetId),['primary','wet-close','wet-next']);assert.ok(h.hits.every(x=>x.damage===Math.round(18*1.35)&&x.reaction==='conduct'));assert.equal(h.state.flashes.filter(x=>x.id.includes(':chain:')).length,2);
});

test('lightning chain traces a wall even when the target is within five metres and wet',()=>{
 const p=aim(player()),a=target('primary',{x:0,y:101.3,z:-6}),b=target('hidden',{x:3,y:101.3,z:-6}),h=setup(p,[a,b],{colliders:[{id:'side-wall',gameBounds:{minX:1,maxX:1.1,minY:100,maxY:103,minZ:-7,maxZ:-5}}]});
 for(const t of[a,b])h.state.statuses.set('shared:'+t.id,{wetUntil:10,burningUntil:0,frozenUntil:0,exposedUntil:0,lastReactionAt:-Infinity});const action=cast(p,'lightning');h.tick(action.effectAt);assert.deepEqual(h.hits.map(x=>x.targetId),['primary']);
});

test('water followed by ice freezes a real target for six seconds, and fire later melts it',()=>{
 const p=aim(player()),h=setup(p,[target('guard',{x:0,y:101.3,z:-5})]);shoot(h,p,'water',0);shoot(h,p,'ice');const frozen=h.hits.at(-1);
 assert.equal(frozen.reaction,'freeze');near(frozen.status.frozenUntil,frozen.time+6);assert.equal(frozen.status.wetUntil,0);
 shoot(h,p,'fire');assert.equal(h.hits.at(-1).reaction,'melt');assert.equal(h.hits.at(-1).status.frozenUntil,0);
});

test('team 0 and numeric/string team ids cannot friendly-fire or receive chain lightning',()=>{
 for(const team of[0,1,'blue'])for(const targetTeam of[team,String(team)]){
  const p=aim(player());p.arena={team};const friend=target('friend',{x:0,y:101.3,z:-4},{arenaTeam:targetTeam,playerId:'friend'}),enemy=target('enemy',{x:0,y:101.3,z:-8},{arenaTeam:'opponent',playerId:'enemy'}),h=setup(p,[friend,enemy]);
  for(const t of[friend,enemy])h.state.statuses.set('shared:'+t.id,{wetUntil:10,burningUntil:0,frozenUntil:0,exposedUntil:0,lastReactionAt:-Infinity});const a=cast(p,'lightning');h.tick(a.effectAt);assert.deepEqual(h.hits.map(x=>x.targetId),['enemy']);
 }
});

test('private challenge targets belong to their actor; harmless scenery and the caster are never damageable',()=>{
 const p=aim(player()),a=cast(p,'fire'),h=setup(p,[target('own-body',{x:0,y:101.3,z:-1},{playerId:p.id}),target('other-instance',{x:0,y:101.3,z:-2},{ownerId:'other'}),target('mossling',{x:0,y:101.3,z:-3},{combattable:false}),target('my-vine',{x:0,y:101.3,z:-8},{ownerId:p.id})]);
 h.tick(a.effectAt);h.tick(a.effectAt+.5);assert.deepEqual(h.hits.map(x=>x.targetId),['my-vine']);assert.equal(h.state.statuses.has('other:other-instance'),false);
});

test('teleport epoch changes cancel in-flight projectiles, including a caster whose initial epoch was absent',()=>{
 for(const initial of[undefined,0,7]){
  const p=aim(player());if(initial!==undefined)p.travelEpoch=initial;const a=cast(p,'fire'),h=setup(p,[target('guard')]);h.tick(a.effectAt);h.tick(a.effectAt+.1);assert.equal(h.state.projectiles.length,1);
  p.travelEpoch=(initial??0)+1;p.position={x:100,y:100,z:100};p.action=null;h.tick(a.effectAt+.6);assert.equal(h.state.projectiles.length,0);assert.equal(h.hits.length,0);
 }
});

test('boarding a ride or leaving the room cancels existing projectiles before they can deal remote damage',()=>{
 for(const mode of['ride','leave']){
  const p=aim(player()),a=cast(p,'fire'),h=setup(p,[target('guard')]);h.tick(a.effectAt);if(mode==='ride')p.ride={id:'coaster'};else h.players.delete(p.id);h.tick(a.effectAt+.6);assert.equal(h.state.projectiles.length,0);assert.equal(h.hits.length,0);
 }
});

test('invalid action ids, clocks, prototype elements and cancelled actions cannot create or poison a projectile',()=>{
 const invalid=[{id:undefined},{id:null},{id:''},{id:'  '},{id:5},{id:{}},{id:'x'.repeat(257)},{effectAt:NaN},{effectAt:undefined},{effectAt:Infinity},{element:'constructor'},{element:'__proto__'},{cancelled:true}];
 for(const patch of invalid){const p=aim(player()),a=cast(p,'fire'),h=setup(p);Object.assign(a,patch);assert.doesNotThrow(()=>h.tick(.6));assert.equal(h.state.projectiles.length,0);assert.equal(h.state.flashes.length,0);assert.equal(h.state.seen.size,0);}
 const p=aim(player()),a=cast(p,'fire'),h=setup(p);h.tick(a.effectAt+.5);assert.equal(h.state.projectiles.length,0);assert.equal(h.state.seen.size,0);
});

test('public combat snapshots clone coordinates and reactions without exposing internal maps or owner epochs',()=>{
 const p=aim(player()),a=cast(p,'fire'),h=setup(p);h.tick(a.effectAt);const snap=publicElementCombat(h.state);assert.equal(snap.statuses,undefined);assert.equal(snap.seen,undefined);assert.equal(snap.projectiles[0].travelEpoch,undefined);
 snap.projectiles[0].position.z=999;snap.projectiles[0].origin.y=-999;snap.projectiles[0].direction.x=777;near(h.state.projectiles[0].position.z,0);near(h.state.projectiles[0].origin.y,101.3);near(h.state.projectiles[0].direction.x,0);
 h.tick(a.effectAt+.1);const time=h.state.time;assert.deepEqual(h.tick(time-1),{hits:[],events:[]});assert.equal(h.state.time,time);assert.deepEqual(h.tick(NaN),{hits:[],events:[]});assert.equal(ELEMENT_PROJECTILES.fire.speed,24);
});
