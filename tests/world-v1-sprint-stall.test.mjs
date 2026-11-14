import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateSprint} from '../dev/audit-world-v1-sprint-stall.mjs';
import {WORLD_LIMITS,createWorldPlayer,advanceWorldPlayerToTime,validateWorldInput,startWorldAction} from '../src/world-v1/game-rules.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';
import {scheduleInputEdge,trimInputHistory} from '../src/world-v1/input-edges.js';

function verticalStall({mode='fly',lift=1,forward=0}){
 const epoch=1790000000,initial=mode==='dive'?{x:260,y:lift>0?-45:-5,z:-90}:{x:0,y:lift>0?15:135,z:-400};
 let authority=createWorldPlayer('vertical','Vertical',epoch,initial);authority.mode=mode;authority.grounded=false;const prediction=createWorldPrediction();prediction.receive(authority,{});
 const session={inputHistory:[],lastSeq:-1},inbound=[],pending=[],stalled=(ms,windows)=>windows.some(([a,b])=>ms>=a&&ms<b);let seq=1,nextFrame=1000/60,nextTick=50,lastFrame=0,lastSend=0,previous=prediction.presentation(),maxReverse=0,worst=null;
 const packet=(s,edge=false)=>({seq:s,edgeSeq:1,...(edge?{edgeAt:0}:{}),forward,strafe:0,lift,yaw:0,pitch:0,sprint:true}),first=packet(1,true);prediction.noteInputEdge(1,epoch);prediction.setInput(first);pending.push(first);
 for(let ms=0;ms<=10000;ms++){
  const now=epoch+ms/1000;
  if(!stalled(ms,[[5000,5800],[6000,6800]])){
   while(pending.length){const raw=pending.shift(),schedule=scheduleInputEdge(session,raw,now);assert.ok(schedule);const input=validateWorldInput(raw);session.lastSeq=input.seq;session.inputHistory.push({at:schedule.at,input,leaseSeconds:2});trimInputHistory(session.inputHistory,authority.updatedAt);}
   if(ms>=nextTick){authority=advanceWorldPlayerToTime(authority,session.inputHistory,now,{});trimInputHistory(session.inputHistory,authority.updatedAt);inbound.push(structuredClone(authority));nextTick=ms+50;}
  }
  if(!stalled(ms,[[6000,6800]]))while(inbound.length)prediction.receive(inbound.shift(),{});
  if(ms+1e-6>=nextFrame){nextFrame+=1000/60;if(stalled(ms,[[6000,6800]]))continue;const input=packet(++seq);if(ms-lastSend>50){pending.push(input);lastSend=ms;}const state=prediction.advance(input,now,(ms-lastFrame)/1000,{}),shown=prediction.presentation(),reverse=-(shown.y-previous.y)*lift;
   assert.equal(state.blocked,null,'free-flight/water fixture must remain clear');assert.equal(state.mode,mode);if(reverse>maxReverse){maxReverse=reverse;worst={ms,previous,shown,state:state.position,stats:prediction.stats()};}previous=shown;lastFrame=ms;
  }
 }
 return{mode,lift,forward,maxReverse,worst,stats:prediction.stats()};
}

test('same-epoch server then joint stalls cannot pull a continuously sprinting presentation backwards',()=>{
 const result=simulateSprint({fps:60,tickMs:50,durationMs:10000,serverStalls:[[5000,5800],[6000,6800]],clientStalls:[[6000,6800]]});
 assert.equal(result.blockedFrames,0);assert.equal(result.stats.presentationClamps,0);
 assert.ok(result.maxReverse<1e-5,JSON.stringify({maxReverse:result.maxReverse,samples:result.reverseSamples}));
 assert.equal(result.stats.hardSnaps,0,'same-epoch scheduling stalls are not travel');
 assert.ok(result.stats.remainingDisplayError<.001,'the correction must settle after normal running resumes');
});

test('a snapshot already at this frame time permits lateral correction but cannot reverse held movement; the offset still converges',()=>{
 const environment={walkSurfaces:[{id:'clear-support',vertices:[[-100,200,-100],[100,200,-100],[100,200,100],[-100,200,100]]}]};
 const start=1000,initial=createWorldPlayer('runner','Runner',start,{x:0,y:200,z:0}),prediction=createWorldPrediction(),input={seq:1,forward:1,strafe:0,lift:0,yaw:0,pitch:0,sprint:true};
 prediction.receive(initial,environment);prediction.advance(input,start+.1,.1,environment);const shown=prediction.presentation();
 prediction.receive({...initial,updatedAt:start+.9,lastSeq:1,position:{x:1,y:200,z:-.4},velocity:{x:0,y:0,z:-8}},environment);
 assert.deepEqual(prediction.presentation(),shown,'receipt preserves the prior displayed point');prediction.advance({...input,seq:2},start+.9,.8,environment);
 assert.equal(prediction.stats().lastAdvanceSteps,0,'this frame exercises the zero-integration path');assert.ok(prediction.presentation().z<=shown.z+1e-7);assert.ok(prediction.presentation().x>.1,'perpendicular errors still correct');
 for(let i=1;i<=120;i++)prediction.advance({...input,seq:2+i},start+.9+i/60,1/60,environment);
 assert.ok(prediction.stats().remainingDisplayError<.001);assert.equal(prediction.stats().hardSnaps,0);
});

