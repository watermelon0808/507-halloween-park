import test from 'node:test';
import assert from 'node:assert/strict';
import {createAction} from '../src/action-rules.js';
import {getRidePassengerView,retainRideActionUntilCommit} from '../src/ride-passenger-view.js';
test('reservation keeps the player at the platform until attachment, then lowers the standing hip onto the actual seat',()=>{
  const action=createAction('ride-board',10),state={rideId:'ferris',rideState:'boarding',seated:false,action};
  assert.equal(getRidePassengerView(state,10.1).attached,false);
  const start=getRidePassengerView(state,action.effectAt),mid=getRidePassengerView(state,(action.effectAt+action.recoverAt)/2),end=getRidePassengerView(state,action.endAt);
  assert.equal(start.attached,true);assert.equal(start.standingOffset,.47);assert.ok(mid.standingOffset>0&&mid.standingOffset<.47);assert.equal(end.standingOffset,0);assert.equal(end.seatBlend,1,'late waiting confirmation cannot undo the completed sit');
});
test('leaving keeps seat attachment until the authoritative exit packet, with no guessed ground path',()=>{
  const action=createAction('ride-leave',20),state={rideId:'coaster',rideState:'exiting',seated:true,action};
  assert.equal(getRidePassengerView(state,20).standingOffset,0);assert.equal(getRidePassengerView(state,action.recoverAt).standingOffset,.47);
  assert.equal(getRidePassengerView(state,action.endAt).reserved,true);
  assert.equal(getRidePassengerView({rideId:null,rideState:null,seated:false,action:null},action.endAt).attached,false);
});
test('cancelling during the boarding preparation never attaches an unmounted passenger',()=>{
  const action=createAction('ride-leave',20,{wasAttached:false,initialSeatBlend:0});
  const state={rideId:'carousel',rideState:'exiting',seated:false,action};
  for(const time of [20,action.effectAt,action.recoverAt,action.endAt]){
    const view=getRidePassengerView(state,time);assert.equal(view.reserved,true);assert.equal(view.attached,false);assert.equal(view.standingOffset,0);
  }
});
test('separate action completion and ride commit packets cannot drop either local or remote pose for one frame',()=>{
  for(const [kind,rideState,seated]of [['ride-board','boarding',false],['ride-leave','exiting',true]]){
    const action=createAction(kind,10,{id:'transfer',wasAttached:true}),state={rideId:'ferris',rideState,seated,action};
    const complete={action:null,actionId:action.id,reason:'complete'};assert.equal(retainRideActionUntilCommit(state,complete),true);
    assert.equal(getRidePassengerView(state,action.endAt+.03).attached,true);
    assert.equal(getRidePassengerView(state,action.endAt+.03).seatBlend,kind==='ride-board'?1:0);
    assert.equal(retainRideActionUntilCommit(state,{...complete,reason:'teleport'}),false);
    assert.equal(retainRideActionUntilCommit(state,{...complete,actionId:'old-transfer'}),false);
  }
});
