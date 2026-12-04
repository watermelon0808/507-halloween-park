import * as THREE from 'three';
import { PARK_NIGHT_LOOK } from './park-night-look.js';

// Luminous openings on the front elevation of the authored arrival gate,
// projected onto a plane at z=25. This local reflection works without a
// second scene render. All measurements here are in game metres.
function facadeRadiance(){
 const width=256,height=128,pixels=new Uint8Array(width*height);
 const apertures=[];
 for(const side of [-1,1]){
  for(const sill of [6,16.5])apertures.push([side*11.8,sill,3.05,5.3]);
  for(const x of [18,22,26])for(const sill of [5.4,13.73,22.06])
   apertures.push([side*x,sill,x===22?1.9:1.35,4.5]);
 }
 apertures.push([0,26.3,2.4,2.4]);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const wx=(x+.5)*64/width-32,wy=(y+.5)*32/height+4;
  let light=0;
  for(const [cx,sill,w,h] of apertures){
   const dx=Math.abs(wx-cx),dy=wy-sill,r=w/2;
   if(dx>r||dy<0||dy>h)continue;
   if(dy>h-r&&Math.hypot(dx,dy-h+r)>r)continue;
   const lead=dx<.075||Math.abs(dy-h*.59)<.09?.26:1;
   light=Math.max(light,lead*(.82+.16*dy/h));
  }
  pixels[y*width+x]=Math.round(255*light);
 }
 const tex=new THREE.DataTexture(pixels,width,height,THREE.RedFormat);
 tex.name='Arrival window reflection mask';tex.generateMipmaps=true;
 tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
 return tex;
}

const worldPosition=`
 vec4 parkStonePosition=vec4(transformed,1.);
 #ifdef USE_BATCHING
  parkStonePosition=batchingMatrix*parkStonePosition;
 #endif
 #ifdef USE_INSTANCING
  parkStonePosition=instanceMatrix*parkStonePosition;
 #endif
 vParkStone=(modelMatrix*parkStonePosition).xyz;`;

// Pull the surface response from the original albedo, normal and roughness
// maps. Broad water coverage varies in world space, independently of the UV
// tiles; small recesses and mortar remain legible within the damp patches.
const pavingMoisture=`
 float moisture=clamp(.48+.25*sin(vParkStone.x*.41+sin(vParkStone.z*.67))
  +.21*sin(vParkStone.z*.93+vParkStone.x*.55)+.10*sin(dot(vParkStone.xz,vec2(2.1,1.77))),0.,1.);
 float wetPatch=smoothstep(.38,.84,moisture);
 float film=parkNight*wetPatch;`;
const pavingColor=pavingMoisture+`
 // Broad patches of bleached and shaded stone break up the repeated UV
 // tiles. The mortar and stone grain retain their original texture scale.
 vec3 dryStone=mix(vec3(.84,.86,.88),vec3(1.02,.995,.95),smoothstep(.18,.86,moisture));
 diffuseColor.rgb*=mix(dryStone,vec3(1.),parkNight);
 diffuseColor.rgb*=mix(.97,.72,parkNight)*mix(1.,.73,film);`;
const {wetRoughness,dryRoughness,wetReflection,dryReflection}=PARK_NIGHT_LOOK.paving;
const pavingRoughness=`
 float stoneGrain=(roughnessFactor-.5)*.075;
 roughnessFactor=mix(roughnessFactor,mix(${dryRoughness},${wetRoughness},wetPatch)+stoneGrain,parkNight);`;
const pavingSpecular=`
 float grazingStone=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
 float reflectedStone=mix(${dryReflection},${wetReflection},wetPatch*grazingStone);
 reflectedLight.indirectSpecular*=mix(1.,reflectedStone,parkNight);`;
const pavingReflection=`
 if(parkNight>.01 && vParkStone.z>25. && abs(vParkStone.x)<43. && vParkStone.z<75.){
  vec3 eyeRay=normalize(vParkStone-cameraPosition);
  vec3 mappedNormal=inverseTransformDirection(normal,viewMatrix);
   vec3 reflection=reflect(eyeRay,normalize(mix(vec3(0.,1.,0.),mappedNormal,.12)));
  if(reflection.z<-.03 && reflection.y>0.){
   float t=(25.-vParkStone.z)/reflection.z;
   vec2 hit=vParkStone.xy+t*reflection.xy;
   vec2 coord=(hit-vec2(-32.,4.))/vec2(64.,32.);
   float windows=texture2D(parkWindowMask,coord,1.5+roughnessFactor*1.5).r;
   float fresnel=pow(1.-clamp(-eyeRay.y,0.,1.),4.);
   outgoingLight+=parkWindowColor*windows*fresnel*film*${wetReflection};
  }
 }`;

