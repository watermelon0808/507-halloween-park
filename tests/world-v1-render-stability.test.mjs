import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createShadowGrid,updateFixedLightPool,calibratedEmission,calibrateOrdinaryLampMarker} from '../src/world-v1/render-stability.js';

test('small lateral camera motion keeps the world shadow plane on the same texels without changing sun direction',()=>{
 const offset=new THREE.Vector3(-180,344,120),grid=createShadowGrid(offset,170,170,2048,2048),point=new THREE.Vector3(18,6,-80),anchor=new THREE.Vector3();
 grid.snap(point,anchor);
 const p=anchor.clone().addScaledVector(grid.right,grid.texelX*.4).addScaledVector(grid.up,-grid.texelY*.4),next=grid.snap(p,new THREE.Vector3());
 assert.ok(Math.abs(next.dot(grid.right)-anchor.dot(grid.right))<1e-10);assert.ok(Math.abs(next.dot(grid.up)-anchor.dot(grid.up))<1e-10);
 const depthMove=grid.snap(p.clone().addScaledVector(grid.direction,15),new THREE.Vector3());
 assert.ok(Math.abs(depthMove.dot(grid.right)-anchor.dot(grid.right))<1e-10);assert.ok(Math.abs(depthMove.dot(grid.up)-anchor.dot(grid.up))<1e-10);assert.ok(Math.abs(depthMove.clone().sub(next).dot(grid.direction)-15)<1e-10);
 for(const camera of [new THREE.Vector3(0,4,-80),new THREE.Vector3(165,105,-800),new THREE.Vector3(330,-35,-68)]){
  const snapped=grid.snap(camera,new THREE.Vector3()),error=snapped.clone().sub(camera);
  assert.ok(Math.abs(error.dot(grid.right))<=grid.texelX/2+1e-10);assert.ok(Math.abs(error.dot(grid.up))<=grid.texelY/2+1e-10);assert.ok(Math.abs(error.dot(grid.direction))<1e-10);
  const actualSunDirection=snapped.clone().add(offset).sub(snapped).normalize();assert.ok(actualSunDirection.distanceTo(grid.direction)<1e-10);
 }
});

test('candidate and daylight changes never alter the configured shader light count',()=>{
 const pool=Array.from({length:12},()=>new THREE.PointLight()),source={position:new THREE.Vector3(1,3,2),color:'#ffcc88',intensity:100,day:0,range:18,landmark:false};
 for(const count of [0,1,5,12,2,0])for(const blend of [0,.1,1]){
  const stats=updateFixedLightPool(pool,Array.from({length:count},(_,i)=>({...source,landmark:i===0})),8,blend,blend>.02);
  assert.equal(pool.filter(l=>l.visible).length,8);assert.equal(stats.slots,8);assert.equal(stats.active,blend>0?Math.min(8,count):0);assert.ok(pool.filter(l=>l.visible&&l.intensity>0).length<=8);
  for(let i=Math.min(count,8);i<12;i++)assert.equal(pool[i].intensity,0);
 }
 updateFixedLightPool(pool,[source],4,1,true);assert.equal(pool.filter(l=>l.visible).length,4);
 updateFixedLightPool(pool,[],12,1,true);assert.equal(pool.filter(l=>l.visible).length,12);assert.ok(pool.every(l=>l.intensity===0));
});

test('only explicitly classified ordinary lamp diffusers receive an emissive ceiling',()=>{
 for(const blend of [0,.5,1]){
  assert.ok(calibratedEmission(4.5,blend,true)<=2);assert.equal(calibratedEmission(4.5,blend,false),4.5*(.15+1.95*blend));
 }
 assert.equal(calibratedEmission(8,1,false),16.8);assert.ok(calibratedEmission(.5,0,true)<calibratedEmission(.5,1,true));
});

test('only the exact common promenade fixture receives the Cycles-to-WebGL power conversion',()=>{
 const marker={id:'socket-common-26',sourceObject:'Carnival promenade lantern',candela:450,dayCandela:30,range:18};
 const calibrated=calibrateOrdinaryLampMarker(marker);
 assert.equal(calibrated.candela,45);assert.equal(calibrated.dayCandela,5);assert.equal(calibrated.range,18);assert.equal(marker.candela,450);
 for(const other of [{...marker,id:'ghost-26'},{...marker,id:'socket-sky-26'},{...marker,sourceObject:'magical lantern spirit'},{...marker,id:'icon-common-light'}])assert.equal(calibrateOrdinaryLampMarker(other),other);
});

