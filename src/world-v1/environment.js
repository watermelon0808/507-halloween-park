const phases=new WeakMap();

// Keep the arrays stable: the collision solver builds a spatial index per array.
// Servers and clients choose the same authoritative day/night collision layer.
export function getWorldEnvironment(environment={},mode='day'){
 const day=environment.dayColliders||[],night=environment.nightColliders||[];
 const dayFloors=environment.dayWalkSurfaces||[],nightFloors=environment.nightWalkSurfaces||[];
 if(!day.length&&!night.length&&!dayFloors.length&&!nightFloors.length)return environment;
 let variants=phases.get(environment);
 if(!variants){
  variants={};
  for(const phase of ['day','night'])variants[phase]={...environment,
   colliders:[...(environment.colliders||[]),...(phase==='night'?night:day)],
   walkSurfaces:[...(environment.walkSurfaces||[]),...(phase==='night'?nightFloors:dayFloors)]};
  phases.set(environment,variants);
 }
 return variants[mode==='night'?'night':'day'];
}
