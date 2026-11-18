import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldSessionIdentity} from '../src/world-v1/session-identity.js';
const packet=(id,extra={})=>({type:'welcome',id,selfId:id,room:'CLASS507',serverInstanceId:'server-A',roomInstanceId:'room-A',hostId:id,isHost:true,time:10,players:[{id}],...extra});

test('a new connection owns only its own welcome and retiring it clears its host role',()=>{
 const identity=createWorldSessionIdentity();let retired=0;
 const one=identity.begin({},'CLASS507',{onSuperseded:()=>retired++});assert.equal(identity.acceptSnapshot(one,packet('one')).isHost,true);
 const two=identity.begin({},'CLASS507');assert.equal(retired,1);assert.equal(identity.stats().ownId,null);assert.equal(identity.stats().isHost,false);
 assert.equal(identity.acceptSnapshot(one,packet('old')).accepted,false);assert.equal(identity.close(one),false);
 const guest=packet('two',{hostId:'host',isHost:false,players:[{id:'two'},{id:'host'}]});assert.equal(identity.acceptSnapshot(two,guest).ownId,'two');assert.equal(identity.stats().isHost,false);
 assert.equal(identity.close(two),true);assert.deepEqual({...identity.stats(),generation:0},{connected:false,generation:0,ownId:null,hostId:null,isHost:false,room:null,serverInstanceId:null,roomInstanceId:null});
});

test('foreign self IDs, room/backend instance changes and contradictory host flags are rejected before mutation',()=>{
 for(const bad of [{selfId:'other'},{room:'OTHER'},{serverInstanceId:'server-B'},{roomInstanceId:'room-B'},{isHost:false},{hostId:'absent'}]){
  const identity=createWorldSessionIdentity(),token=identity.begin({},'CLASS507');assert.equal(identity.acceptSnapshot(token,packet('one')).accepted,true);
  const before=identity.stats(),result=identity.acceptSnapshot(token,{...packet('one'),type:'state',time:11,...bad});assert.equal(result.accepted,false,JSON.stringify(bad));assert.equal(result.fatal,true);assert.deepEqual(identity.stats(),before);
 }
});

test('welcome requires a single real own player, accepts legacy fields and ignores states before welcome',()=>{
 const identity=createWorldSessionIdentity(),token=identity.begin({},'CLASS507');assert.equal(identity.acceptSnapshot(token,{...packet('a'),type:'state'}).reason,'state-before-welcome');
 for(const players of [[],[{id:'other'}],[{id:'a'},{id:'a'}]])assert.equal(identity.acceptSnapshot(token,packet('a',{players})).accepted,false);
 const legacy={type:'welcome',id:'a',room:'CLASS507',hostId:'a',players:{a:{id:'a'}},time:10};assert.equal(identity.acceptSnapshot(token,legacy).accepted,true);
 assert.equal(identity.acceptSnapshot(token,legacy).reason,'duplicate-welcome');
 assert.equal(identity.acceptSnapshot(token,{type:'state',players:[{id:'a'},{id:'b'}],hostId:'b',time:11}).isHost,false);
 assert.equal(identity.acceptSnapshot(token,{type:'state',players:[{id:'a'}],hostId:'a',time:10}).reason,'older-snapshot');assert.equal(identity.stats().isHost,false);
});

test('host handoff is accepted only from the current authoritative snapshot and changes no own identity',()=>{
 const identity=createWorldSessionIdentity(),token=identity.begin({},'CLASS507');identity.acceptSnapshot(token,packet('guest',{hostId:'host',isHost:false,players:[{id:'host'},{id:'guest'}]}));
 const handed=identity.acceptSnapshot(token,{...packet('guest'),type:'state',time:12});assert.equal(handed.isHost,true);assert.equal(handed.ownId,'guest');
});
