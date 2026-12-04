import {getRideClipElapsed} from './ride-playback.js';

// Empty rides use the same authored animation as an occupied run. Everyone
// samples the same absolute cycle, followed by a short station dwell.
const mod=(v,n)=>((v%n)+n)%n;
// Clip intervals measured on the shipped meshes. A carousel index must
// preserve the horses' bob as well as their angular positions.
const showcases={
 ferris:{period:3.8,pitch:5.25,clipLength:42},
 carousel:{period:4.6,pitch:10.5,clipLength:42},
 pirate:{period:3.5,swing:2.3},
 coaster:{period:8.4,shuttle:1.7},
 drop:{period:3.8,shuttle:2},
};
// The ten-horse carousel reuses the authored station pose once per turn.
// Dock at a full turn so every seat can use the original occupied clip.
const tenHorseShow={...showcases.carousel,period:9.2,pitch:21,resetDockedClip:true};
const showcaseFor=def=>def?.emptyShow==='carousel'&&def.boarding?.boardableSeatIndices?.length===10
 ?tenHorseShow:showcases[def?.emptyShow];
export function emptyShowPose(def,time,idleSince=0,offset=0){
 const show=showcaseFor(def);
 if(!show)return null;
 const elapsed=Math.max(0,time-(idleSince??0)),phase=mod(elapsed,show.period)/show.period;
 if(show.pitch){
  const clip=mod(offset+mod(elapsed,show.period*show.clipLength/show.pitch)*show.pitch/show.period,show.clipLength);
  const advance=phase<1e-7?0:show.pitch*(1-phase);
  const dock=mod(Math.round((clip+advance)/show.pitch)*show.pitch,show.clipLength);
  return{clip,dock,advance,parkAt:time+advance/show.pitch*show.period*1.25};
 }
 const atStation=getRideClipElapsed(def,0);
 const delta=show.swing?show.swing*Math.sin(Math.PI*phase)**2*(Math.floor(elapsed/show.period)%2?-1:1)
  :show.shuttle*(1-Math.cos(2*Math.PI*phase))/2;
 return{clip:atStation+delta,parkAt:phase<1e-7?time:time+show.period*(1-phase)};
}
export function emptyRideCycle(def,time,idleSince=0){
 const show=emptyShowPose(def,time,idleSince);
 if(show)return {gateOpen:0,parkAt:show.parkAt,clip:show.clip};
 if(def?.idleAtStation)return{elapsed:0,gateOpen:1,parkAt:time};
 const duration=Math.max(1,def?.duration||42),dwell=8,phase=mod(time-idleSince,duration+dwell),running=phase<duration;
 return{elapsed:running?phase:duration,gateOpen:running?0:Math.min(1,(phase-duration)/.8),parkAt:running?time+duration-phase:time};
}

export function queuedRideFor(rideStates,playerId){
 if(!playerId)return null;
 for(const ride of Object.values(rideStates??{})){
  const index=ride.queue?.indexOf(playerId)??-1;
  if(index>=0)return{ride,index};
 }
 return null;
}

