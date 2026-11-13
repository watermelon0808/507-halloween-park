import * as THREE from 'three';

const profiles={
  sky:{mode:3,color:'#d6deeb',size:5,opacity:.1,wind:[1.7,.3]},
  ocean:{mode:4,color:'#78bbb5',size:2,opacity:.18,wind:[.13,.1]},
  underground:{mode:5,color:'#dc834e',size:2.3,opacity:.32,wind:[.12,-.06]},
  forest:{mode:0,color:'#c2d68d',size:3.1,opacity:.65,wind:[.09,.12]},
  academy:{mode:2,color:'#cdbb92',size:1.5,opacity:.22,wind:[.23,.09]},
  ancient:{mode:2,color:'#c9b8a5',size:1.8,opacity:.18,wind:[.35,.16]},
  anime:{mode:1,color:'#a3b7c7',size:2,opacity:.17,wind:[.8,.22]},
  trial:{mode:4,color:'#b8a1d4',size:1.7,opacity:.25,wind:[.08,.06]},
  expedition:{mode:2,color:'#ae9780',size:1.8,opacity:.19,wind:[.7,.28]},
};
for(const profile of Object.values(profiles))profile.color=new THREE.Color(profile.color);

// Atmospheric particles are engine effects. All solid scenery and their
// interactive carriers remain the separately authored Blender assets.
export function createRealmWeather(scene){
  const count=512,positions=new Float32Array(count*3),seeds=new Float32Array(count);
  let random=1847;const sample=()=>((random=(1664525*random+1013904223)>>>0)/4294967296);
  for(let i=0;i<count;i++){positions[i*3]=(sample()-.5)*64;positions[i*3+1]=sample()*14;positions[i*3+2]=(sample()-.5)*64;seeds[i]=sample()*30;}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('seed',new THREE.BufferAttribute(seeds,1));
  const uniforms={uTime:{value:0},uMode:{value:0},uCenter:{value:new THREE.Vector3()},uColor:{value:new THREE.Color()},uSize:{value:2},uOpacity:{value:0},uWind:{value:new THREE.Vector2()}};
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:true,uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...uniforms},
    vertexShader:`attribute float seed;uniform float uTime;uniform float uMode;uniform vec3 uCenter;uniform float uSize;uniform vec2 uWind;varying float vFade;varying float vMode;
      #include <fog_pars_vertex>
      void main(){vec3 p=position;float t=uTime;float rain=step(.5,uMode)*(1.-step(1.5,uMode));
      p.x=mod(p.x+t*uWind.x-uCenter.x+32.,64.)-32.;p.z=mod(p.z+t*uWind.y-uCenter.z+32.,64.)-32.;
      p.y=mod(p.y+t*(rain>0.?-9.:(uMode>4.5?.7:-.12)),14.);
      if(uMode<.5){p.x+=sin(t*.31+seed)*.65;p.y+=sin(t*.47+seed)*.4;}
      vec3 world=p+uCenter;vec4 mvPosition=modelViewMatrix*vec4(world,1.);gl_Position=projectionMatrix*mvPosition;
      gl_PointSize=clamp(uSize*220./max(2.,-mvPosition.z),1.,rain>0.?13.:9.);
      vFade=(1.-smoothstep(18.,32.,length(p.xz)))*(.45+.55*sin(seed+t*.35)*sin(seed+t*.35));vMode=uMode;
      #include <fog_vertex>
      }`,
    fragmentShader:`uniform vec3 uColor;uniform float uOpacity;varying float vFade;varying float vMode;
      #include <fog_pars_fragment>
      void main(){vec2 q=gl_PointCoord-.5;float rain=step(.5,vMode)*(1.-step(1.5,vMode));
      float shape=rain>.5?(1.-smoothstep(.04,.14,abs(q.x+.17*q.y)))*(1.-smoothstep(.2,.5,abs(q.y))):1.-smoothstep(.08,.5,length(q));
      gl_FragColor=vec4(uColor,uOpacity*vFade*shape);if(gl_FragColor.a<.005)discard;
      #include <fog_fragment>
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`});
  const object=new THREE.Points(geometry,material);object.name='realm-atmospheric-particles';object.frustumCulled=false;object.visible=false;scene.add(object);
  let disposed=false;
  return{object,update({joined,zone,position,time,night=0,underwater=false,relic=false,lowQuality=false,reducedMotion=false}){
    const profile=profiles[zone?.id];
    const inside=zone?.buildings?.some(h=>position.y>=h.position.y-.1&&position.y<h.position.y+h.height&&Math.abs(position.x-h.position.x)<h.width/2&&Math.abs(position.z-h.position.z)<h.depth/2);
    object.visible=!disposed&&!!joined&&!!profile&&!relic&&!inside&&(zone.id!=='ocean'||underwater);
    if(!object.visible)return;
    uniforms.uTime.value=reducedMotion?0:time%6000;uniforms.uMode.value=profile.mode;uniforms.uColor.value.copy(profile.color);uniforms.uSize.value=profile.size;uniforms.uWind.value.fromArray(profile.wind);
    uniforms.uCenter.value.set(position.x,zone.id==='ocean'?position.y-6:Math.max(zone.floor+.3,position.y-1),position.z);
    uniforms.uOpacity.value=profile.opacity*(zone.id==='forest'?.08+.92*night:1);geometry.setDrawRange(0,lowQuality?128:count);
  },dispose(){if(disposed)return;disposed=true;object.removeFromParent();geometry.dispose();material.dispose();}};
}
