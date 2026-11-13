const mix=(a,b,t)=>a+(b-a)*t;
// Lift the end of the boom enough to clear the same terrain layer as its
// target. A cave roof or the ground above the cave must never be sampled here.
export function terrainSafeCameraEnd(target,desired,{sampleFloor,clearance=.38,maxLift=5}={}){
 const end={...desired};if(!sampleFloor)return end;let lift=0;
 for(let i=1;i<=12;i++){const t=i/12,p={x:mix(target.x,end.x,t),y:mix(target.y,end.y,t),z:mix(target.z,end.z,t)},h=sampleFloor(p);if(Number.isFinite(h))lift=Math.max(lift,(h+clearance-p.y)/t);}
 end.y+=Math.max(0,Math.min(maxLift,lift));return end;
}
export function cameraBodyOpacity(distance,scale=1){
 const d=distance/Math.max(.1,scale);return Math.max(0,Math.min(1,(d-.75)/1.65));
}
export function cameraSideAngles(previous=0){return[previous,...[0,.32,-.32,.65,-.65,1.05,-1.05].filter(v=>v!==previous)];}