test('only the four actual coaster platform sockets receive the canopy calibration',()=>{
 for(let i=0;i<4;i++){
  const marker={id:'fixture-coaster-platform-'+i,sourceObject:'W1_PRACTICAL_coaster-platform-'+i,candela:250,dayCandela:30,range:18,binding:{ride:'coaster',node:'W1 coaster passenger station'}};
  const result=calibrateOrdinaryLampMarker(marker);assert.equal(result.candela,20);assert.equal(result.dayCandela,2);assert.equal(result.range,18);assert.equal(result.binding,marker.binding);assert.equal(marker.candela,250);
  for(const other of [{...marker,sourceObject:'magic effect'},{...marker,id:'fixture-coaster-platform-4'},{...marker,binding:{ride:'pirate',node:'W1 coaster passenger station'}},{...marker,binding:{ride:'coaster',node:'some other node'}},{...marker,id:'icon-coaster-platform-0'}])assert.equal(calibrateOrdinaryLampMarker(other),other);
 }
});

test('authored inner-gate lamps retain stone detail without changing unrelated spell or architectural light contracts',()=>{
 for(const [source,expected]of [['E2_ticket_house_east front opening interior light_socket',35],['E2_ticket_house_west front opening interior light_socket',35],['E2 E2_ticket_house_east wall lantern light_socket',28],['E2 E2_shop_APOTHECARY wall lantern light_socket',28],['E2 gate lantern light_socket.001',55]]){
  const marker={id:'socket-common-4',sourceObject:source,candela:450,dayCandela:30,range:18},result=calibrateOrdinaryLampMarker(marker);assert.equal(result.candela,expected);assert.equal(result.dayCandela,4);assert.equal(result.range,18);assert.equal(marker.candela,450);
  assert.equal(calibrateOrdinaryLampMarker({...marker,id:'fire-skill'}).candela,450);
 }
});

test('queue/stair calibration preserves festival, ghost, skill and unrelated regional light strengths',()=>{
 for(const suffix of ['queue-left','queue-right','stair-side']){const marker={id:'fixture-coaster-'+suffix,sourceObject:'W1_PRACTICAL_coaster-'+suffix,candela:450,dayCandela:30};const result=calibrateOrdinaryLampMarker(marker);assert.equal(result.candela,45);assert.equal(result.dayCandela,5);assert.equal(marker.candela,450);assert.equal(calibrateOrdinaryLampMarker({...marker,candela:12,dayCandela:1}).candela,12);}
 for(const marker of [{id:'festival-coaster-246',candela:45},{id:'ghost-light',candela:500},{id:'fire-skill',candela:900},{id:'fixture-sky-platform-0',sourceObject:'W1_PRACTICAL_sky-platform-0',candela:250},{id:'fixture-coaster-queue-left',sourceObject:'wrong source',candela:450}])assert.equal(calibrateOrdinaryLampMarker(marker),marker);
});

test('all authored regional ordinary fixtures use the WebGL calibration while effects retain their intended powers',()=>{
 const examples=[['socket-ocean-2','R4 M2_socket-ocean-2 transmitting downward glass-X.001',75,18],['socket-underground-1','R4 M2_socket-underground-1 transmitting downward glass-X.001',90,25],['fixture-ocean-palace-west','R4 M2_fixture-ocean-palace-west transmitting downward glass-X.001',75,18],['socket-academy-2','Academy shielded courtyard lamp',35,5],['fixture-sky-observatory-east','W1_PRACTICAL_sky-observatory-east',65,5]];
 for(const[id,sourceObject,power,day]of examples){const marker={id,sourceObject,candela:4000,dayCandela:30},result=calibrateOrdinaryLampMarker(marker);assert.equal(result.candela,power);assert.equal(result.dayCandela,day);assert.equal(marker.candela,4000);assert.equal(calibrateOrdinaryLampMarker({...marker,sourceObject:'different magical fixture'}).candela,4000);}
});
