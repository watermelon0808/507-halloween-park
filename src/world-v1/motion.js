import {WORLD_LIMITS,advanceWorldPlayer,resolveWorldStep,startWorldAction} from './game-rules.js';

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
   else if(rtt<=bestRtt+4)target=candidate;
   bestRtt=Math.min(bestRtt,rtt);
  },
  observe(serverTime,receivedMs){
   // Receipt cannot precede the server's timestamp. An asymmetric ping may
   // otherwise leave prediction behind a new snapshot and freeze a short tap.
   if(!Number.isFinite(serverTime)||!Number.isFinite(receivedMs))return;
   const floor=serverTime-receivedMs/1000;
   if(floor>offset){offset=floor;target=Math.max(target,floor);}
   last=Math.max(last,serverTime);
  },
  // A slow/asymmetric welcome can be hundreds of ms off. Better early pings
  // must settle in seconds, without reversing time or freezing action clocks.
  now(ms){const dt=Math.max(0,ms-lastMs)/1000;lastMs=Math.max(lastMs,ms);offset+=Math.max(-dt*.1,Math.min(dt*.1,target-offset));last=Math.max(last,ms/1000+offset);return last;},
  stats:()=>({anchored,bestRttMs:Number.isFinite(bestRtt)?bestRtt:null,clockCorrectionSeconds:target-offset}),
 };
}