const limestoneColor=`
 vec3 stonePoint=vParkStone*vec3(24.,12.,24.);
 float vein=.46*sin(dot(stonePoint,vec3(.08,.17,.13)))+.22*cos(dot(stonePoint,vec3(.17,.10,-.26)));
 float gritA=dot(stonePoint,vec3(1.7,.84,1.1))+sin(stonePoint.z*.7);
 float gritB=dot(stonePoint,vec3(-1.2,.35,1.44));
 float filteredGrit=sin(gritA)*cos(gritB)*(1.-smoothstep(.47,2.4,max(fwidth(gritA),fwidth(gritB))));
 float pitted=smoothstep(-.22,.95,vein+.24*filteredGrit);
 diffuseColor.rgb*=mix(vec3(.76,.77,.75),vec3(1.03,.99,.94),pitted)*mix(1.,.77,parkNight);
`;

export function createParkStone(){
 const night={value:0},facade={value:null},applied=new WeakSet();
 const windowColor={value:new THREE.Color(PARK_NIGHT_LOOK.window)};
 function install(m){
  const paving=['E2_paving','W1_E2_paving','Channelled limestone'].includes(m.name)||m.name.startsWith('V5 cut stone');
  const masonry=/^(?:W1_)?E2_(?:stone|stone_dark)$/.test(m.name);
  const limestone=m.name==='Warm-grey worn limestone';
  if(applied.has(m)||(!limestone&&!paving&&(!masonry||!m.map||!m.normalMap||!m.roughnessMap)))return;
  applied.add(m);
  if((paving||limestone)&&!facade.value)facade.value=facadeRadiance();
  const previous=m.onBeforeCompile,previousKey=m.customProgramCacheKey;
  m.onBeforeCompile=function(shader,renderer){
   previous.call(this,shader,renderer);
   shader.uniforms.parkNight=night;
   shader.vertexShader='varying vec3 vParkStone;\n'+shader.vertexShader.replace('#include <project_vertex>',worldPosition+'\n#include <project_vertex>');
   shader.fragmentShader='uniform float parkNight;\nvarying vec3 vParkStone;\n'+shader.fragmentShader;
   if(paving||limestone){
    shader.uniforms.parkWindowMask=facade;
    shader.uniforms.parkWindowColor=windowColor;
    shader.fragmentShader='uniform sampler2D parkWindowMask;\nuniform vec3 parkWindowColor;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+pavingColor+(limestone?limestoneColor:''))
     .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+(limestone?'roughnessFactor=mix(.61,.96,pitted);':'')+pavingRoughness)
     .replace('#include <lights_fragment_end>','#include <lights_fragment_end>\n'+pavingSpecular)
     .replace('#include <opaque_fragment>',pavingReflection+'\n#include <opaque_fragment>');
    if(limestone)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      vec3 sx=dFdx(vViewPosition),sy=dFdy(vViewPosition);
      vec3 bumpX=cross(sy,normal),bumpY=cross(normal,sx);
      float det=dot(sx,bumpX);
      if(abs(det)>1.e-9){
       vec3 slope=sign(det)*(dFdx(pitted)*bumpX+dFdy(pitted)*bumpY)*.0024;
       normal=normalize(abs(det)*normal+slope);
      }`);
   }else{
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
     float weathered=.5+.5*sin(vParkStone.x*.57+vParkStone.z*.52+sin(vParkStone.y*.43));
     float risingDamp=1.-smoothstep(4.,7.7,vParkStone.y);
     diffuseColor.rgb*=mix(vec3(.87,.89,.91),vec3(1.01,.995,.97),weathered);
     diffuseColor.rgb*=mix(.98,.79,parkNight)*(1.-risingDamp*(.10+.18*weathered));
    `);
   }
  };
  m.customProgramCacheKey=function(){return previousKey.call(this)+(paving?'|park-damp-paving':limestone?'|park-limestone-relief':'|park-cut-stone');};
  m.needsUpdate=true;
 }
 return {install,update(blend){night.value=blend;},dispose(){facade.value?.dispose();}};
}
