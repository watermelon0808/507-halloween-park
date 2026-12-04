import {Raycaster,Vector3,Matrix3,Matrix4,Sphere,Mesh} from 'three';
import {terrainSafeCameraEnd,cameraSideAngles,isSoftCameraMaterial} from './camera-comfort.js';
import {isCameraObstacle} from './ride-camera.js';
import {STATIC_CAMERA_PROXY_LAYER} from './static-batches.js';
import {markCameraRaycaster,withCameraRaycastAllHits,createCameraSightSweep} from './camera-raycast.js';

// Decorative canvas can intersect the avatar's head during a normal jump.
// It may locally fade for visibility; it remains a physical camera obstacle.
const softHeadRay=markCameraRaycaster(new Raycaster()),softHeadHits=[],softHeadAxes=[new Vector3(0,1,0),new Vector3(0,-1,0),new Vector3(1,0,0),new Vector3(-1,0,0),new Vector3(0,0,1),new Vector3(0,0,-1)];softHeadRay.layers.enable(STATIC_CAMERA_PROXY_LAYER);
export function isNearHeadSoftCameraHit(hit,anchor,scale=1,contactCache=null,counts=null){
 if(!anchor||!hit?.point||!hit.object)return false;
 const material=Array.isArray(hit.object.material)?hit.object.material[hit.face?.materialIndex||0]:hit.object.material;
 if(!isSoftCameraMaterial(material)||hit.object.isSkinnedMesh||hit.point.distanceToSquared(anchor)>(1.8*scale)**2)return false;
 if(hit.point.distanceToSquared(anchor)<=(.35*scale)**2)return true;
 if(contactCache?.has(hit.object))return contactCache.get(hit.object);
 // A shallow view can hit the far end of the same awning while the actual
 // head is only centimetres below it. Confirm local canvas contact with exact
 // short rays instead of widening the visibility exemption to distant fabric.
 let contact=false;softHeadRay.near=0;softHeadRay.far=.35*scale;
 for(const axis of softHeadAxes){softHeadRay.set(anchor,axis);softHeadHits.length=0;softHeadRay.intersectObject(hit.object,false,softHeadHits);if(counts){counts.raycasts++;counts.softContactRays++;}if(softHeadHits.some(h=>isSoftCameraMaterial(Array.isArray(h.object.material)?h.object.material[h.face?.materialIndex||0]:h.object.material))){contact=true;break;}}
 contactCache?.set(hit.object,contact);softHeadHits.length=0;return contact;
}

