export function pavingFinish(material,wet,texMax){
  for(const texture of [material.map,material.normalMap,material.roughnessMap]) if(texture)texture.anisotropy=texMax;
  if(!material.isMeshStandardMaterial||!material.name.startsWith('Pave_')||/joint|mortar|bed|subgrade|backing/i.test(material.name))return;
  material.onBeforeCompile=shader=>{
    shader.uniforms.uWet=wet;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWetWorld; varying float vWetTop;')
      .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvWetWorld=(modelMatrix*vec4(transformed,1.)).xyz; vWetTop=clamp(normalize(mat3(modelMatrix)*objectNormal).y,0.,1.);');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform float uWet; varying vec3 vWetWorld; varying float vWetTop;')
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        vec2 p=vWetWorld.xz;
        float broad = .46*sin(dot(p,vec2(.63,.31))+.87*sin(p.y*.72))
                   +.29*sin(dot(p,vec2(-.28,1.04))+.38*cos(p.x*1.22))
                   +.15*cos(dot(p,vec2(1.87,-.41)))+.10*sin(dot(p,vec2(-1.12,2.15)));
        float pooling = smoothstep(-.56,.43,broad+(roughnessFactor-.65)*.44);
        float film = uWet * smoothstep(.64,.97,vWetTop) * (.11+.83*pooling);
        roughnessFactor = mix(roughnessFactor,clamp(.13+.18*roughnessFactor,.19,.37),film);
        diffuseColor.rgb *= mix(1.,.58,film);
      `);
  };
  material.customProgramCacheKey=()=>'507-paving-wet-v1';
}

export function gateLighting(material, phase) {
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
