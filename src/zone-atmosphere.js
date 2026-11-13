import * as THREE from 'three';

// Values are a regional lighting baseline, with practical lights still providing
// the focal points. The ocean exterior keeps its underwater scattering profile.
const definitions = {
  sky: {fog:['#8999b0','#1a213d'],sky:['#d2ddef','#aeb9ef'],ground:['#687184','#292b48'],sun:['#f4e5ce','#b8c9ff'],ambient:[1.35,.7],direct:[2.7,.8],near:[85,65],far:[260,220],exposure:1.04},
  ocean: {fog:['#235a60','#102f3d'],sky:['#9cd0cb','#75aebf'],ground:['#365b53','#243b43'],sun:['#b4dfd6','#8cafcc'],ambient:[2.1,1.65],direct:[1.6,.75],near:[42,30],far:[160,135],exposure:1.04},
  underground: {fog:['#302629','#241b21'],sky:['#c4a8a0','#b59bad'],ground:['#49342b','#34262c'],sun:['#e7ae84','#d29e89'],ambient:[.98,.85],direct:[.38,.25],near:[26,24],far:[155,135],exposure:1.06},
  forest: {fog:['#71877c','#102b27'],sky:['#bdd3bd','#87acb1'],ground:['#52604a','#1b3b33'],sun:['#d7d5ab','#a3c2ca'],ambient:[1.12,.65],direct:[1.55,.42],near:[24,14],far:[155,115],exposure:1.05},
  academy: {fog:['#9aa9bb','#20283f'],sky:['#d1d8e4','#b0b8dc'],ground:['#76634e','#3e3141'],sun:['#f3d6a4','#a8bfff'],ambient:[1.3,.62],direct:[2.7,.7],near:[72,48],far:[245,205],exposure:1.04},
  ancient: {fog:['#9b9b8e','#2b2530'],sky:['#dad5c3','#b8aebd'],ground:['#635944','#443132'],sun:['#f1d6ad','#b5b7d1'],ambient:[1.24,.7],direct:[2.2,.52],near:[45,22],far:[195,145],exposure:1.05},
  anime: {fog:['#8a939e','#1e2333'],sky:['#c3d2df','#a8b5d5'],ground:['#55515a','#392d43'],sun:['#d7dfe9','#b6bcf2'],ambient:[1.25,.72],direct:[1.8,.6],near:[48,30],far:[200,170],exposure:1.02},
  trial: {fog:['#8e839d','#282039'],sky:['#c6b6da','#bea9dd'],ground:['#5a435d','#3b2b4d'],sun:['#e3d2eb','#c7b5ef'],ambient:[1.35,.85],direct:[1.5,.5],near:[35,25],far:[150,130],exposure:1.03},
  expedition: {fog:['#9a8b75','#302728'],sky:['#d8cbb7','#c0b0b4'],ground:['#695745','#41302c'],sun:['#e8c596','#bdabc9'],ambient:[1.2,.72],direct:[2.4,.6],near:[45,32],far:[175,145],exposure:1.04},
};
for(const profile of Object.values(definitions))for(const key of ['fog','sky','ground','sun'])profile[key]=profile[key].map(color=>new THREE.Color(color));
export function applyZoneAtmosphere({zoneId,night,scene,ambient,sun,renderer}){
  const p=definitions[zoneId];if(!p)return false;
  const t=THREE.MathUtils.clamp(night,0,1),mix=key=>p[key][0]+(p[key][1]-p[key][0])*t;
  scene.fog.color.copy(p.fog[0]).lerp(p.fog[1],t);scene.background.copy(scene.fog.color);
  scene.fog.near=mix('near');scene.fog.far=mix('far');
  ambient.color.copy(p.sky[0]).lerp(p.sky[1],t);ambient.groundColor.copy(p.ground[0]).lerp(p.ground[1],t);ambient.intensity=mix('ambient');
  sun.color.copy(p.sun[0]).lerp(p.sun[1],t);sun.intensity=mix('direct');renderer.toneMappingExposure=p.exposure;return true;
}
