import * as THREE from 'three';

const TAU=Math.PI*2;
const AXES={x:new THREE.Vector3(1,0,0),y:new THREE.Vector3(0,1,0),z:new THREE.Vector3(0,0,1)};

// Meshes and pivots come from Blender. Only their motion and night transition
// are evaluated here; absolute server time keeps visitors on the same beat.
export function createAuthoredAtmosphere(root,layout,{reducedMotion=false,hiddenAnimationTypes=[],nightEmissionMultiplier=2.1}={}){
 const hiddenTypes=new Set(hiddenAnimationTypes);
 const node=name=>{
  const found=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  if(!found)throw new Error('主题布置缺少建模节点：'+name);
  return found;
 };
 const entries=(layout.animations||[]).map(def=>{
  const target=node(def.node);
  // Node-only records register controller-owned pivots and protect batching.
  // Validate their names, but leave their pose to the gameplay controller.
  if(def.type===undefined)return null;
  return {def,target,position:target.position.clone(),quaternion:target.quaternion.clone(),
   wings:(def.wingNodes||[]).map(wing=>{const target=node(wing.node);return {def:wing,target,quaternion:target.quaternion.clone()};})};
 }).filter(Boolean);
 const inside=(target,ancestor)=>{for(let n=target;n;n=n.parent)if(n===ancestor)return true;return false;};
 const rootsFor=(names,extra)=>{
  const roots=[...new Set([...names,...extra])].map(node);
  return roots.filter(target=>!roots.some(parent=>parent!==target&&inside(target,parent)));
 };
 const dayRoots=rootsFor(layout.dayNodes||[],entries.filter(e=>e.def.dayOnly).map(e=>e.def.node));
 const nightRoots=rootsFor(layout.nightNodes||[],entries.filter(e=>e.def.nightOnly).map(e=>e.def.node));
 const exclusiveModes=layout.modeTransition==='exclusive';
 const materialStates=new Map();
 for(const [mode,roots]of exclusiveModes?[]:[['day',dayRoots],['night',nightRoots]]){
  const clones=new Map();
  for(const target of roots)target.traverse(n=>{
   if(!n.isMesh)return;
   const mapped=[n.material].flat().map(m=>{
    if(clones.has(m))return clones.get(m);
    const clone=m.clone();
    // Opaque props keep depth writes and a stable shader. Alpha hashing is only
    // visible during the short transition; settled props are fully opaque.
    if(!m.transparent&&!(m.transmission>0)){clone.transparent=false;clone.alphaHash=true;}
    else{clone.transparent=true;clone.depthWrite=false;}
    clones.set(m,clone);materialStates.set(clone,{mode,opacity:m.opacity,emissive:m.emissiveIntensity??1});return clone;
   });
   n.material=Array.isArray(n.material)?mapped:mapped[0];
  });
 }
 for(const e of entries)if(['ghost','bat'].includes(e.def.type))e.target.traverse(n=>{if(n.isMesh){n.castShadow=false;n.receiveShadow=false;}});
 const turn=new THREE.Quaternion(),point=new THREE.Vector3();
 let visibleNightNodes=0,visibleDayNodes=0,lastTime=0,reducedAt=0;
 function update(time,nightBlend,cameraPosition){
  if(!Number.isFinite(time))return;
  lastTime=time;
  const raw=THREE.MathUtils.clamp(nightBlend,0,1);
  const blend=exclusiveModes?Number(raw>=.5):raw<.001?0:raw>.999?1:raw;
  for(const [m,base]of materialStates){m.opacity=base.opacity*(base.mode==='day'?1-blend:blend);if(m.emissive)m.emissiveIntensity=base.emissive*(.15+(nightEmissionMultiplier-.15)*blend);}
  for(const target of dayRoots)target.visible=blend<.999;
  // Whole-world mode containers live at the origin. Do not distance-cull them:
  // that would hide every far-region decoration. Only individual actors cull.
  for(const target of nightRoots)target.visible=blend>.001;
  for(const {def,target,position,quaternion,wings}of entries){
   if(hiddenTypes.has(def.type)){target.visible=false;continue;}
   if(def.nightOnly||def.dayOnly){const nearby=!cameraPosition||target.getWorldPosition(point).distanceToSquared(cameraPosition)<400*400;target.visible=nearby&&(def.nightOnly?blend>.001:blend<.999);}
   if((def.nightOnly||def.dayOnly)&&!target.visible)continue;
   const phase=((reducedMotion?reducedAt:time)*(def.speed??.7)+(def.phase??0))%TAU;
   const amplitude=def.amplitude??(def.type==='bat'?.45:.35);
   target.position.copy(position);target.quaternion.copy(quaternion);
   if(def.type==='rotate')target.quaternion.multiply(turn.setFromAxisAngle(AXES[def.axis||'y']||AXES.y,phase));
   else if(def.type==='sway')target.quaternion.multiply(turn.setFromAxisAngle(AXES[def.axis||'z']||AXES.z,Math.sin(phase)*amplitude));
   else{
    target.position.y+=Math.sin(phase)*amplitude;
    if(def.radius){target.position.x+=Math.cos(phase)*def.radius;target.position.z+=Math.sin(phase)*def.radius;}
    if(def.type==='bat')target.quaternion.multiply(turn.setFromAxisAngle(AXES.y,-phase));
    else if(def.type==='ghost')target.quaternion.multiply(turn.setFromAxisAngle(AXES.y,Math.sin(phase)*.25));
   }
   for(const wing of wings){const axis=AXES[wing.def.axis||'z']||AXES.z;wing.target.quaternion.copy(wing.quaternion).multiply(turn.setFromAxisAngle(axis,Math.sin(phase*7)*(wing.def.side??1)*.65));}
  }
  visibleNightNodes=0;
  visibleDayNodes=0;
  for(const target of nightRoots)if(target.visible)visibleNightNodes++;
  for(const target of dayRoots)if(target.visible)visibleDayNodes++;
 }
 update(0,0);
 return {update,setReducedMotion:value=>{if(value&&!reducedMotion)reducedAt=lastTime;reducedMotion=!!value;},stats:()=>({animatedNodes:entries.length,nightNodes:nightRoots.length,visibleNightNodes,dayNodes:dayRoots.length,visibleDayNodes}),dispose:()=>{for(const m of materialStates.keys())m.dispose();}};
}
