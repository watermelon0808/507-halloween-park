// Water can be drawn into both Three's transmission buffer and the main HDR
// target. Both draws use the same camera and world state; refresh its mirror
// once for that camera per world frame, keeping the existing target/resolution.
export function createFrameReflectionUpdate(update){
 let frame=0,updates=0,draws=0;const cameras=new WeakMap();
 return {
  beginFrame(){frame++;updates=0;draws=0;},
  render(...args){draws++;const camera=args[2];if(cameras.get(camera)===frame)return;cameras.set(camera,frame);updates++;return update.apply(this,args);},
  stats:()=>({draws,updates}),
 };
}

// Cache only exactly equal clip/gate poses. Running rides and animated boarding
// gates still sample every changed pose, including time rewinds/restarts.
export function shouldSampleRidePose(pack,time,gateOpen){
 if(pack.sampledClipTime===time&&pack.sampledGateOpen===gateOpen)return false;
 pack.sampledClipTime=time;pack.sampledGateOpen=gateOpen;return true;
}
