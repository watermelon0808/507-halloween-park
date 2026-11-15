import {Vector3,Quaternion,Matrix4} from 'three';

const mix=(a,b,t)=>a+(b-a)*t;
// Lift the end of the boom enough to clear the same terrain layer as its
// target. A cave roof or the ground above the cave must never be sampled here.
export function terrainSafeCameraEnd(target,desired,{sampleFloor,clearance=.38,maxLift=5}={},end={},point={}){
 end.x=desired.x;end.y=desired.y;end.z=desired.z;if(!sampleFloor)return end;let lift=0;
 for(let i=1;i<=12;i++){const t=i/12;point.x=mix(target.x,end.x,t);point.y=mix(target.y,end.y,t);point.z=mix(target.z,end.z,t);const h=sampleFloor(point);if(Number.isFinite(h))lift=Math.max(lift,(h+clearance-point.y)/t);}
 end.y+=Math.max(0,Math.min(maxLift,lift));return end;
}
export function cameraBodyOpacity(distance,scale=1){
 const d=distance/Math.max(.1,scale);return Math.max(0,Math.min(1,(d-.75)/1.65));
}
export function cameraSideAngles(previous=0){return[previous,...[0,.32,-.32,.65,-.65,1.05,-1.05].filter(v=>v!==previous)];}

export const isSoftCameraMaterial=material=>/(?:^|[_\s-])(?:cloth|fabric|awning|canopy)(?:$|[_\s-])/i.test(material?.name||'');

// Keep the close view aligned to the player's current look instead of looking
// sideways at the shoulder when an unavoidable recovery reaches the head.
export function createCameraComfortOrientation(){
 const matrix=new Matrix4(),look=new Quaternion(),aim=new Quaternion(),goal=new Quaternion(),zero=new Vector3(),up=new Vector3(0,1,0),view=new Vector3();let near=false,settling=false;
 return function(position,target,anchor,direction,{dt=0,scale=1,reset=false,limited=false}={},out=new Quaternion()){
  view.copy(direction).normalize();matrix.lookAt(zero,view,up);aim.setFromRotationMatrix(matrix);matrix.lookAt(position,target,up);look.setFromRotationMatrix(matrix);
  const distance=position.distanceTo(anchor)/Math.max(.1,scale),t=Math.max(0,Math.min(1,(distance-.55)/1.25)),blend=t*t*(3-2*t);goal.slerpQuaternions(aim,look,blend);
  const close=distance<1.8;if(reset||!close&&!near&&!limited&&!settling){out.copy(goal);settling=false;}else{out.rotateTowards(goal,Math.min(.05,Math.max(0,dt))*4);settling=out.angleTo(goal)>.0001;}
  near=close;return out;
 };
}

// One shared world-space patch works with source meshes and their static draw
// batches. Only the small area around the head is discarded, so an entire
// street sharing this material never becomes transparent or changes ordering.
export function createCameraSoftOcclusionFade(){
 const entries=new Map(),center={value:new Vector3()},end={value:new Vector3()},radius={value:.65};let activeMaterials=0,shaderCompiles=0,preparationRegistrations=0,lateRegistrations=0;
 function register(material,prepared=false){
  if(!isSoftCameraMaterial(material)||entries.has(material)||material.isShaderMaterial)return;
  if(prepared)preparationRegistrations++;else lateRegistrations++;
  const previousCompile=material.onBeforeCompile,previousKey=material.customProgramCacheKey,entry={amount:{value:0},wanted:false};entries.set(material,entry);
  material.onBeforeCompile=function(shader,renderer){
   previousCompile.call(this,shader,renderer);shaderCompiles++;
   shader.uniforms.cameraSoftFadeCenter=center;shader.uniforms.cameraSoftFadeEnd=end;shader.uniforms.cameraSoftFadeRadius=radius;shader.uniforms.cameraSoftFadeAmount=entry.amount;
   shader.vertexShader='varying vec3 vCameraSoftFadeWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
vec4 cameraSoftFadePosition=vec4(transformed,1.0);
#ifdef USE_BATCHING
cameraSoftFadePosition=batchingMatrix*cameraSoftFadePosition;
#endif
#ifdef USE_INSTANCING
cameraSoftFadePosition=instanceMatrix*cameraSoftFadePosition;
#endif
vCameraSoftFadeWorld=(modelMatrix*cameraSoftFadePosition).xyz;`);
   shader.fragmentShader='varying vec3 vCameraSoftFadeWorld;\nuniform vec3 cameraSoftFadeCenter;\nuniform vec3 cameraSoftFadeEnd;\nuniform float cameraSoftFadeRadius;\nuniform float cameraSoftFadeAmount;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`if(cameraSoftFadeAmount>.001){
vec3 cameraSoftFadeSegment=cameraSoftFadeEnd-cameraSoftFadeCenter;
float cameraSoftFadeT=clamp(dot(vCameraSoftFadeWorld-cameraSoftFadeCenter,cameraSoftFadeSegment)/max(dot(cameraSoftFadeSegment,cameraSoftFadeSegment),.0001),0.0,1.0);
float cameraSoftFadeLocal=1.0-smoothstep(cameraSoftFadeRadius*.55,cameraSoftFadeRadius,distance(vCameraSoftFadeWorld,cameraSoftFadeCenter+cameraSoftFadeSegment*cameraSoftFadeT));
float cameraSoftFadeNoise=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
if(cameraSoftFadeNoise<cameraSoftFadeAmount*cameraSoftFadeLocal)discard;
}
#include <alphatest_fragment>`);
  };
  material.customProgramCacheKey=function(){return previousKey.call(this)+'|camera-local-canvas-fade-v1';};material.needsUpdate=true;
  const onDispose=()=>{entry.restore();entries.delete(material);};material.addEventListener('dispose',onDispose);
  entry.restore=()=>{material.removeEventListener('dispose',onDispose);material.onBeforeCompile=previousCompile;material.customProgramCacheKey=previousKey;material.needsUpdate=true;};
 }
 function update(meshes,head,dt,scale=1,cameraPosition=null){
  center.value.copy(head);radius.value=.65*scale;end.value.copy(cameraPosition||head).sub(head).clampLength(0,1.5*scale).add(head);for(const entry of entries.values())entry.wanted=false;
  for(const mesh of meshes||[])for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){register(material);const entry=entries.get(material);if(entry)entry.wanted=true;}
  activeMaterials=0;for(const entry of entries.values()){const goal=entry.wanted?1:0;entry.amount.value+=(goal-entry.amount.value)*(1-Math.exp(-Math.max(0,dt)*(entry.wanted?22:9)));if(!goal&&entry.amount.value<.001)entry.amount.value=0;if(entry.amount.value>.001)activeMaterials++;}
 }
 function prepare(meshes){for(const mesh of meshes||[])for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])register(material,true);}
 return{update,prepare,stats:()=>({registeredMaterials:entries.size,activeMaterials,shaderCompiles,preparationRegistrations,lateRegistrations,localRadius:radius.value}),dispose(){for(const entry of entries.values())entry.restore();entries.clear();}};
}
