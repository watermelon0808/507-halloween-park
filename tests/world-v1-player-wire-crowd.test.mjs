import test from 'node:test';
import assert from 'node:assert/strict';
import {playerStateForViewer} from '../src/world-v1/player-wire.js';

function fixture(count){
 const players=Array.from({length:count},(_,i)=>({id:`visitor-${i}`,name:`Visitor ${i}`,mode:'walk',travelEpoch:0,
  position:{x:i/2,y:4,z:0},appearance:{character:'visitor'},lastSeq:0}));
 const [self,peer]=players,presence={actors:new Map()},roster=players.map(({id,name})=>({id,name}));
 const frame=time=>playerStateForViewer({type:'state',players,time,hostId:self.id},self.id,{presence,roster});
 return {self,peer,frame};
}

test('a crowded room keeps self in every state and sends steady nearby peers at 10 Hz',()=>{
 const {self,peer,frame}=fixture(50);
 assert.equal(frame(100).players.length,50);
 self.lastSeq=8;peer.position.x=2;
 const next=frame(100.05);
 assert.deepEqual(next.players,[self]);assert.equal(next.playerCount,50);assert.equal(next.players[0].lastSeq,8);
 const remote=frame(100.1);
 assert.equal(remote.players.length,50);assert.equal(remote.players.find(p=>p.id===peer.id).position.x,2);
});

test('appearance, actions, ride changes, and AOI movement bypass the crowded cadence',()=>{
 const {self,peer,frame}=fixture(50);
 const other=time=>frame(time).players.find(p=>p.id===peer.id);
 const pose=frame(100);assert.equal(pose.players[0],self);
 peer.appearance={character:'visitor-female'};assert.equal(other(100.01).appearance.character,'visitor-female');
 peer.action={id:'jump-1',kind:'jump'};assert.equal(other(100.02).action.id,'jump-1');
 peer.ride={id:'carousel',phase:'boarding'};assert.equal(other(100.03).ride.phase,'boarding');
 peer.ride={...peer.ride,phase:'running'};assert.equal(other(100.04).ride.phase,'running');
 peer.mode='fly';assert.equal(other(100.05).mode,'fly');
 peer.travelEpoch=1;assert.equal(other(100.06).travelEpoch,1);
 peer.position.x=60;assert.ok(other(100.07));assert.equal(other(100.08),undefined);
 peer.position.x=101;assert.deepEqual(frame(100.09).aoi.removed,[peer.id]);
 peer.position.x=5;assert.ok(other(100.095));
});

test('five nearby players retain their full-rate updates',()=>{
 const {frame}=fixture(5);
 assert.equal(frame(100).players.length,5);
 assert.equal(frame(100.05).players.length,5);
});
