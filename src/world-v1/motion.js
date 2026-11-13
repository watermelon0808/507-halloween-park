import {advanceWorldPlayer} from './game-rules.js';

const copy=p=>structuredClone(p);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const zero=p=>({seq:Math.max(0,p.lastSeq),forward:0,strafe:0,lift:0,yaw:p.yaw,pitch:p.pitch,sprint:false});

// Date.now packet-arrival offsets wobble with network latency. Anchor to the
// monotonic browser clock and refine only from measured round trips.
export function createWorldClock(epochSeconds,monotonicMs){
 let offset=epochSeconds-monotonicMs/1000,target=offset,lastMs=monotonicMs,last=epochSeconds,anchored=false,bestRtt=Infinity;
 return {
  sample(serverTime,sentMs,receivedMs){
   const rtt=receivedMs-sentMs;if(![serverTime,sentMs,receivedMs].every(Number.isFinite)||rtt<0||rtt>20000)return;
   const candidate=serverTime+rtt/2000-receivedMs/1000;
   if(!anchored){offset=target=candidate;last=serverTime+rtt/2000;lastMs=receivedMs;anchored=true;}
   else if(rtt<=bestRtt*1.5+4)target=candidate;
   bestRtt=Math.min(bestRtt,rtt);
  },
  now(ms){const dt=Math.max(0,ms-lastMs)/1000;lastMs=Math.max(lastMs,ms);offset+=Math.max(-dt*.01,Math.min(dt*.01,target-offset));last=Math.max(last,ms/1000+offset);return last;},
  stats:()=>({anchored,bestRttMs:Number.isFinite(bestRtt)?bestRtt:null,clockCorrectionSeconds:target-offset}),
 };
}

// Re-run the actual shared movement solver after the snapshot's simulation
// time. Rendering has its own decaying error, so a 20Hz packet never teleports
// the displayed body or the camera that follows it.
export function createWorldPrediction(){
 let state=null,history=[],lastAuthority=-Infinity,offset={x:0,y:0,z:0},lastInput=null,lastCorrection=0,snaps=0,steps=0,replaySteps=0,advanceSteps=0,requestedTime=0;
 function integrate(player,input,to,environment){
  let p=player;
  while(to-p.updatedAt>1e-6){const dt=Math.min(.05,to-p.updatedAt);p=advanceWorldPlayer(p,input,dt,p.updatedAt+dt,environment);steps++;}
  return p;
 }
 function presentation(){return state?{x:state.position.x+offset.x,y:state.position.y+offset.y,z:state.position.z+offset.z}:null;}
 function receive(authority,environment){
  if(!authority||authority.updatedAt<lastAuthority)return state;
  const startSteps=steps;
  lastAuthority=authority.updatedAt;
  const old=state,target=Math.max(authority.updatedAt,old?.updatedAt??authority.updatedAt),gap=old?authority.updatedAt-old.updatedAt:0;
  // Compare both trajectories at the same time. Comparing a newer packet to
  // the last rendered frame would manufacture a fresh one-frame lag at 20Hz.
  const aligned=old&&gap>0&&gap<=.25?integrate(copy(old),lastInput??zero(old),authority.updatedAt,environment):old;
  const shown=aligned?{x:aligned.position.x+offset.x,y:aligned.position.y+offset.y,z:aligned.position.z+offset.z}:null;
  let next=copy(authority);
  for(const frame of history){if(frame.to<=next.updatedAt||frame.from>=target)continue;const end=Math.min(frame.to,target);if(frame.from>next.updatedAt)next=integrate(next,zero(next),frame.from,environment);next=integrate(next,frame.input,end,environment);}
  if(target>next.updatedAt)next=integrate(next,lastInput??zero(next),target,environment);
  const hard=!old||gap>.5||old.id!==next.id||old.travelEpoch!==next.travelEpoch||distance(old.position,next.position)>4||!!old.ride||!!next.ride;
  state=next;lastCorrection=shown?distance(shown,next.position):0;
  if(hard){offset={x:0,y:0,z:0};if(old)snaps++;}
  else offset={x:shown.x-next.position.x,y:shown.y-next.position.y,z:shown.z-next.position.z};
  history=history.filter(frame=>frame.to>authority.updatedAt-.05);
  replaySteps=steps-startSteps;
  return state;
 }
 function advance(input,time,dt,environment){
  if(!state)return null;
  const startSteps=steps;requestedTime=time;
  const from=state.updatedAt,to=Math.max(from,Math.min(time,from+.25));lastInput={...input};
  if(to>from){history.push({from,to,input:lastInput});state=integrate(state,lastInput,to,environment);}
  const decay=Math.exp(-Math.max(0,dt)*10);offset.x*=decay;offset.y*=decay;offset.z*=decay;
  history=history.filter(frame=>frame.to>state.updatedAt-2);
  advanceSteps=steps-startSteps;
  return state;
 }
 return {receive,advance,presentation,setInput:input=>{lastInput={...input};},stats:()=>({historyFrames:history.length,correctionDistance:lastCorrection,remainingDisplayError:Math.hypot(offset.x,offset.y,offset.z),hardSnaps:snaps,integrationSteps:steps,lastReplaySteps:replaySteps,lastAdvanceSteps:advanceSteps,simulationLagMs:state?Math.max(0,requestedTime-state.updatedAt)*1000:0})};
}

export function locomotionFacing(player,lookYaw,previousYaw,input=null){
 if(player.ride)return player.yaw;
 if(player.action?.element||player.action?.kind?.startsWith('broom-')||player.fishing)return lookYaw;
 const v=player.velocity||{};if(Math.hypot(v.x||0,v.z||0)>.12)return Math.atan2(-v.x,-v.z);
 if(input&&!player.blocked&&Math.hypot(input.forward,input.strafe)>.01){const x=-Math.sin(lookYaw)*input.forward+Math.cos(lookYaw)*input.strafe,z=-Math.cos(lookYaw)*input.forward-Math.sin(lookYaw)*input.strafe;return Math.atan2(-x,-z);}
 return previousYaw;
}

// Bank into the body's actual smooth turn, then level out on a straight leg.
// A held strafe key alone is not a turn after the broom has faced that way.
export function flightTurnBank(turnRadians,dt){return dt>0?Math.max(-1,Math.min(1,turnRadians/dt/3)):0;}

export function cameraArmLength(current,desired,dt,reset=false){
 if(reset||!Number.isFinite(current))return desired;
 if(desired<current-.03)return desired;
 return current+Math.max(0,desired-current)*(1-Math.exp(-Math.max(0,dt)*6));
}