// Keep exact triangle and terrain tests; only skip meshes the old final-hit
// filter would discard. Scratch storage is reused across angles and frames.
export function createChaseCameraProbe(){
 const ray=new Raycaster(),active=[],activeBounds=[],rayCandidates=[],worldBounds=new WeakMap(),hits=[],up=new Vector3(0,1,0),origin=new Vector3(),base=new Vector3(),offset=new Vector3(),desired=new Vector3(),end=new Vector3(),point={},probeDirection=new Vector3();
 const softOccluders=[],softSeen=new Set(),softContacts=new Map(),best={angle:0,allowed:0,direction:new Vector3()},result={angle:0,allowed:0,direction:new Vector3(),target:origin,position:new Vector3(),softOccluders},counts={sourceCandidates:0,visibleCandidates:0,raycasts:0,floorSamples:0,shoulderChecks:0,shoulderClamped:false,trajectoryChecks:0,trajectorySlides:0,trajectoryEscapes:0,anticipationChecks:0,anticipationMeshes:0,anticipationInstances:0,anticipationBoundsTests:0,anticipationTriangles:0,anticipationBvhNodes:0,anticipationUnknowns:0,anticipationBudgetLimited:0,anticipationMs:0,anticipating:false,softOcclusions:0,softContactRays:0,boundsCacheHits:0,boundsRefreshed:0,broadPhaseTests:0,broadPhaseRejected:0,triangleCandidates:0,trajectoryLimited:false,safetyClamped:false};
 const previousPosition=new Vector3(),previousAnchor=new Vector3(),previousShoulder=new Vector3(),shoulderGoal=new Vector3(),translated=new Vector3(),candidate=new Vector3(),ideal=new Vector3(),toward=new Vector3(),fallback=new Vector3(),terrainEnd=new Vector3();let following=false,visibilityFloor=null,visibilityScale=1;
 const slideStart=new Vector3(),slideGoal=new Vector3(),slideRemaining=new Vector3(),slideNormal=new Vector3(),normalMatrix=new Matrix3(),instanceMatrix=new Matrix4();let lastHit=null,softAnchor=null,softScale=1;
 const edgeVertices=[new Vector3(),new Vector3(),new Vector3()],edgeNormal=new Vector3(),edgeDelta=new Vector3(),edgeBase=new Vector3(),edgeInstanceMatrix=new Matrix4();
 const forecastDelta=new Vector3(),forecastCameraMotion=new Vector3(),headMotion=new Vector3(),previousHeadMotion=new Vector3(),anticipationGoal=new Vector3(),sightSweep=createCameraSightSweep();let anticipationTime=0,centredClearTime=0;
 const escapeDirections=[new Vector3(0,1,0),new Vector3(0,-1,0),new Vector3(1,0,0),new Vector3(-1,0,0),new Vector3(0,0,1),new Vector3(0,0,-1)];
 markCameraRaycaster(ray);
 ray.layers.enable(STATIC_CAMERA_PROXY_LAYER);
 function bound(mesh){
  // Unknown/custom pickers, deformed characters and instance aggregates keep
  // their original path. A native mesh uses the same conservative sphere as
  // THREE.Mesh.raycast; a frozen matrix can reuse its exact world transform.
  if(!mesh.isMesh||mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.isBatchedMesh||mesh.morphTargetInfluences||mesh.raycast!==Mesh.prototype.raycast)return null;
  const geometry=mesh.geometry;if(!geometry?.attributes.position)return null;if(!geometry.boundingSphere)geometry.computeBoundingSphere();const local=geometry.boundingSphere;
  if(!local||!Number.isFinite(local.radius)||local.radius<0)return null;
  let cached=worldBounds.get(mesh);if(!cached){cached={sphere:new Sphere(),matrix:new Float64Array(16)};worldBounds.set(mesh,cached);}
  const matrix=mesh.matrixWorld.elements,position=geometry.attributes.position,positionVersion=position.isInterleavedBufferAttribute?position.data.version:position.version,indexVersion=geometry.index?.version;
  let same=mesh.matrixAutoUpdate===false&&mesh.matrixWorldAutoUpdate===false&&cached.geometry===geometry&&cached.position===position&&cached.positionVersion===positionVersion&&cached.indexVersion===indexVersion&&cached.x===local.center.x&&cached.y===local.center.y&&cached.z===local.center.z&&cached.radius===local.radius;
  if(same)for(let i=0;i<16;i++)if(cached.matrix[i]!==matrix[i]){same=false;break;}
  if(same){counts.boundsCacheHits++;return cached.sphere;}
  cached.geometry=geometry;cached.position=position;cached.positionVersion=positionVersion;cached.indexVersion=indexVersion;cached.x=local.center.x;cached.y=local.center.y;cached.z=local.center.z;cached.radius=local.radius;cached.matrix.set(matrix);cached.sphere.copy(local).applyMatrix4(mesh.matrixWorld);counts.boundsRefreshed++;return cached.sphere;
 }
 const intersect=()=>{
  rayCandidates.length=0;const o=ray.ray.origin,d=ray.ray.direction,unit=Math.abs(d.lengthSq()-1)<1e-8;
  for(let i=0;i<active.length;i++){
   const sphere=activeBounds[i];counts.broadPhaseTests++;
   if(sphere&&unit){const c=sphere.center,t=Math.max(ray.near,Math.min(ray.far,(c.x-o.x)*d.x+(c.y-o.y)*d.y+(c.z-o.z)*d.z)),x=c.x-o.x-d.x*t,y=c.y-o.y-d.y*t,z=c.z-o.z-d.z*t,pad=1e-7*(1+sphere.radius+Math.max(Math.abs(c.x),Math.abs(c.y),Math.abs(c.z),Math.abs(o.x),Math.abs(o.y),Math.abs(o.z)));if(x*x+y*y+z*z>(sphere.radius+pad)**2){counts.broadPhaseRejected++;continue;}}
   rayCandidates.push(active[i]);
  }
  counts.triangleCandidates+=rayCandidates.length;return ray.intersectObjects(rayCandidates,false,hits);
 };
 function firstHit(from,direction,distance,allowSoft=false){
  ray.set(from,direction);ray.far=distance;const near=ray.near;let hit=null;
  try{
   ray.near=0;hits.length=0;if(allowSoft)withCameraRaycastAllHits(ray,intersect);else intersect();counts.raycasts++;
   for(const found of hits){
    if(found.distance<0)continue;hit=found;
    if(!allowSoft||!isNearHeadSoftCameraHit(hit,softAnchor,softScale,softContacts,counts))return hit;
    if(!softSeen.has(hit.object)){softSeen.add(hit.object);softOccluders.push(hit.object);counts.softOcclusions++;}
   }
   return null;
  }finally{ray.near=near;}
 }
 function clearance(from,to,gap=.25,allowSoft=false){
  probeDirection.copy(to).sub(from);const length=probeDirection.length();lastHit=null;if(length<1e-9)return length;
  const hit=firstHit(from,probeDirection.multiplyScalar(1/length),length,allowSoft);counts.trajectoryChecks++;lastHit=hit;return hit?Math.max(0,hit.distance-gap):length;
 }
 function visible(from,to){
  if(clearance(from,to,.25,true)<from.distanceTo(to)-1e-6)return false;
  terrainSafeCameraEnd(from,to,{sampleFloor:visibilityFloor,maxLift:5*visibilityScale},terrainEnd,point);return terrainEnd.y<=to.y+1e-6;
 }
 function sweep(from,to){const length=from.distanceTo(to),allowed=clearance(from,to);if(allowed<length&&length>1e-9)to.copy(from).addScaledVector(probeDirection,allowed);return to;}
 function slide(from,to){
  slideStart.copy(from);slideGoal.copy(to);
  for(let i=0;i<2;i++){
   const length=slideStart.distanceTo(to),allowed=clearance(slideStart,to);if(allowed>=length-1e-7)return to;
   const hit=lastHit;to.copy(slideStart).addScaledVector(probeDirection,allowed);
   if(!hit?.face)return to;
   if(hit.instanceId!==undefined&&hit.object.isInstancedMesh){hit.object.getMatrixAt(hit.instanceId,instanceMatrix);instanceMatrix.premultiply(hit.object.matrixWorld);normalMatrix.getNormalMatrix(instanceMatrix);}else normalMatrix.getNormalMatrix(hit.object.matrixWorld);
   slideNormal.copy(hit.face.normal).applyNormalMatrix(normalMatrix);slideRemaining.copy(slideGoal).sub(to);slideRemaining.addScaledVector(slideNormal,-slideRemaining.dot(slideNormal));
   if(slideRemaining.lengthSq()<1e-12)return to;
   slideStart.copy(to);to.add(slideRemaining);counts.trajectorySlides++;
  }
  return sweep(slideStart,to);
 }
 let previousLookYaw=0,orbiting=false;
 const signedAngle=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
 function follow(anchor,dt,reset,scale,lookYaw){
  const elapsed=Math.min(.05,Math.max(0,dt));
  if(!following||reset)orbiting=false;
  else if(Math.abs(signedAngle(lookYaw-previousLookYaw))>elapsed*2.5)orbiting=true;
  previousLookYaw=lookYaw;
  ideal.copy(origin).addScaledVector(result.direction,result.allowed);
  if(!following||reset){anticipationTime=0;previousHeadMotion.set(0,0,0);result.position.copy(ideal);sweep(anchor,result.position);}
  else{
   // A new boom ray can hit the near face of a wall after a tiny orbit step.
   // Shortening its radius immediately teleports the view by several metres.
   // Move the real camera through free space instead, retaining the previous
   // visible ray while it gradually retracts toward the new feasible view.
   const step=Math.min(.05,Math.max(0,dt))*Math.max(10,12*scale);
   translated.copy(previousPosition).add(toward.copy(anchor).sub(previousAnchor));
   headMotion.copy(anchor).sub(previousAnchor);
   // A thin nearby detail can close the old sight line before a bounded
   // recovery can reach any of its edges. Anticipate that closure while the
   // old view is still clear. Open, stationary and locally faded cloth views
   // do no extra work. One continuous sight sweep covers the prediction window,
   // including the head-only fan to the camera if it has to hold its old place.
   const moving=Number.isFinite(dt)&&dt>0&&headMotion.lengthSq()>1e-10&&headMotion.length()<=.8*scale;
   if(!moving||headMotion.dot(previousHeadMotion)<0||softOccluders.length)anticipationTime=0;
   if(moving&&!softOccluders.length&&(anticipationTime>0||counts.shoulderClamped||result.allowed<2.6*scale||previousPosition.distanceToSquared(previousAnchor)<9*scale*scale)){
    forecastDelta.copy(headMotion).multiplyScalar(.24/dt);if(forecastDelta.length()>.8*scale)forecastDelta.setLength(.8*scale);
    forecastCameraMotion.copy(ideal).sub(previousPosition);if(forecastCameraMotion.length()>.24*Math.max(10,12*scale))forecastCameraMotion.setLength(.24*Math.max(10,12*scale));
    sightSweep.begin(anchor,previousPosition,forecastDelta,ray.layers,forecastCameraMotion);
    for(let i=0;i<active.length;i++)if(sightSweep.intersects(active[i],activeBounds[i])){anticipationGoal.copy(anchor);anticipationTime=.24;break;}
    const forecast=sightSweep.stats();counts.anticipationChecks=forecast.queries;counts.anticipationMeshes=forecast.meshes;counts.anticipationInstances=forecast.instances;counts.anticipationBoundsTests=forecast.triangleBoundsTests;counts.anticipationBudgetLimited=forecast.budgetLimited;counts.anticipationTriangles=forecast.triangles;counts.anticipationBvhNodes=forecast.bvhNodes;counts.anticipationUnknowns=forecast.unknowns;counts.anticipationMs=forecast.ms;
   }
   if(anticipationTime>0){counts.anticipating=true;ideal.copy(anticipationGoal);anticipationTime=Math.max(0,anticipationTime-Math.max(0,dt));}
   previousHeadMotion.copy(headMotion);
   // Orbit around the player's head during a quick mouse turn. Following the
   // chord to the opposite camera position passes through the player in open space.
   if(orbiting){
    const x=translated.x-anchor.x,z=translated.z-anchor.z,radius=Math.hypot(x,z);
    const goalX=ideal.x-anchor.x,goalZ=ideal.z-anchor.z,goalRadius=Math.hypot(goalX,goalZ);
    const yaw=Math.atan2(x,z),turn=signedAngle(Math.atan2(goalX,goalZ)-yaw);
    if(counts.anticipating||radius<2.6*scale||goalRadius<2.6*scale||Math.abs(turn)<.03)orbiting=false;
    else{
     const nextYaw=yaw+Math.max(-elapsed*7,Math.min(elapsed*7,turn));
     candidate.set(anchor.x+Math.sin(nextYaw)*radius,translated.y,anchor.z+Math.cos(nextYaw)*radius);
     if(visible(anchor,candidate)&&clearance(previousPosition,candidate)>=previousPosition.distanceTo(candidate)-1e-6)translated.copy(candidate);
     else orbiting=false;
    }
   }
   toward.copy(ideal).sub(translated);
   const length=toward.length();
   if(length>step){
    if(orbiting)toward.set(0,Math.max(-step,Math.min(step,toward.y)),0);
    else{toward.multiplyScalar(step/length);counts.trajectoryLimited=true;}
   }
   candidate.copy(translated).add(toward);slide(previousPosition,candidate);
   if(visible(anchor,candidate))result.position.copy(candidate);
   else{
    fallback.copy(translated);toward.copy(anchor).sub(fallback);if(toward.length()>step)toward.setLength(step);fallback.add(toward);slide(previousPosition,fallback);
    if(visible(anchor,fallback))result.position.copy(fallback);
    else if(visible(anchor,previousPosition))result.position.copy(previousPosition);
    else{
     let escaped=false;
     // Axis-only points can miss a continuous path just outside a wall edge.
     // Project onto the actual obstructing triangle's visibility boundaries,
     // allowing the existing body translation as well as the follow step.
     const obstruction=lastHit,budget=step+anchor.distanceTo(previousAnchor),face=obstruction?.face,mesh=obstruction?.object;
     if(face&&mesh?.isMesh&&mesh.geometry?.attributes.position){
      instanceMatrix.copy(mesh.matrixWorld);if(obstruction.instanceId!==undefined&&mesh.isInstancedMesh){mesh.getMatrixAt(obstruction.instanceId,edgeInstanceMatrix);instanceMatrix.multiply(edgeInstanceMatrix);}
      for(let i=0;i<3;i++)mesh.getVertexPosition(face[i===0?'a':i===1?'b':'c'],edgeVertices[i]).applyMatrix4(instanceMatrix);
      for(let i=0;i<3;i++){
       edgeNormal.copy(edgeVertices[i]).sub(anchor).cross(edgeDelta.copy(edgeVertices[(i+1)%3]).sub(anchor));if(edgeNormal.lengthSq()<1e-12)continue;edgeNormal.normalize();
       const sign=Math.sign(edgeNormal.dot(edgeDelta.copy(edgeVertices[(i+2)%3]).sub(anchor))),penetration=sign*edgeNormal.dot(edgeDelta.copy(translated).sub(anchor));if(!sign||penetration<0)continue;
       candidate.copy(translated).addScaledVector(edgeNormal,-sign*(penetration+.04*scale));if(candidate.distanceTo(translated)>budget+1e-7||candidate.distanceTo(previousPosition)>budget+1e-7)continue;
       edgeBase.copy(candidate);toward.copy(ideal).sub(candidate);toward.addScaledVector(edgeNormal,-toward.dot(edgeNormal));const tangentLength=toward.length();
       if(tangentLength>1e-9){
        toward.divideScalar(tangentLength);let advance=Math.min(step,tangentLength);
        // Continue toward the desired view along this visible boundary, rather
        // than leaving the camera parked behind a corner as the player runs.
        for(let j=0;j<2;j++){edgeDelta.copy(candidate).sub(j?previousPosition:translated);const along=edgeDelta.dot(toward),remaining=budget*budget-edgeDelta.lengthSq();advance=Math.min(advance,Math.max(0,-along+Math.sqrt(Math.max(0,along*along+remaining))));}
        candidate.addScaledVector(toward,advance);
       }
       for(let attempt=0;attempt<2;attempt++){if(attempt)candidate.copy(edgeBase);slide(previousPosition,candidate);if(visible(anchor,candidate)){result.position.copy(candidate);counts.trajectoryEscapes++;escaped=true;break;}}
       if(escaped)break;
      }
     }
     // Check nearby raised/lateral views before exceptional radial recovery.
     if(!escaped)for(const axis of escapeDirections){candidate.copy(translated).addScaledVector(axis,step);slide(previousPosition,candidate);if(visible(anchor,candidate)){result.position.copy(candidate);counts.trajectoryEscapes++;escaped=true;break;}}
     // Teleports, a newly loaded wall, or a body rounding a very close corner
     // can invalidate even the old view. Never retain an occluded camera in
     // order to satisfy a motion cap; expose this exceptional safety recovery.
     if(!escaped){result.position.copy(previousPosition);sweep(anchor,result.position);if(!visible(anchor,result.position))result.position.copy(anchor);counts.safetyClamped=true;}
    }
    counts.trajectoryLimited=true;
   }
  }
  previousPosition.copy(result.position);previousAnchor.copy(anchor);previousShoulder.copy(origin).sub(anchor);following=true;
 }
 function sample({target,anchor=null,direction,distance,lift=.55,scale=1,side=0,dt=0,reset=false,seated=false,continuous=false,sampleFloor,occluders=[],ignoredVehicle=null}){
  dt=Number.isFinite(dt)?Math.max(0,dt):0;
  active.length=activeBounds.length=0;softOccluders.length=0;softSeen.clear();softContacts.clear();softAnchor=continuous&&!seated?anchor:null;softScale=scale;counts.sourceCandidates=occluders.length;counts.raycasts=counts.floorSamples=counts.shoulderChecks=counts.trajectoryChecks=counts.trajectorySlides=counts.trajectoryEscapes=counts.anticipationChecks=counts.anticipationMeshes=counts.anticipationInstances=counts.anticipationBoundsTests=counts.anticipationBudgetLimited=counts.anticipationTriangles=counts.anticipationBvhNodes=counts.anticipationUnknowns=counts.anticipationMs=counts.softOcclusions=counts.softContactRays=counts.boundsCacheHits=counts.boundsRefreshed=counts.broadPhaseTests=counts.broadPhaseRejected=counts.triangleCandidates=0;counts.shoulderClamped=counts.trajectoryLimited=counts.safetyClamped=counts.anticipating=false;origin.copy(target);
  for(const mesh of occluders)if(isCameraObstacle(mesh,ignoredVehicle)){active.push(mesh);activeBounds.push(bound(mesh));}
  counts.visibleCandidates=active.length;
  if(anchor){
   probeDirection.copy(target).sub(anchor);ray.far=probeDirection.length();
   if(ray.far>0){const distance=ray.far,hit=firstHit(anchor,probeDirection.normalize(),distance);counts.shoulderChecks++;
    if(hit){origin.copy(anchor).addScaledVector(probeDirection,Math.max(0,hit.distance-.15));counts.shoulderClamped=true;}
   }
   if(continuous&&following&&!reset){
    shoulderGoal.copy(origin).sub(anchor);toward.copy(shoulderGoal).sub(previousShoulder);const step=Math.min(.05,Math.max(0,dt))*4*scale;
    if(toward.length()>step){toward.setLength(step);origin.copy(anchor).add(previousShoulder).add(toward);sweep(anchor,origin);}
   }
  }
  base.copy(direction).multiplyScalar(-distance);base.y+=lift;
  const floor=sampleFloor?p=>{counts.floorSamples++;return sampleFloor(p);}:null;
  visibilityFloor=floor;visibilityScale=scale;
  function probe(angle,out){
   offset.copy(base).applyAxisAngle(up,angle);desired.copy(origin).add(offset);terrainSafeCameraEnd(origin,desired,{sampleFloor:floor,maxLift:5*scale},end,point);
   probeDirection.copy(end).sub(origin);const distance=probeDirection.length(),hit=firstHit(origin,probeDirection.normalize(),distance,true);out.angle=angle;out.allowed=hit?Math.max(0,hit.distance-.25):distance;out.direction.copy(probeDirection);return out;
  }
  const current=seated||reset?0:side,angles=seated?[0]:cameraSideAngles(current);best.allowed=-Infinity;
  function choose(sample){best.angle=sample.angle;best.allowed=sample.allowed;best.direction.copy(sample.direction);}
  // Wait for a consistently open path so brief gaps between railings do not
  // pull the camera back and forth as the player passes them.
  if(current){
   probe(0,result);
   if(result.allowed>=ray.far-.1){centredClearTime+=Math.min(.05,dt);if(centredClearTime>=.12)choose(result);}
   else centredClearTime=0;
  }else centredClearTime=0;
  if(best.allowed===-Infinity)for(const angle of angles){probe(angle,result);if(result.allowed>best.allowed+.1)choose(result);if(result.allowed>=Math.min(ray.far-.1,2.6*scale))break;}
  // A discrete choice of another boom angle used to teleport the camera by
  // metres. Turn toward that choice, then test the actual intermediate ray.
  const turnStep=Math.min(.05,Math.max(0,dt))*1.8,delta=Math.max(-turnStep,Math.min(turnStep,best.angle-current)),angle=seated?0:current+delta;
  if(Math.abs(angle-best.angle)>.000001)probe(angle,result);else{result.angle=best.angle;result.allowed=best.allowed;result.direction.copy(best.direction);}
  if(continuous&&!seated)follow(anchor||origin,dt,reset,scale,Math.atan2(direction.x,direction.z));else{following=false;anticipationTime=0;previousHeadMotion.set(0,0,0);result.position.copy(origin).addScaledVector(result.direction,result.allowed);}
  result.limited=counts.trajectoryLimited;hits.length=active.length=activeBounds.length=rayCandidates.length=0;return result;
 }
 return{sample,stats:()=>({...counts})};
}
