import * as THREE from 'three';
// Unapplied CPU candidate. A finite glowing shade must not reflect the point
// approximation immediately beneath its own surface as a 2 cm point hotspot.
export function applyFixtureLightResponse(material,profile){
 const range=profile?.diffuserSelfLightRanges?.[material.name];
 if(!range||!Number.isFinite(range.inner)||!Number.isFinite(range.outer)||range.inner<0||range.outer<=range.inner||(!material.isMeshStandardMaterial&&!material.isMeshPhysicalMaterial))return false;
 const contract=range.inner+':'+range.outer;if(material.userData.fixtureSelfLightContract===contract)return true;
 if(material.userData.fixtureSelfLightContract)throw new Error('Different explicit fixture response must use a separate shared material');
 const original=material.onBeforeCompile,cacheKey=material.customProgramCacheKey.bind(material);
 material.onBeforeCompile=function(shader,...args){
  original.call(this,shader,...args);shader.uniforms.fixtureSelfLightRange={value:new THREE.Vector2(range.inner,range.outer)};
  shader.fragmentShader='uniform vec2 fixtureSelfLightRange;\n'+shader.fragmentShader;
  const call='getPointLightInfo( pointLight, geometryPosition, directLight );';
  if(!THREE.ShaderChunk.lights_fragment_begin.includes(call))throw new Error('Three point-light contract changed');
  const points=THREE.ShaderChunk.lights_fragment_begin.replace(call,call+'\n directLight.color*=smoothstep(fixtureSelfLightRange.x,fixtureSelfLightRange.y,length(pointLight.position-geometryPosition));');
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',points);
 };
 material.userData.fixtureSelfLightContract=contract;
 material.customProgramCacheKey=()=>cacheKey()+'|fixture-self-light:'+contract;
 material.needsUpdate=true;return true;
}

const retired=['APOTHECARY','CLOCKWORK','LANTERNS','CURIOS','BOOKS','TAILOR'];
export function isRetiredJShopLight(marker,world){
 if(!world.localAcceptanceJ)return false;
 return retired.some((name,i)=>marker.id==='socket-common-'+(6+i)&&marker.sourceObject==='E2 E2_shop_'+name+' wall lantern light_socket');
}
