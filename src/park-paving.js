import * as THREE from 'three';

// Rob Tuytel / Poly Haven, Cobblestone Floor 001, CC0. See textures/README.md.
export async function loadParkPaving({material,renderer}){
  const loader=new THREE.TextureLoader(),files=['paving-color.jpg','paving-normal.jpg','paving-roughness.jpg'];
  const loaded=await Promise.allSettled(files.map(file=>loader.loadAsync(new URL(`../assets/park/textures/${file}`,import.meta.url).href)));
  const textures=loaded.filter(result=>result.status==='fulfilled').map(result=>result.value),failed=loaded.find(result=>result.status==='rejected');
  if(failed){textures.forEach(texture=>texture.dispose());throw failed.reason;}
  const old={map:material.map,normalMap:material.normalMap,roughnessMap:material.roughnessMap,normalScale:material.normalScale.clone(),scale:material.userData.parkSurfaceScale.value};
  textures.forEach((texture,i)=>{texture.colorSpace=i===0?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());});
  [material.map,material.normalMap,material.roughnessMap]=textures;
  material.normalScale.set(.55,.55);material.userData.parkSurfaceScale.value=1/2.4;material.needsUpdate=true;
  let disposed=false;
  return {dispose(){if(disposed)return;disposed=true;Object.assign(material,{map:old.map,normalMap:old.normalMap,roughnessMap:old.roughnessMap});material.normalScale.copy(old.normalScale);material.userData.parkSurfaceScale.value=old.scale;material.needsUpdate=true;textures.forEach(texture=>texture.dispose());}};
}