// Re-run the actual shared movement solver after the snapshot's simulation
// time. Rendering has its own decaying error, so a 20Hz packet never teleports
// the displayed body or the camera that follows it.
export function createWorldPrediction(){
 let state=null,history=[],lastAuthority=-Infinity,authorityPosition=null,authorityVelocity=null,offset={x:0,y:0,z:0},lastInput=null,lastCorrection=0,snaps=0,steps=0,replaySteps=0,advanceSteps=0,requestedTime=0,boundedCorrections=0,presentationClamps=0;
 let pendingEdgeSeq=-1,pendingEdgeAt=-Infinity,deferredSnapshots=0,inputMarks=new Map(),timelineRebases=0,edgeTimelineRebases=0;
 let lastMotion={x:0,z:0},lastPresented=null,idleStopHolds=0;
 let jumpIntent=null,landingIntent=null,lastAuthorityState=null,jumpPredictions=0,jumpRejections=0,jumpConfirmations=0,jumpTimeouts=0;
 let timedInputs=false,inputTimeline=[],inputBoundarySplits=0;
 const sameControls=(a,b)=>['forward','strafe','lift','yaw','pitch','sprint','aimYaw','aimPitch'].every(key=>a?.[key]===b?.[key]);
 function setInputAt(input,time){
  if(!Number.isFinite(time))return;
  // Input events use their event clock even while the rendered simulation is
  // behind. A later turn/stop must never replace an unconsumed old interval.
  const at=Math.max(time,state?.updatedAt??time,inputTimeline.at(-1)?.at??-Infinity);
  if(!timedInputs){timedInputs=true;inputTimeline.push({at:Math.min(state?.updatedAt??at,at),input:{...(lastInput??(state?zero(state):input))}});}
  if(!sameControls(inputTimeline.at(-1).input,input)){
   const row={at,input:{...input}};
   if(inputTimeline.at(-1).at===at)inputTimeline[inputTimeline.length-1]=row;else inputTimeline.push(row);
  }
  lastInput={...input};
 }
 function clearPendingJump(){jumpIntent=null;}
 function predictJump(requestId,time,environment={}){
  if(!state||jumpIntent||typeof requestId!=='string'||!requestId.length||requestId.length>128||!Number.isFinite(time))return null;
  const result=startWorldAction(state,{kind:'jump'},time,environment);if(result.error)return null;
  state=result.player;state.action.requestId=requestId;
  jumpIntent={requestId,requestedAt:time,expiresAt:time+4,localAction:copy(state.action),localCooldown:state.cooldowns.jump,epoch:state.travelEpoch,id:state.id,serverAction:null,serverCooldown:null};jumpPredictions++;return state;
 }
 function resolveJump(result,environment={}){
  if(!jumpIntent||result?.requestId!==jumpIntent.requestId)return state;
  if(result.accepted===true){const action=result.action??result.player?.action;if(action?.kind==='jump'&&action.requestId===jumpIntent.requestId){if(!jumpIntent.serverAction)jumpConfirmations++;jumpIntent.serverAction=copy(action);if(Number.isFinite(result.player?.cooldowns?.jump))jumpIntent.serverCooldown=result.player.cooldowns.jump;}}
  else if(result.accepted===false){jumpRejections++;jumpIntent=null;}
  const authority=result.player&&(!lastAuthorityState||result.player.updatedAt>=lastAuthorityState.updatedAt)?result.player:lastAuthorityState;
  return authority?receive(authority,environment):state;
 }
 function predictBroomLanding(requestId,time,environment={}){
  if(state?.mode!=='fly'||landingIntent)return null;
  const result=startWorldAction(state,{kind:'broom',requestId},time,environment);if(result.error)return null;
  state=result.player;
  landingIntent={requestId,requestedAt:time,expiresAt:time+5,epoch:state.travelEpoch,id:state.id,serverStartAt:null};
  return state;
 }
 function resolveBroomLanding(result,environment={}){
  if(!landingIntent||result?.requestId!==landingIntent.requestId)return state;
  if(result.accepted&&result.action?.kind==='broom-land'){
   landingIntent.serverStartAt=result.action.startAt;
   return state;
  }
  if(result.accepted===false){
   landingIntent=null;
   if(result.player)return receive(result.player,environment);
  }
  return state;
 }
 function integrate(player,input,to,environment){
  let p=player;
  while(to-p.updatedAt>1e-6){const dt=Math.min(.05,to-p.updatedAt);p=advanceWorldPlayer(p,input,dt,p.updatedAt+dt,environment);steps++;}
  return p;
 }
 function integrateLocal(player,to,environment,record=false){
  let p=player,cursor=0;
  while(cursor+1<inputTimeline.length&&inputTimeline[cursor+1].at<=p.updatedAt+1e-6)cursor++;
  while(to-p.updatedAt>1e-6){
   const end=Math.min(to,inputTimeline[cursor+1]?.at??Infinity),input=timedInputs?inputTimeline[cursor].input:lastInput??zero(p);
   if(end-p.updatedAt<=1e-6){cursor++;continue;}
   if(record&&!timedInputs)history.push({from:p.updatedAt,to:end,input:{...input}});
   p=integrate(p,input,end,environment);
   if(end<to-1e-6){cursor++;inputBoundarySplits++;}
  }
  return p;
 }
 function presentation(){return state?{x:state.position.x+offset.x,y:state.position.y+offset.y,z:state.position.z+offset.z}:null;}
 function constrainPresentation(environment){
  const action=state.action;
  const landing=action?.authoredBroom&&action.kind==='broom-land';
  if(landing){
   // Keep the downward correction progressively smaller near the floor.
   // Feet and camera reach the authored contact on the simulation's frame.
   const margin=action.groundContact?0:Math.min(.18,Math.max(0,state.position.y-action.target.y)*.38);
   offset.y=Math.max(-margin,Math.min(margin,offset.y));
  }
  if(Math.hypot(offset.x,offset.y,offset.z)<.001||state.ride)return;
  const intended=presentation(),giant=state.giantUntil>state.updatedAt;
  // Both physical broom transitions use the walking sweep while airborne.
  // The free-flight minimum height otherwise suspends the visual body above
  // a legal contact, even after its presentation error has been reduced.
  const lifting=action?.authoredBroom&&action.kind==='broom-takeoff'&&state.updatedAt>=action.effectAt&&state.updatedAt<action.recoverAt;
  const options={...environment,mode:landing||lifting?'walk':state.mode,airborne:state.mode!=='walk'||!state.grounded,radius:giant?1.05:.35,bodyHeight:giant?5.4:1.8};
  // The displayed body has its own continuous collision path. Sweeping from
  // a freshly replayed authority position can cut across a column, discard
  // the whole smoothing offset, and throw an already legal runner backward.
  let origin=lastPresented??state.position;
  if(lastPresented&&resolveWorldStep(origin,origin,{...options,airborne:true}).blocked)origin=state.position;
  const sweep=point=>{
   const resolved=resolveWorldStep(origin,point,options);
   // Interpolation is not a new grounded walking command. In particular, an
   // X/Z offset can put a valid displayed foot over a lower support. Keep its
   // intended height when that same physical sweep is clear without adhesion.
   if(options.mode==='walk'&&!options.airborne&&!resolved.blocked&&resolved.position.y<point.y-.001){const free=resolveWorldStep(origin,point,{...options,airborne:true});if(!free.blocked)return free;}
   return resolved;
  };
  let safe=sweep(intended);
  if(safe.blocked){
   const move={x:intended.x-origin.x,y:intended.y-origin.y,z:intended.z-origin.z};let progress=0;
   for(const axis of['x','z','y']){if(Math.abs(move[axis])<1e-9)continue;const alternative=sweep({...origin,[axis]:intended[axis]}),p=(alternative.position.x-origin.x)*move.x+(alternative.position.y-origin.y)*move.y+(alternative.position.z-origin.z)*move.z;if(!alternative.blocked&&p>progress){safe=alternative;progress=p;}}
  }
  if(safe.blocked||distance(safe.position,intended)>.001){offset={x:safe.position.x-state.position.x,y:safe.position.y-state.position.y,z:safe.position.z-state.position.z};presentationClamps++;}
 }
 function receive(authority,environment){
  if(!authority||authority.updatedAt<lastAuthority)return state;
  lastAuthorityState=copy(authority);
  if(jumpIntent){
   const request=jumpIntent,a=authority.action,otherAction=a&&a.endAt>request.requestedAt&& (a.kind!=='jump'||a.requestId!==request.requestId),interrupted=authority.id!==request.id||authority.travelEpoch!==request.epoch||authority.ride||authority.mode!=='walk'||otherAction;
   if(interrupted)jumpIntent=null;
   else{
    if(a?.kind==='jump'&&a.requestId===request.requestId){if(!request.serverAction)jumpConfirmations++;request.serverAction=copy(a);if(Number.isFinite(authority.cooldowns?.jump))request.serverCooldown=authority.cooldowns.jump;}
    const completed=request.serverAction&&authority.grounded&&!a&&authority.updatedAt>=request.serverAction.endAt-.001;
    if(completed)jumpIntent=null;
    else if(authority.updatedAt>request.expiresAt){jumpIntent=null;jumpTimeouts++;}
    else{
     // Only our correlated jump follows its local button-press clock. Other
     // visitors and all other absolute-time actions retain the server clock.
     const action=copy(request.serverAction??request.localAction),shift=request.serverAction?request.requestedAt-request.serverAction.startAt:0;
     if(request.serverAction)for(const key of['startAt','effectAt','recoverAt','endAt'])action[key]+=shift;
     authority={...authority,action,cooldowns:{...authority.cooldowns,jump:Number.isFinite(request.serverCooldown)?request.serverCooldown+shift:request.localCooldown}};
    }
   }
  }
  let pendingLanding=false,landingTimeline=false;
  const landing=landingIntent,a=authority.action;
  if(landing){
   const own=a?.kind==='broom-land'&&a.requestId===landing.requestId;
   const interrupted=authority.id!==landing.id||authority.travelEpoch!==landing.epoch||authority.ride||authority.updatedAt>landing.expiresAt||a&&!own&&a.endAt>landing.requestedAt&&a.kind!=='broom-takeoff';
   if(interrupted)landingIntent=null;
   else if(own){landing.serverStartAt=a.startAt;landingTimeline=true;}
   else if(landing.serverStartAt===null||authority.updatedAt<landing.serverStartAt)pendingLanding=true;
   else {landingTimeline=authority.mode==='walk';landingIntent=null;}
  }
  const startSteps=steps;
  const authorityGap=Math.max(0,authority.updatedAt-lastAuthority),speed=Math.max(Math.hypot(WORLD_LIMITS.flySprintSpeed,WORLD_LIMITS.flySprintLiftSpeed),Math.hypot(authority.velocity?.x||0,authority.velocity?.y||0,authority.velocity?.z||0),Math.hypot(authorityVelocity?.x||0,authorityVelocity?.y||0,authorityVelocity?.z||0));
  const relocated=authorityPosition&&distance(authorityPosition,authority.position)>4+speed*authorityGap;
  lastAuthority=authority.updatedAt;authorityPosition={...authority.position};authorityVelocity=authority.velocity;
  const old=state,target=Math.max(authority.updatedAt,old?.updatedAt??authority.updatedAt),gap=old?authority.updatedAt-old.updatedAt:0;
  // Compare both trajectories at the same time. Comparing a newer packet to
  // the last rendered frame would manufacture a fresh one-frame lag at 20Hz.
  const aligned=old&&gap>0&&gap<=.25?integrateLocal(copy(old),authority.updatedAt,environment):old;
  const shown=aligned?{x:aligned.position.x+offset.x,y:aligned.position.y+offset.y,z:aligned.position.z+offset.z}:null;
  const hard=!old||old.id!==authority.id||old.travelEpoch!==authority.travelEpoch||!!relocated||!!old.ride||!!authority.ride;
  // Receipt of an older stationary snapshot does not acknowledge a short tap.
  // Keep that speculative locomotion until the corresponding edge is actually
  // consumed, while still accepting inventory/quest/server action fields.
  const pending=!hard&&authority.lastSeq<pendingEdgeSeq&&authority.updatedAt-pendingEdgeAt<5&&!authority.blocked&&old.mode===authority.mode&&old.action?.id===authority.action?.id;
  if(pending||!hard&&pendingLanding&&!authority.blocked){const kept=aligned??old;state={...copy(authority),position:{...kept.position},velocity:{...kept.velocity},yaw:kept.yaw,pitch:kept.pitch,mode:kept.mode,grounded:kept.grounded,updatedAt:kept.updatedAt,action:kept.action?copy(kept.action):null};deferredSnapshots++;constrainPresentation(environment);history=history.filter(frame=>frame.to>state.updatedAt-2);return state;}
  let next=copy(authority),replayFrom=authority.updatedAt;
  // A held-control edge has one stable, server-consumed clock anchor. A
  // heartbeat's variable uplink must not move that anchor every snapshot.
  // Older servers keep the acknowledged-input fallback.
  const ownJump=p=>jumpIntent&&p.action?.kind==='jump'&&p.action.requestId===jumpIntent.requestId;
  const edgeMark=inputMarks.get(authority.lastMotionEdgeSeq),edgeAnchored=Number.isFinite(edgeMark)&&Number.isFinite(authority.lastMotionEdgeAt)&&authority.lastMotionEdgeAt<=authority.updatedAt;
  const mark=edgeAnchored?edgeMark:inputMarks.get(authority.lastSeq),consumedAt=edgeAnchored?authority.lastMotionEdgeAt:authority.lastInputAt,free=p=>(!p.blocked||edgeAnchored)&&!p.ride&&(!p.action||p.action.element||ownJump(p))&&(p.mode!=='walk'||p.grounded||ownJump(p));
  if(!hard&&((pendingEdgeSeq>=0&&old.mode===authority.mode&&free(old)&&free(authority))||landingTimeline)){
   let at=Number.isFinite(mark)&&Number.isFinite(consumedAt)&&consumedAt<=authority.updatedAt?mark+authority.updatedAt-consumedAt:NaN;
   // The landing request itself is an input boundary, including a hover
   // without movement edges. Keep the pre-landing receipt delay out of replay.
   if(landingTimeline&&(!edgeAnchored||mark<landing.requestedAt))at=authority.updatedAt+landing.requestedAt-landing.serverStartAt;
   if(at<=target&&authority.updatedAt-at>=-.000001&&authority.updatedAt-at<=2){
    replayFrom=at;next.updatedAt=at;
    if(landingTimeline&&next.action?.requestId===landing.requestId)for(const key of['startAt','effectAt','recoverAt','endAt'])next.action[key]+=at-authority.updatedAt;
    timelineRebases++;if(edgeAnchored)edgeTimelineRebases++;
   }
  }
  // Snapshots can advance the local state between drawn frames. Those gaps
  // are still held-input time. Once input events have timestamps, replay that
  // timeline directly instead of treating missing rendered frames as stops.
  const legacyEnd=timedInputs?Math.min(target,inputTimeline[0].at):target;
  for(const frame of history){
   if(frame.to<=next.updatedAt||frame.from>=legacyEnd)continue;
   const end=Math.min(frame.to,legacyEnd);
   if(frame.from>next.updatedAt)next=integrate(next,zero(next),frame.from,environment);
   next=integrate(next,frame.input,end,environment);
  }
  if(target>next.updatedAt)next=integrateLocal(next,target,environment);
  state=next;lastCorrection=shown?distance(shown,next.position):0;
  if(hard){offset={x:0,y:0,z:0};lastPresented=null;if(old)snaps++;}
  else offset={x:shown.x-next.position.x,y:shown.y-next.position.y,z:shown.z-next.position.z};
  constrainPresentation(environment);
  history=history.filter(frame=>frame.to>replayFrom-.05);
  replaySteps=steps-startSteps;
  return state;
 }
 function advance(input,time,dt,environment){
  if(!state)return null;
  if(jumpIntent&&time>jumpIntent.expiresAt){jumpIntent=null;jumpTimeouts++;}
  if(landingIntent&&time>landingIntent.expiresAt)landingIntent=null;
  const startSteps=steps;requestedTime=time;
  const from=state.updatedAt,to=Math.max(from,Math.min(time,from+.25)),before=state.position;
  if(timedInputs)setInputAt(input,time);else lastInput={...input};
  if(Number.isSafeInteger(input.seq))inputMarks.set(input.seq,time);
  if(to>from)state=integrateLocal(state,to,environment,true);
  // Fast exponential error removal can exceed this frame's real movement and
  // visibly walk backwards on WAN. Bound its speed and opposite-travel part.
  const amount=1-Math.exp(-Math.max(0,dt)*10),length=Math.hypot(offset.x,offset.y,offset.z),factor=length?Math.min(amount,Math.max(0,dt)*4/length):0;
  const correction={x:-offset.x*factor,y:-offset.y*factor,z:-offset.z*factor},move={x:state.position.x-before.x,y:state.position.y-before.y,z:state.position.z-before.z};let bounded=factor<amount&&length>.000001;
  const horizontal=Math.hypot(move.x,move.z);if(horizontal>.000001)lastMotion={x:move.x/horizontal,z:move.z/horizontal};
  for(const axis of ['x','y','z'])if(Math.abs(move[axis])>.000001&&correction[axis]*move[axis]<0&&Math.abs(correction[axis])>Math.abs(move[axis])*.5){correction[axis]=-move[axis]*.5;bounded=true;}
  // A packet may already have advanced simulation to this frame's time.
  // Bound against the last drawn point as well, including a zero-step frame;
  // lateral corrections and corrections after release still converge normally.
  const inputLength=Math.hypot(input.forward,input.strafe);
  if(lastPresented&&inputLength>.000001&&!state.blocked&&!state.ride){
   const x=(-Math.sin(input.yaw)*input.forward+Math.cos(input.yaw)*input.strafe)/inputLength,z=(-Math.cos(input.yaw)*input.forward-Math.sin(input.yaw)*input.strafe)/inputLength;
   const progress=(state.position.x+offset.x-lastPresented.x)*x+(state.position.z+offset.z-lastPresented.z)*z,along=correction.x*x+correction.z*z,limit=-Math.max(0,progress)*.5;
   if(along<limit){correction.x+=(limit-along)*x;correction.z+=(limit-along)*z;bounded=true;}
  }
  // Flight/dive lift is an independent velocity axis, not a normalized 3D
  // movement vector. Broom choreography and surface swimming own their height.
  const motionAction=state.action,freeLift=(state.mode==='fly'||state.mode==='dive')&&!['broom-takeoff','broom-land'].includes(motionAction?.kind)&&(!motionAction||time>=motionAction.endAt||motionAction.element||motionAction.kind==='jump');
  if(lastPresented&&freeLift&&Math.abs(input.lift)>.000001&&!state.blocked&&!state.ride){
   const sign=Math.sign(input.lift),progress=(state.position.y+offset.y-lastPresented.y)*sign,along=correction.y*sign,limit=-Math.max(0,progress)*.5;
   if(along<limit){correction.y=limit*sign;bounded=true;}
  }
  if(bounded)boundedCorrections++;
  offset.x+=correction.x;offset.y+=correction.y;offset.z+=correction.z;
  // After a negotiated tap, a tiny presentation-only stop offset may wait
  // for the next movement. Clamp against the last drawn frame, not an
  // intermediate replay position. Real walls, rides and relocations win.
  const idleContact=state.grounded&&state.mode==='walk'||state.mode==='fly'&&input.lift===0;
  const stopTolerance=state.mode==='fly'||landingIntent?WORLD_LIMITS.flySprintSpeed/WORLD_LIMITS.tickRate:WORLD_LIMITS.sprintSpeed/WORLD_LIMITS.tickRate+.14;
  if(pendingEdgeSeq>=0&&inputLength===0&&!state.blocked&&idleContact&&lastPresented&&Math.hypot(lastPresented.x-state.position.x,lastPresented.z-state.position.z)<=stopTolerance){const shown=presentation(),back=(shown.x-lastPresented.x)*lastMotion.x+(shown.z-lastPresented.z)*lastMotion.z;if(back<0){offset.x-=back*lastMotion.x;offset.z-=back*lastMotion.z;idleStopHolds++;}}
  constrainPresentation(environment);
  lastPresented=presentation();
  history=history.filter(frame=>frame.to>state.updatedAt-2);for(const[seq,at]of inputMarks)if(at<state.updatedAt-2&&seq!==pendingEdgeSeq&&seq!==lastAuthorityState?.lastMotionEdgeSeq)inputMarks.delete(seq);
  while(inputTimeline.length>1&&inputTimeline[1].at<=state.updatedAt-2)inputTimeline.shift();
  advanceSteps=steps-startSteps;
  return state;
 }
 return {receive,advance,presentation,predictJump,resolveJump,clearPendingJump,predictBroomLanding,resolveBroomLanding,setInputAt,noteInputEdge:(seq,time)=>{if(Number.isSafeInteger(seq)&&seq>pendingEdgeSeq&&Number.isFinite(time)){pendingEdgeSeq=seq;pendingEdgeAt=time;inputMarks.set(seq,time);}},setInput:input=>{lastInput={...input};},stats:()=>({pendingEdgeSeq,deferredSnapshots,idleStopHolds,timelineRebases,edgeTimelineRebases,timedInputs,inputTimelineFrames:inputTimeline.length,inputBoundarySplits,pendingJumpRequestId:jumpIntent?.requestId??null,jumpPredictions,jumpRejections,jumpConfirmations,jumpTimeouts,latestAuthorityUpdatedAt:lastAuthorityState?.updatedAt??null,latestAuthorityLastSeq:lastAuthorityState?.lastSeq??null,latestAuthorityMotionEdgeSeq:lastAuthorityState?.lastMotionEdgeSeq??null,latestAuthorityMotionEdgeAt:lastAuthorityState?.lastMotionEdgeAt??null,acknowledgedEdgeMark:inputMarks.get(lastAuthorityState?.lastMotionEdgeSeq)??null,latestAuthorityLastInputAt:lastAuthorityState?.lastInputAt??null,acknowledgedMark:inputMarks.get(lastAuthorityState?.lastSeq)??null,inputMarks:inputMarks.size,oldestInputMark:inputMarks.values().next().value??null,requestedTime,stateUpdatedAt:state?.updatedAt??null,historyFrames:history.length,correctionDistance:lastCorrection,remainingDisplayError:Math.hypot(offset.x,offset.y,offset.z),hardSnaps:snaps,boundedCorrections,presentationClamps,integrationSteps:steps,lastReplaySteps:replaySteps,lastAdvanceSteps:advanceSteps,simulationLagMs:state?Math.max(0,requestedTime-state.updatedAt)*1000:0})};
}

export function locomotionFacing(player,lookYaw,previousYaw,input=null){
 if(player.ride)return player.yaw;
 if(player.action?.kind?.startsWith('broom-')||player.fishing)return lookYaw;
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
