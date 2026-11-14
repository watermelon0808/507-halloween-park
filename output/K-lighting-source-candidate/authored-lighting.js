import * as THREE from 'three';

// The artist's Cycles powers remain in the source. This optional, explicit
// runtime contract calibrates only the named fixture materials and markers.
export function calibratedAuthoredMarker(marker,profile){
 if(!profile)return marker;
 const scale=Number.isFinite(profile.candelaScale)?Math.max(0,profile.candelaScale):1;
 const dayScale=Number.isFinite(profile.dayCandelaScale)?Math.max(0,profile.dayCandelaScale):scale;
 return{...marker,candela:marker.candela*scale,dayCandela:(marker.dayCandela??0)*dayScale};
}

export function calibrateAuthoredDiffuser(material,profile){
 const base=profile?.diffusers?.[material?.name];
 if(!Number.isFinite(base)||base<0||!material?.emissive||(!material.isMeshStandardMaterial&&!material.isMeshPhysicalMaterial))return null;
 const peak=Math.max(material.emissive.r,material.emissive.g,material.emissive.b);if(!(peak>0))return null;
 if(Math.abs(peak-1)>1e-12)material.emissive.multiplyScalar(1/peak);material.emissiveIntensity=base;
 applyFixtureLightResponse(material,profile);
 return{baseEmission:base,ordinaryLamp:true};
}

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
