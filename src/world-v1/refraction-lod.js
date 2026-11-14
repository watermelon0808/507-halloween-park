import * as THREE from'three';
// Full physical refraction is useful within a room/cabin. Distant thin panes
// retain tinted transparency and environment reflection without requiring a
// second full-world colour pass in both the camera and the water mirror.
export function createRefractionLOD({enabled=true,nearDistance=28}={}){
 const panes=new Map(),domes=[],waters=new Map(),box=new THREE.Box3();let nearMaterials=0;
 function register(mesh){
  for(const m of[mesh.material].flat()){
   if(!m?.isMeshPhysicalMaterial||!(m.transmission>0))continue;
   if(mesh.userData.role==='dome-shell'){domes.push({mesh,visible:mesh.visible});continue;}
   if(m.name==='W1_physical_fresh_and_salt_water'){if(!waters.has(m))waters.set(m,{transmission:m.transmission,transparent:m.transparent});if(enabled){m.transmission=0;m.transparent=true;}continue;}
   if(m.name!=='E2_glass')continue;
   let item=panes.get(m);if(!item){item={m,meshes:[],transmission:m.transmission,opacity:m.opacity,transparent:m.transparent};panes.set(m,item);}item.meshes.push(mesh);
  }
 }
 function update(camera,{wet=false,city=false}={}){
  nearMaterials=0;
  for(const s of panes.values()){
   let near=!enabled;for(const mesh of s.meshes){if(near)break;if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);near=box.distanceToPoint(camera.position)<(mesh.userData.refractionNearDistance??nearDistance);}
   const t=near?s.transmission:0,transparent=near?s.transparent:true;if((s.m.transmission>0)!==(t>0)||s.m.transparent!==transparent)s.m.needsUpdate=true;s.m.transmission=t;s.m.transparent=transparent;s.m.opacity=near?s.opacity:.18;nearMaterials+=near?1:0;
  }
  for(const d of domes){const dome=d.mesh;if(!enabled){dome.visible=d.visible;continue;}dome.getWorldPosition(box.min);dome.visible=city||wet&&camera.position.distanceToSquared(box.min)<330**2;}
 }
 // Let the asset loader warm both standard shader variants before visitors
 // begin moving, keeping a nearby cabin from compiling a new program on entry.
 function setPhysical(value,scope){for(const s of panes.values()){if(scope&&!s.meshes.some(m=>{for(let p=m;p;p=p.parent)if(p===scope)return true;return false;}))continue;const physical=!enabled||value,t=physical?s.transmission:0,transparent=physical?s.transparent:true;if((s.m.transmission>0)!==(t>0)||s.m.transparent!==transparent)s.m.needsUpdate=true;s.m.transmission=t;s.m.transparent=transparent;s.m.opacity=physical?s.opacity:.18;}}
 return{register,update,setPhysical,stats:()=>({enabled,thinMaterialGroups:panes.size,nearPhysicalMaterialGroups:nearMaterials,domeMeshes:domes.length,auxiliaryWaterMaterials:waters.size,nearDistance}),dispose(){for(const s of panes.values()){s.m.transmission=s.transmission;s.m.opacity=s.opacity;s.m.transparent=s.transparent;}for(const[m,s]of waters){m.transmission=s.transmission;m.transparent=s.transparent;}for(const d of domes)d.mesh.visible=d.visible;panes.clear();domes.length=0;waters.clear();}};
}