test('free flight and actual underwater lift cannot reverse after zero-step stall recovery',t=>{
 const results=[{lift:1},{lift:-1},{lift:1,forward:1},{mode:'dive',lift:1},{mode:'dive',lift:-1}].map(verticalStall);
 t.diagnostic('Vertical shared-clock regression: '+JSON.stringify(results));
 assert.ok(results.every(r=>r.maxReverse<1e-5),JSON.stringify(results.map(({mode,lift,forward,maxReverse})=>({mode,lift,forward,maxReverse}))));
 assert.ok(results.every(r=>r.stats.hardSnaps===0&&r.stats.presentationClamps===0&&r.stats.remainingDisplayError<.001));
});

test('free lift correction preserves independent horizontal/vertical speeds and settles after lift is released',()=>{
 const input={seq:1,forward:1,strafe:0,lift:1,yaw:0,pitch:0,sprint:true},initial=createWorldPlayer('axes','Axes',1000,{x:0,y:50,z:-400});initial.mode='fly';initial.grounded=false;const prediction=createWorldPrediction();prediction.receive(initial,{});
 const moved=prediction.advance(input,1000.1,.1,{});assert.ok(Math.abs(moved.position.z+400+WORLD_LIMITS.flySprintSpeed*.1)<1e-6);assert.ok(Math.abs(moved.position.y-50-WORLD_LIMITS.flySprintLiftSpeed*.1)<1e-6);
 prediction.receive({...initial,updatedAt:1000.9,position:{x:0,y:50.4,z:-400.4},velocity:{x:0,y:12,z:-20}},{});prediction.advance({...input,seq:2},1000.9,.8,{});assert.ok(prediction.stats().remainingDisplayError>.1,'held motion exercises an actual retained correction');
 const neutral={...input,forward:0,lift:0};for(let i=1;i<=150;i++)prediction.advance({...neutral,seq:i+2},1000.9+i/60,1/60,{});assert.ok(prediction.stats().remainingDisplayError<.001,'release permits ordinary convergence');
 const surface=createWorldPlayer('surface','Surface',1000,{x:260,y:-1.25,z:-90});surface.mode='swim';const surfacePrediction=createWorldPrediction();surfacePrediction.receive(surface,{});const afloat=surfacePrediction.advance({...input,forward:0},1000.1,.1,{});assert.equal(afloat.mode,'swim');assert.ok(Math.abs(afloat.position.y+1.25)<1e-8,'surface swimming does not invent free vertical movement');
});

test('real broom landing and takeoff reconcile their scripted vertical movement despite opposite held lift',()=>{
 const at={x:100,y:100,z:-816},input=lift=>({seq:1,forward:0,strafe:0,lift,yaw:0,pitch:0,sprint:true});
 for(const landing of[true,false]){
  let initial=createWorldPlayer('broom','Broom',1000,landing?{...at,y:105}:at);if(landing){initial.mode='fly';initial.grounded=false;}
  const action=startWorldAction(initial,{kind:'broom'},1000,{});assert.ifError(action.error);initial=action.player;const prediction=createWorldPrediction();prediction.receive(initial,{});const controls=input(landing?1:-1),first=landing?.1:1.1,last=landing?.9:1.7;
  for(let time=1000.05;time<1000+first+.001;time+=.05)prediction.advance(controls,time,.05,{});const before=prediction.presentation();let authority=initial;
  for(let time=1000.05;time<1000+last+.001;time+=.05)authority=advanceWorldPlayerToTime(authority,controls,time,{});
  assert.equal(authority.action.kind,landing?'broom-land':'broom-takeoff');prediction.receive(authority,{});prediction.advance(controls,authority.updatedAt,last-first,{});assert.equal(prediction.stats().lastAdvanceSteps,0);
  assert.ok(landing?prediction.presentation().y<before.y-.5:prediction.presentation().y>before.y+.5,'scripted broom vertical correction wins over opposite lift');
  if(landing){for(let i=1;i<=180;i++)prediction.advance(controls,authority.updatedAt+i/60,1/60,{});assert.equal(prediction.presentation().y,100);assert.ok(prediction.stats().remainingDisplayError<.001);}
 }
});

test('a real authoritative ceiling may push presentation down while upward lift stays held',()=>{
 const initial=createWorldPlayer('ceiling','Ceiling',1000,{x:0,y:50,z:-400});initial.mode='fly';initial.grounded=false;const input={seq:1,forward:0,strafe:0,lift:1,yaw:0,pitch:0,sprint:true},prediction=createWorldPrediction();prediction.receive(initial,{});prediction.advance(input,1000.1,.1,{});assert.ok(prediction.presentation().y>51);
 const environment={colliders:[{id:'ceiling',minX:-2,maxX:2,minY:52.3,maxY:54,minZ:-402,maxZ:-398}]};
 prediction.receive({...initial,position:{x:0,y:50.5,z:-400},updatedAt:1000.9,velocity:{x:0,y:0,z:0},blocked:'ceiling'},environment);assert.equal(prediction.presentation().y,50.5);assert.ok(prediction.stats().presentationClamps>0);
 for(let i=0;i<=30;i++){prediction.advance({...input,seq:i+2},1000.9+i*.05,.05,environment);assert.ok(prediction.presentation().y<=50.5+1e-8,'collision correction wins over lift continuity');}
});
