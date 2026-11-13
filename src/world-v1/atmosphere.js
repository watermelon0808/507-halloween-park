import * as THREE from 'three';

const TAU=Math.PI*2;
const AXES={x:new THREE.Vector3(1,0,0),y:new THREE.Vector3(0,1,0),z:new THREE.Vector3(0,0,1)};

// Meshes and pivots come from Blender. Only their motion and night transition
// are evaluated here; absolute server time keeps visitors on the same beat.
export function createAuthoredAtmosphere(root,layout,{reducedMotion=false}={}){
 const node=name=>{
  const found=root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  if(!found)throw new Error('主题布置缺少建模节点：'+name);
  return found;
 };
 const entries=(layout.animations||[]).map(def=>{
  const target=node(def.node);
  return {def,target,position:target.position.clone(),quaternion:target.quaternion.clone(),
   wings:(def.wingNodes||[]).map(wing=>{const target=node(wing.node);return {def:wing,target,quaternion:target.quaternion.clone()};})};
 });
 const nightRoots=[...new Set([...(layout.nightNodes||[]),...entries.filter(e=>e.def.nightOnly).map(e=>e.def.node)])].map(node);
 const materials=new Map(),clones=new Map();
 for(const target of nightRoots)target.traverse(n=>{
  if(!n.isMesh)return;
  n.castShadow=false;n.receiveShadow=false;
  const mapped=[n.material].flat().map(m=>{
   if(materials.has(m))return m;
   if(clones.has(m))return clones.get(m);
   const clone=m.clone();clone.transparent=true;clone.depthWrite=false;
   clones.set(m,clone);materials.set(clone,{opacity:m.opacity,emissive:m.emissiveIntensity??1});return clone;
  });
  n.material=Array.isArray(n.material)?mapped:mapped[0];
 });
 const turn=new THREE.Quaternion(),point=new THREE.Vector3();
 let visibleNightNodes=0,lastTime=0,reducedAt=0;
 function update(time,nightBlend,cameraPosition){
  if(!Number.isFinite(time))return;
  lastTime=time;
  const blend=THREE.MathUtils.clamp(nightBlend,0,1);
  for(const [m,base]of materials){m.opacity=base.opacity*blend;if(m.emissive)m.emissiveIntensity=base.emissive*(.15+2.1*blend);}
  visibleNightNodes=0;
  for(const target of nightRoots){
   const nearby=!cameraPosition||target.getWorldPosition(point).distanceToSquared(cameraPosition)<400*400;
   target.visible=blend>.002&&nearby;if(target.visible)visibleNightNodes++;
  }
  for(const {def,target,position,quaternion,wings}of entries){
   if(def.nightOnly&&!target.visible)continue;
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
 }
 update(0,0);
 return {update,setReducedMotion:value=>{if(value&&!reducedMotion)reducedAt=lastTime;reducedMotion=!!value;},stats:()=>({animatedNodes:entries.length,nightNodes:nightRoots.length,visibleNightNodes}),dispose:()=>{for(const m of materials.keys())m.dispose();}};
}
