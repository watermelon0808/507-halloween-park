import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Euler,Vector3,Group,Mesh,BoxGeometry,MeshBasicMaterial,Raycaster} from 'three';
import {createRideCamera,getBoundedRideSeat,rideRecallOpacity,isCameraObstacle} from '../src/world-v1/ride-camera.js';

const seat=(yaw=0,pitch=0,roll=0)=>({yaw,rotation:new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ')).toArray()});
const ride=(phase='boarding',extra={})=>({id:'coaster',seatIndex:0,boardAt:10,startAt:20,phase,...extra});

test('coaster enters first person once after full seating and respects subsequent V or a pre-seat manual choice',()=>{
 const c=createRideCamera();assert.equal(c.update(ride(),null,.02).autoFirstPerson,false);assert.equal(c.update(ride('seated'),seat(),.02).autoFirstPerson,true);c.manualView(ride('seated'));
 for(const r of [ride('seated',{startAt:21}),ride('running'),ride('running')])assert.equal(c.update(r,seat(),.02).autoFirstPerson,false);
 c.update(null,null,.02);assert.equal(c.update(ride('seated',{boardAt:80}),seat(),.02).autoFirstPerson,true);
 const manual=createRideCamera();manual.update(ride(),null,.02);manual.manualView(ride());assert.equal(manual.update(ride('seated'),seat(),.02).autoFirstPerson,false);
 const ferris=createRideCamera();assert.equal(ferris.update({...ride('seated'),id:'ferris'},seat(),.02).autoFirstPerson,false);
});

test('seated head offsets cross 2pi without a full revolution and do not alter the vehicle quaternion',()=>{
 const c=createRideCamera(),r=ride('running'),s=seat(1.4,.5,.3),q=new Quaternion();c.update(r,s,.02);c.orientation(s,false,q);assert.ok(q.angleTo(new Quaternion().fromArray(s.rotation))<1e-7);
 c.turn(Math.PI*2-.01,0);const before=c.orientation(s,false,new Quaternion());c.turn(.02,0);const after=c.orientation(s,false,new Quaternion());assert.ok(Math.abs(before.angleTo(after)-.02)<1e-6);assert.ok(Math.abs(c.stats().yaw-.01)<1e-8);assert.deepEqual(s,seat(1.4,.5,.3));
 const sign={...s,rotation:s.rotation.map(v=>-v)};assert.ok(c.orientation(s,false,new Quaternion()).angleTo(c.orientation(sign,false,new Quaternion()))<1e-7);
});

test('coaster chase heading follows the short yaw arc and reduced motion keeps a level reference',()=>{
 const c=createRideCamera(),r=ride('running');c.update(r,seat(3.13,0,.8),.02);const before=c.chaseDirection(new Vector3());c.update(r,seat(-3.13,0,-.8),.02);const after=c.chaseDirection(new Vector3());assert.ok(before.angleTo(after)<.03);
 const q=c.orientation(seat(-3.13,0,-.8),true,new Quaternion());assert.ok(new Vector3(0,1,0).applyQuaternion(q).distanceTo(new Vector3(0,1,0))<1e-7);c.turn(.2,.3);assert.ok(c.stats().yaw>.19);assert.ok(c.stats().pitch>.29);
 assert.equal(c.update({...r,phase:'exiting'},null,.02).left,true);assert.equal(c.turn(1,1),false);assert.equal(c.update(null,null,.02).left,false);
});

test('camera obstruction skips only the occupied vehicle and still sees station/tunnel and hidden phase rules',()=>{
 const root=new Group(),train=new Group(),station=new Group(),car=new Mesh(new BoxGeometry(),new MeshBasicMaterial()),roof=new Mesh(new BoxGeometry(),new MeshBasicMaterial());root.add(train,station);train.add(car);station.add(roof);root.updateMatrixWorld(true);
 assert.equal(isCameraObstacle(car,train),false);assert.equal(isCameraObstacle(roof,train),true);station.visible=false;assert.equal(isCameraObstacle(roof,train),false);station.visible=true;
 const ray=new Raycaster(new Vector3(0,0,3),new Vector3(0,0,-1));const hit=ray.intersectObjects([car,roof],false).find(h=>isCameraObstacle(h.object,train));assert.equal(hit.object,roof);
});

test('early return fades before server relocation, stays opaque through it and recovers on the absolute timeline',()=>{
 const a={kind:'ride-recall',startAt:100,effectAt:100.35,recoverAt:100.7,endAt:101.1};assert.equal(rideRecallOpacity(a,99),0);assert.equal(rideRecallOpacity(a,100),0);assert.ok(Math.abs(rideRecallOpacity(a,100.175)-.5)<1e-8);assert.equal(rideRecallOpacity(a,100.4),1);assert.equal(rideRecallOpacity(a,100.7),1);assert.ok(Math.abs(rideRecallOpacity(a,100.9)-.5)<1e-8);assert.equal(rideRecallOpacity(a,101.1),0);assert.equal(rideRecallOpacity(null,101),0);
});

test('camera and seated avatars stop with the rendered cycle while waiting for the server end snapshot',()=>{
 const sample=(time,x)=>({time,foot:{x,y:0,z:0},eye:{x,y:1.6,z:0},rotation:[0,0,0,1],forward:{x:0,y:0,z:-1},up:{x:0,y:1,z:0}}),def={duration:10,seats:[{index:0,samples:[sample(0,0),sample(5,5),sample(10,0)]}]};
 assert.ok(getBoundedRideSeat(def,0,9.99).position.x>0);for(const time of [10,10.025,10.049,10.2])assert.equal(getBoundedRideSeat(def,0,time).position.x,0);assert.equal(getBoundedRideSeat(def,0,-.1).position.x,0);
});
