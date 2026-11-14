import {PHOTO_PROP_IDS} from './photo-props.js';

// The scene owns the cache and GPU lifetime. This boundary is also usable by
// CPU tests with actual GLTFLoader materials and shared authored textures.
export function shareWorldMaterial(cache,m,assetId,{maxAnisotropy=8,lightingCalibration}={}){
 const namespace=PHOTO_PROP_IDS.has(assetId)||m.name==='E2_glass'?assetId:'';
 for(const channel of['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap']){
  const t=m[channel];if(!t?.image)continue;const im=t.image,w=im.width||im.naturalWidth,h=im.height||im.naturalHeight;
  if(!(w>0&&h>0))throw new Error('材质贴图未解码：'+m.name);t.anisotropy=Math.min(maxAnisotropy,8);
 }
 const base=lightingCalibration?.diffusers?.[m.name],contract=Number.isFinite(base)&&base>=0?'|authored-diffuser:'+base:'';
 const self=lightingCalibration?.diffuserSelfLightRanges?.[m.name],response=self&&Number.isFinite(self.inner)&&Number.isFinite(self.outer)&&self.inner>=0&&self.outer>self.inner?'|fixture-self-light:'+self.inner+':'+self.outer:'';
 const key=[namespace,m.name,m.type,m.color?.getHex(),m.emissive?.getHex(),m.roughness,m.metalness,m.opacity,m.transparent,m.depthWrite,m.transmission,m.thickness,m.ior,m.clearcoat,m.clearcoatRoughness,m.normalMapType,m.normalScale?.x,m.normalScale?.y,m.aoMapIntensity,m.emissiveIntensity,m.side,m.vertexColors,m.alphaTest,...['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap'].map(c=>m[c]?.uuid||'')].join('|')+contract+response;
 if(cache.has(key)){const shared=cache.get(key);if(m!==shared)m.dispose();return shared;}cache.set(key,m);return m;
}
