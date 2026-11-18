import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorldPlayer,advanceWorldPlayer} from '../src/world-v1/game-rules.js';
import {createWorldPrediction} from '../src/world-v1/motion.js';

const epoch=1795001500,environment={};
const input=(seq,yaw=0,forward=1)=>({seq,forward,strafe:0,lift:0,yaw,pitch:0,sprint:true});
const near=(a,b,tolerance=2e-5)=>assert.ok(Math.abs(a-b)<tolerance,`${a} differs from ${b}`);
function integrate(player,controls,to){let p=player;while(to-p.updatedAt>1e-6){const dt=Math.min(.05,to-p.updatedAt);p=advanceWorldPlayer(p,controls,dt,p.updatedAt+dt,environment);}return p;}

test('a stalled Shift jump consumes old yaw before a later turn even when one 250ms catch-up cannot reach the event',()=>{
 const initial=createWorldPlayer('stalled-jump','Stalled jump',epoch),prediction=createWorldPrediction(),straight=input(1),turned=input(2,-.38745);
 prediction.receive(initial,environment);prediction.noteInputEdge(1,epoch);prediction.setInputAt(straight,epoch);
 assert.ok(prediction.predictJump('stalled-jump:1',epoch,environment));
 prediction.advance(straight,epoch+.25,.25,environment);let before=prediction.advance(straight,epoch+.4,.15,environment);
 const jumpAction=structuredClone(before.action),jumpText=JSON.stringify(jumpAction),beforePosition={...before.position};
 prediction.setInputAt(turned,epoch+.67);
 let state=prediction.advance(turned,epoch+.67,.27,environment);
 near(state.updatedAt,epoch+.65);near(state.position.x,beforePosition.x);near(state.position.z,beforePosition.z-2);
 assert.ok(prediction.stats().simulationLagMs>19);
 state=prediction.advance({...turned,seq:3},epoch+.7,.03,environment);
 near(state.position.x,beforePosition.x-8*Math.sin(turned.yaw)*.03);
 near(state.position.z,beforePosition.z-8*(.27+Math.cos(turned.yaw)*.03));
 assert.equal(JSON.stringify(jumpAction),jumpText);assert.equal(state.action.requestId,'stalled-jump:1');assert.equal(prediction.stats().hardSnaps,0);
 assert.ok(prediction.stats().inputBoundarySplits>0);
});

test('multiple mouse turns and a stop retain their real intervals while prediction is behind',()=>{
 const initial=createWorldPlayer('stalled-stop','Stalled stop',epoch),prediction=createWorldPrediction(),straight=input(1),left=input(2,.35),right=input(3,-.4),stop=input(4,-.4,0);
 prediction.receive(initial,environment);prediction.setInputAt(straight,epoch);prediction.advance(straight,epoch+.1,.1,environment);
 prediction.setInputAt(left,epoch+.5);prediction.setInputAt(right,epoch+.52);prediction.setInputAt(stop,epoch+.55);
 let state=prediction.advance(stop,epoch+.6,.5,environment);near(state.updatedAt,epoch+.35);near(state.position.x,0);
 state=prediction.advance({...stop,seq:5},epoch+.62,.02,environment);
 let expected=integrate(initial,straight,epoch+.5);expected=integrate(expected,left,epoch+.52);expected=integrate(expected,right,epoch+.55);expected=integrate(expected,stop,epoch+.6);
 for(const axis of ['x','y','z'])near(state.position[axis],expected.position[axis]);
 const stopped={...state.position};state=prediction.advance({...stop,seq:6},epoch+.64,.02,environment);
 for(const axis of ['x','y','z'])near(state.position[axis],stopped[axis]);
});

test('authority alignment crossing a local turn boundary does not extrapolate its newest yaw into the preceding interval',()=>{
 const initial=createWorldPlayer('aligned-turn','Aligned turn',epoch),prediction=createWorldPrediction(),straight=input(1),turned=input(2,.6);
 prediction.receive(initial,environment);prediction.setInputAt(straight,epoch);prediction.advance(straight,epoch+.1,.1,environment);
 prediction.setInputAt(turned,epoch+.2);
 let authority=integrate(initial,straight,epoch+.2);authority=integrate(authority,turned,epoch+.3);
 const state=prediction.receive(authority,environment);
 for(const axis of ['x','y','z'])near(state.position[axis],authority.position[axis]);
 assert.ok(prediction.stats().correctionDistance<2e-5);assert.ok(prediction.stats().remainingDisplayError<2e-5);
});

test('small clock regressions cannot backdate a new input or grow unchanged input history',()=>{
 const initial=createWorldPlayer('clock-input','Clock input',epoch),prediction=createWorldPrediction(),straight=input(1),turn=input(2,.5),stop=input(3,.5,0);
 prediction.receive(initial,environment);prediction.setInputAt(straight,epoch);prediction.advance(straight,epoch+.1,.1,environment);
 prediction.setInputAt(turn,epoch+.4);prediction.setInputAt(stop,epoch+.39);prediction.setInputAt(straight,NaN);
 let state=prediction.advance(stop,epoch+.4,.3,environment);near(state.position.x,0);near(state.position.z,initial.position.z-8*.35);
 state=prediction.advance(stop,epoch+.45,.05,environment);near(state.position.x,0);near(state.position.z,initial.position.z-8*.4);
 const stopped={...state.position};for(let i=1;i<=100;i++)prediction.advance({...stop,seq:i+3},epoch+.45+i/60,1/60,environment);
 for(const axis of ['x','y','z'])near(prediction.presentation()[axis],stopped[axis]);
 assert.ok(prediction.stats().inputTimelineFrames<=3);
});
