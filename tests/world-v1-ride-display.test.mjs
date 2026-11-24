import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {emptyRideCycle,rideDisplayPose} from '../src/world-v1/ride-display.js';
import {getRideClipElapsed,withMainParkRidePlayback} from '../src/world-v1/ride-playback.js';
import {getRideSeatPose,worldDistance} from '../src/world-v1/game-rules.js';
const rides=JSON.parse(fs.readFileSync(new URL('../assets/world-v1/rides/layout.json',import.meta.url))).rides;
test('four actual rides animate with no room state and close every restraint during empty operation',()=>{
 for(const def of Object.values(rides)){
  assert.notEqual(rideDisplayPose(def,null,2).clipTime,rideDisplayPose(def,null,3).clipTime);
  assert.equal(rideDisplayPose(def,null,3).gateOpen,0);
  const t=def.duration+2;assert.equal(rideDisplayPose(def,null,t).gateOpen,1);
  assert.equal(rideDisplayPose(def,null,t).clipTime,def.duration);
 }
});
test('an arriving passenger waits for the current empty run to finish, never teleports a moving train to frame zero',()=>{
 const def=rides.coaster,requestAt=17,park=emptyRideCycle(def,requestAt).parkAt,r={phase:'boarding',emptyRunEndAt:park,startAt:park+12};
 assert.equal(park,90);assert.equal(rideDisplayPose(def,r,18).clipTime,18);
 assert.equal(rideDisplayPose(def,r,park-.01).gateOpen,0);
 assert.equal(rideDisplayPose(def,r,park+1).clipTime,0);
 assert.equal(rideDisplayPose(def,r,park+1).gateOpen,1);
 r.phase='running';assert.equal(rideDisplayPose(def,r,r.startAt+5).clipTime,5);
 r.phase='idle';r.idleSince=200;assert.equal(rideDisplayPose(def,r,201).clipTime,1);
});

test('shorter scenic rides ease from and back to their authored stations with the seats and model aligned',()=>{
  for(const [id,duration] of Object.entries({ferris:33,carousel:28})){
    const original=rides[id],def=withMainParkRidePlayback(id,original);
    assert.equal(def.duration,duration);
    assert.equal(getRideClipElapsed(def,0),0);
    assert.equal(getRideClipElapsed(def,duration),original.duration);
    const at=time=>getRideClipElapsed(def,time);
    assert.ok(at(.2)-at(.1)<(at(11)-at(10))*.01);
    assert.ok(at(11)-at(10)>1);
    assert.ok(at(duration-.1)-at(duration-.2)<(at(11)-at(10))*.01);
    for(const time of [0,.35,5.6,11.3,duration-.15,duration]){
      const display=rideDisplayPose(def,{phase:'running',startAt:100},100+time);
      assert.equal(display.gateOpen,0);
      for(const seat of def.seats){
        const rendered=getRideSeatPose(original,seat.index,display.clipTime);
        const rider=getRideSeatPose(def,seat.index,time);
        assert.ok(worldDistance(rendered.position,rider.position)<.002);
        assert.ok(worldDistance(rendered.eye,rider.eye)<.002);
      }
    }
  }
});

test('pirate swing gains speed and amplitude over several rounds and returns to the same physical station',()=>{
  const original=rides.pirate,def=withMainParkRidePlayback('pirate',original);
  const station=getRideSeatPose(original,0,0),start=getRideSeatPose(def,0,0),end=getRideSeatPose(def,0,def.duration);
  assert.ok(worldDistance(station.position,start.position)<.002);
  assert.deepEqual(start.position,end.position);
  let lastAngle=0,lastDirection=0,turns=0;
  const peakByStage=[0,0,0],speedByStage=[0,0,0];
  for(let i=1;i<=Math.floor(def.duration*20);i++){
    const elapsed=i/20,pose=getRideSeatPose(def,0,elapsed),angle=Math.atan2(pose.up.x,pose.up.y),change=angle-lastAngle;
    const clip=rideDisplayPose(def,{phase:'running',startAt:0},elapsed).clipTime;
    assert.ok(worldDistance(pose.position,getRideSeatPose(original,0,clip).position)<1e-8);
    const stage=elapsed<7.6?0:elapsed>def.duration-6.5?2:1;
    peakByStage[stage]=Math.max(peakByStage[stage],Math.abs(angle));
    speedByStage[stage]=Math.max(speedByStage[stage],Math.abs(change*20));
    if(Math.abs(change)>1e-7){const sign=Math.sign(change);if(lastDirection&&sign!==lastDirection)turns++;lastDirection=sign;}
    lastAngle=angle;
  }
  assert.ok(turns>=12);
  assert.ok(peakByStage[1]>.80&&peakByStage[1]<.86);
  assert.ok(peakByStage[1]>peakByStage[0]*2.5&&peakByStage[1]>peakByStage[2]*2);
  assert.ok(speedByStage[1]>speedByStage[0]*3&&speedByStage[1]>speedByStage[2]*2);
});
