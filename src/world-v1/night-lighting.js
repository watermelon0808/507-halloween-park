import * as THREE from 'three';

// Street colours are a guide for bounded landmark washes. They do not tint a
// shared material: E2 materials occur in several independently themed regions.
export const REGION_NIGHT_STYLES=Object.freeze({
 common:{wash:'#d48d48',sky:'#748db5',window:'#ffc889'},
 sky:{wash:'#6f9fdc',sky:'#5e78a4',window:'#ffe4b0'},
 ocean:{wash:'#39a99f',sky:'#558f9f',window:'#ffd395'},
 underground:{wash:'#dc7140',sky:'#6f6581',window:'#ffbc74'},
 forest:{wash:'#77a566',sky:'#737aaf',window:'#ffd49b'},
 academy:{wash:'#9b7ccc',sky:'#767baa',window:'#ffd391'},
 ancient:{wash:'#ca7852',sky:'#7b84aa',window:'#ffbd78'},
 anime:{wash:'#ba6da8',sky:'#6587b6',window:'#b8ddff'},
});

// Return the baseline that scene.js stores before its continuous day/night
// calibration. Exact names prevent glass domes, spell carriers and foliage
// from becoming lamps. Geometry AO remains the source's COLOR_0, not this code.
export function tuneNightMaterial(material){
 if(!material?.isMeshStandardMaterial&&!material?.isMeshPhysicalMaterial)return null;
 const name=material.name||'';
 const window=name==='E2_LIGHT_window_glow';
 const ordinary=window||name==='E2_LIGHT_glow'||/^STREET_F_[a-z]+_glass_diffusers$/.test(name)||/^CIVIC_NIGHT_[a-z]+_candlelight$/.test(name)||name==='ARRIVAL_NIGHT_candlelight';
 const rune=/^WILD_.*_rune$/.test(name)||name==='ARRIVAL_NIGHT_moonlight';
 if(ordinary||rune){
  const peak=Math.max(material.emissive.r,material.emissive.g,material.emissive.b);
  if(peak>0)material.emissive.multiplyScalar(1/peak);
  const baseEmission=ordinary?(window?1.1:.85):.65;
  material.emissiveIntensity=baseEmission;
  return {role:window?'lit-window':ordinary?'ordinary-lamp':'rune',ordinaryLamp:ordinary,baseEmission};
 }
 if(name==='FESTIVAL_pumpkin_wick_glow')return {role:'pumpkin-wick',ordinaryLamp:true,baseEmission:.9};
 return null;
}

const vertexShader=`
 attribute vec4 spillColor;
 varying vec2 vSpillUv;
 varying vec4 vSpillColor;
 #include <fog_pars_vertex>
 void main(){
  vSpillUv=uv; vSpillColor=spillColor;
  vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(position,1.0);
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }`;
const fragmentShader=`
 uniform float night;
 varying vec2 vSpillUv;
 varying vec4 vSpillColor;
 #include <fog_pars_fragment>
 void main(){
  float radius=length(vSpillUv*2.0-1.0);
  float pool=pow(max(0.0,1.0-radius*radius),2.7);
  gl_FragColor=vec4(vSpillColor.rgb,pool*vSpillColor.a*night);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
 }`;

// This is an engine approximation of the indirect pool beneath an authored
// lamp, not a baked lightmap. One bounded draw, no per-prop realtime lights.
export function createNightLighting(scene,{surfaceAt,maxSpills=128,viewRadius=95}={}){
 const geometry=new THREE.PlaneGeometry(1,1);geometry.rotateX(-Math.PI/2);
 const colors=new THREE.InstancedBufferAttribute(new Float32Array(maxSpills*4),4);colors.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('spillColor',colors);
 const material=new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{night:{value:0}}]),transparent:true,depthWrite:false,depthTest:true,blending:THREE.AdditiveBlending,fog:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 const mesh=new THREE.InstancedMesh(geometry,material,maxSpills);mesh.name='Engine indirect street-lamp pools';mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;mesh.renderOrder=1;mesh.userData.engineEffect=true;scene.add(mesh);
 const sources=new Map(),dummy=new THREE.Object3D(),color=new THREE.Color(),normal=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
 let disposed=false,visible=0,lastKey='',revision=0;
 const posOf=m=>m.game||m.position;
 function registerLayout(layout,colorFor){
  for(const m of layout.featureMarkers||[])if(m.kind==='ground-light-spill')register(colorFor?{...m,color:colorFor(m)}:m);
 }
 function register(marker){
  const raw=posOf(marker),p=Array.isArray(raw)?{x:raw[0],y:raw[1],z:raw[2]}:raw;
  if(!p||![p.x,p.y,p.z].every(Number.isFinite))return false;
  const id=marker.id||[p.x,p.y,p.z].join(':');
  sources.set(id,{...marker,p:{...p},radius:Math.max(.3,Math.min(6,marker.radius||2.7)),intensity:Math.max(0,Math.min(.42,marker.intensity??.26))});revision++;return true;
 }
 function registerLamp(marker){
  const raw=posOf(marker),p=Array.isArray(raw)?{x:raw[0],y:raw[1],z:raw[2]}:raw;
  if(!surfaceAt||!p||!marker.ordinaryLamp)return false;
  const floor=surfaceAt({...p,y:p.y-.15});
  const height=typeof floor==='number'?floor:floor?.height;
  if(!Number.isFinite(height)||p.y-height<.7||p.y-height>7)return false;
  return register({...marker,id:'lamp-pool:'+marker.id,game:[p.x,height+.025,p.z],radius:Math.min(3.5,(p.y-height)*.85),intensity:.26});
 }
 function update(nightBlend,cameraPosition){
  if(disposed)return;
  const blend=THREE.MathUtils.clamp(nightBlend,0,1);material.uniforms.night.value=blend;mesh.visible=blend>.001;
  if(!mesh.visible||!cameraPosition)return;
  // Sources and floor normals are static. Rebuild only after a 1 m camera
  // cell change, keeping per-frame CPU work independent of the lamp count.
  const key=[revision,Math.floor(cameraPosition.x),Math.floor(cameraPosition.y),Math.floor(cameraPosition.z)].join(':');if(key===lastKey)return;lastKey=key;
  const near=[...sources.values()].map(m=>({m,d:(m.p.x-cameraPosition.x)**2+(m.p.y-cameraPosition.y)**2+(m.p.z-cameraPosition.z)**2})).filter(q=>q.d<viewRadius**2&&Math.abs(q.m.p.y-cameraPosition.y)<28).sort((a,b)=>a.d-b.d).slice(0,maxSpills);
  visible=near.length;mesh.count=visible;
  for(let i=0;i<near.length;i++){
   const {m}=near[i];dummy.position.set(m.p.x,m.p.y+.012,m.p.z);dummy.quaternion.identity();
   if(m.normal&&m.normal.length===3){normal.fromArray(m.normal).normalize();if(normal.y>.8)dummy.quaternion.setFromUnitVectors(up,normal);}
   dummy.scale.set(m.radius*2,1,m.radius*2);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
   color.set(m.color||'#ffc58b');colors.setXYZW(i,color.r,color.g,color.b,m.intensity);
  }
  mesh.instanceMatrix.needsUpdate=true;colors.needsUpdate=true;
 }
 function dispose(){if(disposed)return;disposed=true;scene.remove(mesh);geometry.dispose();material.dispose();sources.clear();}
 return {registerLayout,registerLamp,register,update,dispose,stats:()=>({sources:sources.size,visible,capacity:maxSpills,drawCalls:mesh.visible&&mesh.count?1:0,realtimeLights:0})};
}
