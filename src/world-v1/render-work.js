// Water can be drawn into both Three's transmission buffer and the main HDR
// target. Both draws use the same camera and world state; refresh its mirror
// once for that camera per world frame, keeping the existing target/resolution.
// Refresh immediately after a strong camera move, otherwise reuse the
// auxiliary render targets for the configured interval.
export function createViewRefresh({seconds,move,turn}){
 const rotationLimit=Math.cos(turn/2);
 let previous=null;
 return (time,camera)=>{
  const {x,y,z}=camera.position,q=camera.quaternion;
  if(previous&&time>=previous.time&&time-previous.time<seconds&&
     (previous.x-x)**2+(previous.y-y)**2+(previous.z-z)**2<move**2&&
     Math.abs(previous.qx*q.x+previous.qy*q.y+previous.qz*q.z+previous.qw*q.w)>rotationLimit)return false;
  previous={time,x,y,z,qx:q.x,qy:q.y,qz:q.z,qw:q.w};return true;
 };
}

export function createFrameReflectionUpdate(update){
 let frame=0,updates=0,draws=0,allowUpdate=true;const cameras=new WeakMap();
 return {
  beginFrame(refresh=true){frame++;updates=0;draws=0;allowUpdate=refresh;},
  render(...args){draws++;const camera=args[2];if(!allowUpdate||cameras.get(camera)===frame)return;cameras.set(camera,frame);updates++;return update.apply(this,args);},
  stats:()=>({draws,updates}),
 };
}

// Cache only exactly equal clip/gate poses. Running rides and animated boarding
// gates still sample every changed pose, including time rewinds/restarts.
export function shouldSampleRidePose(pack,time,gateOpen){
 if(pack.sampledClipTime===time&&pack.sampledGateOpen===gateOpen)return false;
 pack.sampledClipTime=time;pack.sampledGateOpen=gateOpen;return true;
}
