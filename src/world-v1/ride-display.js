// Empty rides use the same authored animation as an occupied run. Everyone
// samples the same absolute cycle, followed by a short station dwell.
const mod=(v,n)=>((v%n)+n)%n;
export function emptyRideCycle(def,time,idleSince=0){
 const duration=Math.max(1,def?.duration||42),dwell=8,phase=mod(time-idleSince,duration+dwell),running=phase<duration;
 return{elapsed:running?phase:duration,gateOpen:running?0:Math.min(1,(phase-duration)/.8),parkAt:running?time+duration-phase:time};
}
export function rideDisplayPose(def,state,time){
 const start=def?.animation?.glTFStart??def?.animation?.start??0,duration=def?.duration||42;
 if(!state||state.phase==='idle'){const p=emptyRideCycle(def,time,state?.idleSince);return{clipTime:start+p.elapsed,gateOpen:p.gateOpen,empty:true};}
 if(state.phase==='boarding'&&time<(state.emptyRunEndAt??0)){const p=emptyRideCycle(def,time,state.idleSince);return{clipTime:start+p.elapsed,gateOpen:0,empty:true};}
 const elapsed=state.startAt==null?0:Math.max(0,Math.min(duration,time-state.startAt));
 const smooth=(v)=>{v=Math.max(0,Math.min(1,v/.8));return v*v*(3-2*v);};
 const gateOpen=state.phase==='running'?0:state.phase==='boarding'?smooth((state.startAt??time)-time):state.phase==='exiting'?smooth(time-(state.startAt+duration)):1;
 return{clipTime:start+elapsed,gateOpen,empty:false};
}
