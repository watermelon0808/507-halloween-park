import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_DESCEND_CODE,WORLD_SPRINT_CODE,isWorldShortcut,worldControlIntent} from '../src/world-v1/control-intent.js';
import {scheduleInputEdge} from '../src/world-v1/input-edges.js';

test('walking Space never changes the negotiated movement signature while sprinting',()=>{
 const keys=new Set(['KeyW',WORLD_SPRINT_CODE]),walking=worldControlIntent(keys,'walk'),session={lastSeq:-1,inputHistory:[]};
 const start={seq:1,edgeSeq:1,edgeAt:10,...walking,yaw:0,pitch:0};assert.ok(scheduleInputEdge(session,start,100));session.lastSeq=1;
 for(let seq=2;seq<22;seq++){if(seq%2)keys.delete('Space');else keys.add('Space');const intent=worldControlIntent(keys,'walk');assert.deepEqual(intent,walking);assert.ok(scheduleInputEdge(session,{seq,edgeSeq:1,...intent,yaw:0,pitch:0},100+seq*.03));session.lastSeq=seq;}
});
test('a held Space needs a fresh negotiated edge when walking becomes flight or diving',()=>{
 for(const mode of['fly','dive']){const keys=new Set(['KeyW','Space',WORLD_SPRINT_CODE]),session={lastSeq:-1,inputHistory:[]};assert.ok(scheduleInputEdge(session,{seq:1,edgeSeq:1,edgeAt:10,...worldControlIntent(keys,'walk'),yaw:0,pitch:0},100));session.lastSeq=1;
  const lifted={seq:2,edgeSeq:1,...worldControlIntent(keys,mode),yaw:0,pitch:0};assert.equal(lifted.lift,1);assert.equal(scheduleInputEdge(session,lifted,100.2),null);assert.ok(scheduleInputEdge(session,{...lifted,edgeSeq:2,edgeAt:10.2},100.2));}
});
test('descent works in flight and diving while dialogs produce a neutral intent',()=>{
 const keys=new Set([WORLD_DESCEND_CODE,'KeyW',WORLD_SPRINT_CODE]);
 for(const mode of['fly','dive']){
  assert.deepEqual(worldControlIntent(keys,mode),{forward:1,strafe:0,lift:-1,sprint:true});
  assert.deepEqual(worldControlIntent(keys,mode,true),{forward:0,strafe:0,lift:0,sprint:false});
 }
 assert.equal(worldControlIntent(keys,'walk').lift,0);
});
test('Windows modifiers cannot act as boost or descent and modified keys are recognized before dispatch',()=>{
 const modifiers=new Set(['ShiftLeft','ShiftRight','ControlLeft','ControlRight']);
 assert.deepEqual(worldControlIntent(modifiers,'fly'),{forward:0,strafe:0,lift:0,sprint:false});
 for(const event of [{ctrlKey:true},{shiftKey:true},{altKey:true},{metaKey:true},{isComposing:true},{key:'Process'},{key:'Shift'}]){
  assert.equal(isWorldShortcut({code:'KeyW',...event}),true);
 }
 assert.equal(isWorldShortcut({code:WORLD_SPRINT_CODE,key:'y'}),false);
});
