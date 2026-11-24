import {getRideClipElapsed} from './ride-playback.js';

// Empty rides use the same authored animation as an occupied run. Everyone
// samples the same absolute cycle, followed by a short station dwell.
const mod=(v,n)=>((v%n)+n)%n;
export function emptyRideCycle(def,time,idleSince=0){
 // The main park holds its just-serviced train at the station. The
 // full-world exhibition can still exercise the complete unoccupied lap.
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
export function rideDisplayPose(def,state,time){
 const start=def?.animation?.glTFStart??def?.animation?.start??0,duration=def?.duration||42;
 if(!state||state.phase==='idle'){const p=emptyRideCycle(def,time,state?.idleSince);return{clipTime:start+getRideClipElapsed(def,p.elapsed),gateOpen:p.gateOpen,empty:true};}
 if(state.phase==='boarding'&&time<(state.emptyRunEndAt??0)){const p=emptyRideCycle(def,time,state.idleSince);return{clipTime:start+getRideClipElapsed(def,p.elapsed),gateOpen:0,empty:true};}
 const elapsed=state.startAt==null?0:Math.max(0,Math.min(duration,time-state.startAt));
 const smooth=(v)=>{v=Math.max(0,Math.min(1,v/.8));return v*v*(3-2*v);};
 const gateOpen=state.phase==='running'?0:state.phase==='boarding'?smooth((state.startAt??time)-time):state.phase==='exiting'?smooth(time-(state.startAt+duration)):1;
 return{clipTime:start+getRideClipElapsed(def,elapsed),gateOpen,empty:false};
}
