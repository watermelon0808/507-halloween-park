import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_LIMITS,createWorldPlayer,advanceWorldPlayer,startWorldAction} from '../src/world-v1/game-rules.js';
import {createWorldClock,createWorldPrediction,locomotionFacing,flightTurnBank,cameraArmLength} from '../src/world-v1/motion.js';

const controls=(seq,forward=1,strafe=0)=>({seq,forward,strafe,lift:0,yaw:0,pitch:0,sprint:false});
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`);

test('3D body follows movement during casting, with separate facing for fishing, flight and seats',()=>{
 const p=createWorldPlayer('a','A',1000);
 near(locomotionFacing({...p,velocity:{x:0,y:0,z:-4.8}},0,0),0);
 near(Math.abs(locomotionFacing({...p,velocity:{x:0,y:0,z:4.8}},0,0)),Math.PI);
 near(locomotionFacing({...p,velocity:{x:-4.8,y:0,z:0}},0,0),Math.PI/2);
 near(locomotionFacing({...p,velocity:{x:4.8,y:0,z:0}},0,0),-Math.PI/2);
 near(locomotionFacing(p,0,1.2),1.2);
 near(locomotionFacing({...p,action:{element:'fire'},velocity:{x:4.8,z:0}},.4,0),-Math.PI/2);
 near(locomotionFacing({...p,mode:'fly'},.6,0),0);
 near(locomotionFacing({...p,ride:{id:'ferris'},yaw:.8},0,0),.8);
 near(locomotionFacing({...p,fishing:{phase:'waiting'}},.2,0),.2);
});

test('network arrival jitter cannot move the action clock backwards or change its rate per state packet',()=>{
 const c=createWorldClock(1000,0);c.sample(1000.05,50,150);near(c.now(200),1000.15);
 c.sample(1000.2,100,400);near(c.now(400),1000.35);
 let previous=c.now(401);for(let i=402;i<1402;i++){const value=c.now(i);assert.ok(value>=previous);assert.ok(value-previous<.0011);previous=value;}
 assert.equal(c.stats().bestRttMs,100);
});

test('authored landing takes up the rendering height error gradually before the planted-foot frame',()=>{
 const env={quickParkActions:true,authoredBroom:true},prediction=createWorldPrediction(),at=1000;
 const pilot=createWorldPlayer('pilot','Pilot',at,{x:0,y:4.97,z:-80});
 pilot.mode='fly';pilot.grounded=false;
 const descent=startWorldAction(pilot,{kind:'broom'},at,env).player;
 prediction.receive(descent,env);
 prediction.advance(controls(1,0),at+.18,.018,env);
 const leading=advanceWorldPlayer(descent,controls(1,0),.10,at+.10,env);
 leading.position.y-=.21; // A late authoritative snapshot is lower than the rendered path.
 prediction.receive(leading,env);
 let previous=prediction.presentation().y,contact=null;
 for(let frame=12;frame<=42;frame++){
  const state=prediction.advance(controls(frame,0),at+frame/60,1/60,env);
  const visible=prediction.presentation().y;
  assert.ok(previous-visible<.09,'descent correction should converge without a contact snap');
  assert.ok(visible<=previous+1e-5,'descent should not recoil upward');
  if(state.action?.groundContact&&!contact)contact={visible,physical:state.position.y};
  previous=visible;
 }
 assert.ok(contact);
 near(contact.visible,contact.physical);
});

test('20Hz delayed authoritative packets replay local inputs without backwards walking or frame-rate lost movement',()=>{
 const start=1790000000,prediction=createWorldPrediction(),initial=createWorldPlayer('a','A',start),events=[];let server=initial;
 prediction.receive(initial,{});
 for(let i=1;i<=40;i++){server=advanceWorldPlayer(server,controls(i),.05,start+i*.05,{});events.push({at:start+i*.05+(i%3)*.013,p:structuredClone(server)});}
 let last=prediction.presentation(),worstReverse=0;
 for(let frame=1;frame<=120;frame++){
  const time=start+frame/60;
  while(events.length&&events[0].at<=time)prediction.receive(events.shift().p,{});
  prediction.advance(controls(frame),time,1/60,{});const p=prediction.presentation();worstReverse=Math.max(worstReverse,p.z-last.z);last=p;
 }
 assert.ok(worstReverse<1e-5);near(last.z,initial.position.z-WORLD_LIMITS.walkSpeed*2,.002);
 const before={...last};prediction.advance(controls(121),start+2.12,.12,{});near(prediction.presentation().z,before.z-WORLD_LIMITS.walkSpeed*.12,.001);
 assert.equal(prediction.stats().hardSnaps,0);
});

test('small authority corrections stay continuous, real travel snaps, and camera arm expands without bouncing',()=>{
 const p=createWorldPlayer('a','A',1000),prediction=createWorldPrediction();prediction.receive(p,{});prediction.advance(controls(1,0),1000.1,.1,{});
 const before=prediction.presentation(),corrected={...p,updatedAt:1000.1,position:{...p.position,x:p.position.x+.8}};prediction.receive(corrected,{});assert.deepEqual(prediction.presentation(),before);
 prediction.advance(controls(2,0),1000.116,.016,{});assert.ok(prediction.presentation().x>before.x&&prediction.presentation().x<before.x+.14);
 prediction.receive({...corrected,updatedAt:1000.2,travelEpoch:1,position:{...corrected.position,x:50}},{});near(prediction.presentation().x,50);
 near(cameraArmLength(5.5,3,.016),3);assert.ok(cameraArmLength(3,5.5,.016)>3&&cameraArmLength(3,5.5,.016)<3.3);near(cameraArmLength(3,5.5,.016,true),5.5);
});

test('focus loss clears prediction input even while background rendering is suspended',()=>{
 const p=createWorldPlayer('a','A',1000),prediction=createWorldPrediction();prediction.receive(p,{});prediction.advance(controls(1),1000.1,.1,{});const stopped=structuredClone(advanceWorldPlayer(p,controls(1),.1,1000.1,{}));prediction.receive(stopped,{});prediction.setInput(controls(2,0));const before=prediction.presentation();
 for(let i=1;i<=100;i++)prediction.receive({...stopped,updatedAt:1000.1+i*.05,velocity:{x:0,y:0,z:0}},{});
 near(prediction.presentation().z,before.z,.001);assert.ok(prediction.stats().remainingDisplayError<.001);
});

test('8 FPS prediction keeps real-time walking, simultaneous climbing and moving aimed casting aligned with 60 FPS',()=>{
 const start=1790000000;
 function run(fps,fly){const prediction=createWorldPrediction(),p=createWorldPlayer('a','A',start);if(fly){p.mode='fly';p.position={x:0,y:110,z:-900};}const casting=startWorldAction(p,{kind:'cast',element:'fire',direction:{x:0,y:0,z:-1}},start,{}).player;prediction.receive(casting,{});let state;for(let i=1;i<=fps;i++)state=prediction.advance({...controls(i),yaw:.4,pitch:.2,lift:fly?1:0},start+i/fps,1/fps,{});return{state,stats:prediction.stats()};}
 for(const fly of [false,true]){const low=run(8,fly),high=run(60,fly);near(low.state.position.x,high.state.position.x,.001);near(low.state.position.y,high.state.position.y,.001);near(low.state.position.z,high.state.position.z,.001);near(low.state.updatedAt,start+1);assert.equal(low.stats.simulationLagMs,0);assert.ok(low.stats.lastAdvanceSteps>=3);assert.equal(low.state.action.element,'fire');near(low.state.action.direction.x,-Math.sin(.4)*Math.cos(.2));if(fly)near(low.state.position.y,110+WORLD_LIMITS.flyLiftSpeed,.001);else near(low.state.position.z,createWorldPlayer('a','A',start).position.z-Math.cos(.4)*WORLD_LIMITS.walkSpeed,.001);}
});

test('flight faces all horizontal travel directions independently of camera, while hover and vertical motion retain heading',()=>{
 const p={...createWorldPlayer('a','A',1000),mode:'fly'};
 for(const[vx,vz,heading]of [[0,-10,0],[0,10,Math.PI],[-10,0,Math.PI/2],[10,0,-Math.PI/2]]){const actual=locomotionFacing({...p,velocity:{x:vx,y:3,z:vz}},0,0);near(Math.atan2(Math.sin(actual-heading),Math.cos(actual-heading)),0);}
 near(locomotionFacing({...p,velocity:{x:0,y:6.4,z:0}},.8,1.2,controls(1,0)),1.2);
 for(const kind of ['broom-takeoff','broom-land'])near(locomotionFacing({...p,action:{kind},velocity:{x:10,z:0}},.6,0),.6);
 near(locomotionFacing({...p,action:{element:'fire'},velocity:{x:10,z:0}},.4,0),-Math.PI/2);
 assert.equal(flightTurnBank(.03,.02),.5);assert.equal(flightTurnBank(-.06,.02),-1);assert.equal(flightTurnBank(0,.02),0);assert.equal(flightTurnBank(1,0),0);
});

test('a better early RTT settles an asymmetric welcome in seconds with monotonic bounded-rate time',()=>{
 const clock=createWorldClock(900000,0); // The user's wall clock need not match the server.
 clock.sample(1000.8,0,1000);let previous=clock.now(1000);near(previous,1001.3);
 clock.sample(1001.2,1100,1300);let lastMs=1000;
 for(let ms=1300;ms<=5000;ms+=10){const value=clock.now(ms),dt=(ms-lastMs)/1000;assert.ok(value-previous>=dt*.8999);assert.ok(value-previous<=dt*1.1001);previous=value;lastMs=ms;}
 near(previous,1005,.001);assert.ok(Math.abs(clock.stats().clockCorrectionSeconds)<.001);
 clock.sample(5000,5000,5900);assert.equal(clock.stats().bestRttMs,200);near(clock.stats().clockCorrectionSeconds,0);
});

test('800ms ordered packet bursts and server pauses cannot reverse clear-path walk, sprint, flight or diving',()=>{
 const start=1790000000;
 for(const[mode,sprint,position]of [['walk',false,null],['walk',true,null],['fly',false,{x:0,y:50,z:-400}],['fly',true,{x:0,y:50,z:-400}],['dive',false,{x:320,y:-5,z:-50}],['dive',true,{x:320,y:-5,z:-50}]]){
  const initial=createWorldPlayer('wan','WAN',start,position??undefined);initial.mode=mode;
  const prediction=createWorldPrediction(),events=[];prediction.receive(initial,{});let server=initial,lastDelivery=0;
  for(let i=1;i<=160;i++){const t=i*.05,stopped=t<.55||t>2.1&&t<2.55||t>5&&t<5.6,input={...controls(i,stopped?0:1),sprint};server=advanceWorldPlayer(server,input,.05,start+t,{});lastDelivery=Math.max(lastDelivery,t+(i%17<4?.8:.3));events.push({at:lastDelivery,state:structuredClone(server)});}
  let previous=prediction.presentation(),maxReverse=0,maxError=0,worst;
  for(let i=1;i<=480;i++){const t=i/60;while(events.length&&events[0].at<=t)prediction.receive(events.shift().state,{});const state=prediction.advance({...controls(i),sprint},start+t+.35,1/60,{}),shown=prediction.presentation();assert.equal(state.blocked,null,`${mode} fixture must remain clear`);if(shown.z-previous.z>maxReverse){maxReverse=shown.z-previous.z;worst={i,previous,shown,state:state.position,stats:prediction.stats()};}maxError=Math.max(maxError,prediction.stats().remainingDisplayError);previous=shown;}
  assert.ok(maxReverse<.000001,`${mode}/${sprint} reversed ${maxReverse}m: ${JSON.stringify(worst)}`);assert.equal(prediction.stats().hardSnaps,0,`${mode}/${sprint} network lag is not a portal`);assert.ok(prediction.stats().boundedCorrections>0);assert.ok(maxError>.3,'fixture must exercise meaningful network disagreement');if(mode==='fly'&&sprint)assert.ok(maxError>4,'fast-flight lag must exercise the old erroneous 4m hard-warp threshold');
 }
});

test('visual reconciliation obeys a newly authoritative wall and preserves real relocation and ride snaps',()=>{
 const start=1000,p=createWorldPlayer('wall','Wall',start),prediction=createWorldPrediction();prediction.receive(p,{});prediction.advance(controls(1),start+.2,.2,{});
 const wall={id:'new-authority-wall',minX:-1,maxX:1,minY:3,maxY:10,minZ:-81.1,maxZ:-81},env={colliders:[wall]},authority={...p,updatedAt:start+.2,position:{...p.position,z:-80.5},velocity:{x:0,y:0,z:0},blocked:wall.id};
 prediction.receive(authority,env);assert.ok(prediction.presentation().z>=-80.65,'display may not retain a predicted point through the wall');assert.ok(prediction.stats().presentationClamps>0);
 for(let i=1;i<=20;i++){const state=prediction.advance(controls(i+1),start+.2+i/60,1/60,env);assert.ok(state.position.z>=-80.65);assert.ok(prediction.presentation().z>=-80.65);}
 const before=prediction.stats().hardSnaps;prediction.receive({...authority,updatedAt:start+.6,position:{x:40,y:4,z:-80},blocked:null},{});near(prediction.presentation().x,40);assert.equal(prediction.stats().hardSnaps,before+1);
 prediction.receive({...authority,updatedAt:start+.7,position:{x:70,y:4,z:-80},travelEpoch:1,blocked:null},{});near(prediction.presentation().x,70);
 const ride={...authority,updatedAt:start+.8,position:{x:72,y:4,z:-80},ride:{id:'ferris'},travelEpoch:1,blocked:null};prediction.receive(ride,{});near(prediction.presentation().x,72);
});

test('neutral input still stops promptly and stationary corrections converge instead of retaining a permanent offset',()=>{
 const p=createWorldPlayer('stop','Stop',1000),prediction=createWorldPrediction();prediction.receive(p,{});prediction.advance(controls(1),1000.2,.2,{});const authority={...p,updatedAt:1000.2};prediction.receive(authority,{});prediction.setInput(controls(2,0));
 let state;for(let i=1;i<=120;i++)state=prediction.advance(controls(i+2,0),1000.2+i/60,1/60,{});
 near(state.position.z,p.position.z);near(prediction.presentation().z,p.position.z,.00001);assert.ok(prediction.stats().remainingDisplayError<.00001);
});
