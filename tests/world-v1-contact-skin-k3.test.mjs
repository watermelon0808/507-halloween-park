import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {advanceWorldPlayer,createWorldPlayer,getWorldSurface,resolveWorldStep} from '../src/world-v1/game-rules.js';
import {getWorldEnvironment} from '../src/world-v1/environment.js';
import {manifestEnvironment} from '../tools/lib/world-v1-manifest-environment.mjs';

const world=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/world.json',import.meta.url))),environment=getWorldEnvironment(manifestEnvironment(world,fileURLToPath(new URL('..',import.meta.url))),'day');
const fixture=JSON.parse(fs.readFileSync(new URL('fixtures/k3-native-ticket-phantom-contact.json',import.meta.url)));
const floor={id:'floor',gameVertices:[[-3,4,-84],[3,4,-84],[3,4,-78],[-3,4,-78]]},neutral={seq:1,forward:0,strafe:0,lift:0,yaw:0,pitch:0,sprint:false};

test('actual84.982 authority and84.9877002/84.9997003 replay cannot ground a foot78.789mm above the real slab',()=>{
 let p=structuredClone(fixture.beforePlayer);
 p=advanceWorldPlayer(p,fixture.input,fixture.firstReplayAt-p.updatedAt,fixture.firstReplayAt,environment);
 const support=getWorldSurface(p.position,{...environment,solidSupports:true,solidStepUp:0});
 assert.equal(support.id,'w1:common:authored structural piece E2_ticket_house_east raised stone footing:2098');
 assert.ok(p.position.y-support.height>.078&&p.position.y-support.height<.080);
 assert.equal(p.grounded,false);assert.ok(p.velocity.y<-4);
 const first={...p.position};p=advanceWorldPlayer(p,fixture.input,fixture.secondReplayAt-p.updatedAt,fixture.secondReplayAt,environment);
 assert.equal(p.grounded,false);assert.ok(p.velocity.y<-4);assert.ok(first.y-p.position.y<.07);
 assert.ok(p.position.y>4.2,'A foot above the slab cannot step down to the4.06m promenade');
 assert.equal(resolveWorldStep(p.position,p.position,{...environment,airborne:true}).blocked,false);
});

test('an unsupported foot inside the old80mm range keeps gravity and is not a virtual landing',()=>{
 let p=createWorldPlayer('fall','Fall',100,{x:0,y:4.079,z:-81});p.grounded=false;p.velocity.y=-.2;
 p=advanceWorldPlayer(p,neutral,.005,100.005,{walkSurfaces:[floor]});
 assert.equal(p.grounded,false);assert.ok(p.velocity.y<-.2);assert.ok(p.position.y>4.07);
});

test('a genuine contact within the existing12mm collision skin can settle normally',()=>{
 let p=createWorldPlayer('contact','Contact',100,{x:0,y:4.011,z:-81});p.grounded=false;p.velocity.y=-.1;
 p=advanceWorldPlayer(p,neutral,.005,100.005,{walkSurfaces:[floor]});
 assert.equal(p.grounded,true);assert.equal(p.velocity.y,0);assert.equal(p.position.y,4);
});

test('a rising airborne body above contact skin keeps its upward velocity near the floor',()=>{
 let p=createWorldPlayer('rise','Rise',100,{x:0,y:4.04,z:-81});p.grounded=false;p.velocity.y=1;
 p=advanceWorldPlayer(p,neutral,.005,100.005,{walkSurfaces:[floor]});
 assert.equal(p.grounded,false);assert.ok(p.velocity.y>.8);assert.ok(p.position.y>4.04);
});