function formatRideCountdown(seconds){
 return `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;
}

export function rideBookingStatus(def,state,time){
 if((def?.boarding?.path?.length??0)<2)return null;
 const seats=def.boarding.boardableSeatIndices??def.boardableSeatIndices??def.seats;
 const capacity=seats?.length??0;
 if(!capacity)return null;
 const reserved=Object.values(state?.seats??{}).filter(Boolean).length;
 const places=`已预约 ${reserved}/${capacity} 席`;
 if(!state||state.phase==='idle')return {queueOnly:false,text:`首张票售出后 2 分钟发车 · ${places}`};
 if(state.phase==='boarding'){
  const cutoff=state.admissionClosesAt??state.startAt;
  if(!Number.isFinite(cutoff))return null;
  const remaining=Math.max(0,Math.ceil(cutoff-time));
  if(!remaining){
   const untilStart=Math.max(0,Math.ceil((state.startAt??time)-time));
   return {queueOnly:true,text:`本班预约截止 · ${untilStart?'等待就座，发车 '+formatRideCountdown(untilStart):'正在发车'} · ${places}`};
  }
  const full=reserved>=capacity;
  const label=state.startAt>cutoff+.01?'预约倒计时':'发车倒计时';
  return {queueOnly:full,text:`${label} ${formatRideCountdown(remaining)} · ${places}${full?' · 已满座':''}`};
 }
 if(state.phase==='running'||state.phase==='exiting')return {queueOnly:true,text:state.phase==='running'?'本班运行中，可排下一班':'本班正在离场，可排下一班'};
 return null;
}

export function passengerExitLabel(passenger,shared,time){
 if(!passenger||passenger.phase==='exiting')return '';
 const departing=shared?.phase==='boarding'||!shared&&['boarding','seated'].includes(passenger.phase);
 if(departing)return time<(shared?.startAt??passenger.startAt)?'取消预约':'';
 return '提前结束';
}

export function nearbyRideBooking(defs,rides,position){
 if(!position)return null;
 let nearest=null,minDistance=20*20;
 for(const ride of Object.values(rides??{})){
  if(ride.phase!=='boarding')continue;
  const def=defs?.[ride.id],boarding=def?.boarding;
  if((boarding?.path?.length??0)<2)continue;
  const entrance=boarding.entrance??def.entrance??boarding.path[0];
  const x=entrance.x??entrance[0],y=entrance.y??entrance[1],z=entrance.z??entrance[2];
  const distance=(position.x-x)**2+(position.y-y)**2+(position.z-z)**2;
  if(distance<=minDistance){nearest=ride;minDistance=distance;}
 }
 return nearest;
}

export function rideDisplayPose(def,state,time){
 const start=def?.animation?.glTFStart??def?.animation?.start??0,duration=def?.duration||42;
 const show=showcaseFor(def),offset=state?.stationOffset??0;
 if(show&&(!state||state.phase==='idle'))return{clipTime:start+emptyShowPose(def,time,state?.idleSince,offset).clip,gateOpen:0,empty:true};
 if(!state||state.phase==='idle'){const p=emptyRideCycle(def,time,state?.idleSince);return{clipTime:start+getRideClipElapsed(def,p.elapsed),gateOpen:p.gateOpen,empty:true};}
 if(show&&state.phase==='boarding'&&time<state.emptyRunEndAt){
  let clip;
  if(show.pitch){
   const brake=state.emptyBrake;
   const u=Math.max(0,Math.min(1,(time-brake.at)/(state.emptyRunEndAt-brake.at)));
   // Match the incoming wheel speed and finish at rest at the next real cabin.
   clip=mod(brake.clip+brake.advance*u*(1.25+u*(.5-.75*u)),show.clipLength);
  }else clip=emptyShowPose(def,time,state.idleSince).clip;
  return{clipTime:start+clip,gateOpen:0,empty:true};
 }
 if(state.phase==='boarding'&&time<(state.emptyRunEndAt??0)){const p=emptyRideCycle(def,time,state.idleSince);return{clipTime:start+getRideClipElapsed(def,p.elapsed),gateOpen:0,empty:true};}
 const elapsed=state.startAt==null?0:Math.max(0,Math.min(duration,time-state.startAt));
 const smooth=(v)=>{v=Math.max(0,Math.min(1,v/.8));return v*v*(3-2*v);};
 let gateOpen=state.phase==='running'?0:state.phase==='boarding'?smooth((state.startAt??time)-time):state.phase==='exiting'?smooth(time-(state.startAt+duration)):1;
 if(show&&state.phase==='boarding')gateOpen*=smooth(time-state.emptyRunEndAt);
 let clip=getRideClipElapsed(def,elapsed);
 if(show?.pitch&&offset&&!show.resetDockedClip)clip=mod(clip+offset,show.clipLength);
 const door=def?.emptyShow==='ferris'&&offset?{doorIndex:Math.round(offset/show.pitch)}:{};
 return{clipTime:start+clip,gateOpen,empty:false,...door};
}
