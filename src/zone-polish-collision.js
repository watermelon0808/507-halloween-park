import { ZONE_POLISH_SOLIDS } from './zone-polish-layout.js';

// These are the small solid volumes exported alongside the authored V3 props.
// The old district walls/doors/floors remain the original shared contract.
export function resolveZonePolishStep(current,next,mode='walk'){
  for(const b of ZONE_POLISH_SOLIDS){
    if(Math.max(current.x,next.x)<b.minX-.35||Math.min(current.x,next.x)>b.maxX+.35||Math.max(current.z,next.z)<b.minZ-.35||Math.min(current.z,next.z)>b.maxZ+.35||Math.max(current.y,next.y)+1.8<b.minY||Math.min(current.y,next.y)>b.maxY)continue;
    let enter=0,exit=1;
    for(const axis of ['x','y','z']){
      const name=axis.toUpperCase(),lo=b['min'+name]-(axis==='y'?1.8:.35),hi=b['max'+name]+(axis==='y'?0:.35),delta=next[axis]-current[axis];
      if(Math.abs(delta)<1e-10){if(current[axis]<=lo||current[axis]>=hi){enter=2;break;}}
      else{const a=(lo-current[axis])/delta,c=(hi-current[axis])/delta;enter=Math.max(enter,Math.min(a,c));exit=Math.min(exit,Math.max(a,c));}
    }
    if(enter<=exit)return{position:{x:current.x,y:current.y,z:current.z},mode,blocked:true,solid:b.id};
  }
  return{position:{x:next.x,y:next.y,z:next.z},mode,blocked:false};
}
