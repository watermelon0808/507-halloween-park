import * as T from 'three';
import { createArchitecture as originalArchitecture } from '/src/main-park-v5/architecture.js?baseline=1';

const originalGate='/assets/world-v1/main-park-v5/architecture/eclipse-gate.glb';

// Inverse-square, cutoff-limited pools shade only the new architectural stone and bronze.
// The park's existing six movable point lights and directional shadows remain active.
function gateLighting(material, phase) {
  if(!material.isMeshStandardMaterial) return;
  material.onBeforeCompile = shader => {
    shader.uniforms.gateNight = phase;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 gateWorldPos;')
      .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\ngateWorldPos = (modelMatrix * vec4(transformed,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform float gateNight;
      varying vec3 gateWorldPos;
      float gateLamp(vec3 origin, vec3 axis, float aperture, float reach, vec3 n) {
        vec3 diff = origin-gateWorldPos;
        float d = length(diff);
        vec3 L = diff/max(d,.01);
        float cone=smoothstep(aperture, min(1.,aperture+.16), dot(-L,normalize(axis)));
        return cone * (1.-smoothstep(reach*.72,reach,d)) * max(dot(n,L),0.)/max(1.0,d*d);
      }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if(gateNight>.5) {
        vec3 wn=inverseTransformDirection(normal,viewMatrix);
        float side=gateWorldPos.x < 0. ? -1. : 1.;
        float wash=gateLamp(vec3(side*17.0,4.85,37.5),vec3(-side*.09,.89,-.48),.80,30.,wn);
        float lantern=gateLamp(vec3(side*11.5,9.3,30.25),vec3(0.,.12,-1.),-.55,8.,wn);
        float passage=gateLamp(vec3(side*6.6,8.05,26.1),vec3(-side*.46,.79,-.14),-.56,13.,wn);
        float crown=gateLamp(vec3(side*5.6,8.,31.),vec3(-side*.41,.85,-.34),.76,19.,wn);
        reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseColor) *
          (vec3(1.,.57,.31)*(wash*74.+lantern*5.+crown*32.)+vec3(1.,.65,.37)*passage*16.);
      }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        // The frozen v5 sky irradiance has no indoor probe. Reduce its influence
        // on surfaces inside the actual 7.06 m barrel, strongest at its midpoint.
        float gateDepth=min(gateWorldPos.z-22.15,29.21-gateWorldPos.z);
        float barrel=smoothstep(-.08,1.9,gateDepth)
                   *(1.-smoothstep(7.18,7.66,abs(gateWorldPos.x)))
                   *(1.-smoothstep(14.43,14.85,gateWorldPos.y));
        reflectedLight.indirectDiffuse *= 1.-barrel*.77;
        reflectedLight.indirectSpecular *= 1.-barrel*.65;`);
  };
  material.customProgramCacheKey=()=>'ART001-gate-lighting-2';
}

export async function createArchitecture(ctx) {
  const blank = new T.Group();
  const [gate] = await Promise.all([
    ctx.load('/review/candidate.glb'),
    originalArchitecture({...ctx, load:url => url===originalGate?Promise.resolve(blank):ctx.load(url)})
  ]);
  blank.removeFromParent();
  const oldRing=ctx.scene.getObjectByName('S01 · 月蚀环');
  oldRing?.removeFromParent();
  gate.name='507-ART-001 · 月蚀双塔门楼';
  const day=[],night=[],glow=new Map(),materials=new Set();
  gate.traverse(node=>{
    const season=node.userData.season||node.userData.mode;
    if(season==='night') night.push(node);
    if(season==='day') day.push(node);
    if(!node.isMesh)return;
    node.castShadow=true;node.receiveShadow=true;
    for(const material of [].concat(node.material)) {
      materials.add(material);
      if(material.userData.night_glow) {
        // Preserve the exported hue even if Blender packed strength into the RGB factor.
        const peak=Math.max(material.emissive.r,material.emissive.g,material.emissive.b);
        if(peak>0)material.emissive.multiplyScalar(1/peak);
        glow.set(material,material.userData.night_emissive_strength??1.4);
      }
    }
  });
  const phase={value:0};
  for(const material of materials)gateLighting(material,phase);
  ctx.scene.add(gate);
  let previous;
  ctx.registerUpdate((time,isNight)=>{
    if(previous===isNight)return;
    previous=isNight;phase.value=Number(isNight);
    for(const n of day)n.visible=!isNight;
    for(const n of night)n.visible=isNight;
    for(const [m,power] of glow)m.emissiveIntensity=isNight?power:0;
  });
}
