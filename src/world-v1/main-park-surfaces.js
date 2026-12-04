import * as THREE from 'three';
import { PARK_NIGHT_LOOK } from './park-night-look.js';

const courtyardWindows = /^(E2_glass|H2_BOOKS_clear_glass)$/;
const stoneAndPlaster = /^(?:H2_.+_(?:mineral_)?plaster|E2_plaster|H2_BOOKS_stone)$/;
const turfName = 'W1_visual_v2_damp_meadow_turf';
const lawnMapUrl = '/assets/world-v1/entrance-004/gardens/lawn-color.jpg';

const worldPosition = `
 vec4 parkSurfacePosition=vec4(transformed,1.);
 #ifdef USE_BATCHING
  parkSurfacePosition=batchingMatrix*parkSurfacePosition;
 #endif
 #ifdef USE_INSTANCING
  parkSurfacePosition=instanceMatrix*parkSurfacePosition;
 #endif
 vParkSurface=(modelMatrix*parkSurfacePosition).xyz;
`;

const broadVariation = `
 float uneven=.5+.23*sin(dot(vParkSurface.xz,vec2(.43,.19))+sin(vParkSurface.z*.33))
  +.17*cos(dot(vParkSurface.xz,vec2(.22,-.62))+.6*cos(vParkSurface.x*.41));
`;

const turf = broadVariation + `
 float blend=smoothstep(.22,.82,uneven);
 float clumps=.5+.5*sin(dot(vParkSurface.xz,vec2(3.1,4.7)))*cos(vParkSurface.z*5.2);
 diffuseColor.rgb*=mix(vec3(.70,.78,.75),vec3(1.20,1.13,.88),blend)*mix(.91,1.04,clumps);
 float avenue= (1.-smoothstep(56.,79.,abs(vParkSurface.x))) *
  smoothstep(-158.,-121.,vParkSurface.z) * (1.-smoothstep(4.,28.,vParkSurface.z));
 if(avenue>.001){
  vec3 grass=texture2D(uAvenueLawn,vParkSurface.xz*.41).rgb;
  float value=dot(grass,vec3(.2126,.7152,.0722));
  vec3 lawn=mix(grass,vec3(value),.24)*mix(vec3(.26,.30,.25),vec3(.39,.41,.31),blend);
  diffuseColor.rgb=mix(diffuseColor.rgb,lawn,avenue*.68);
 }
`;

const stucco = broadVariation + `
 float y=vParkSurface.y;
 float gritA=dot(vParkSurface,vec3(43.4,27.4,17.8));
 float gritB=dot(vParkSurface,vec3(20.6,46.3,31.4));
 float grain=sin(gritA)*cos(gritB)*(1.-smoothstep(.47,2.4,max(fwidth(gritA),fwidth(gritB))));
 float patina=smoothstep(.11,.84,uneven+.12*grain);
 float baseDirt=1.-smoothstep(4.16,6.2,y);
 diffuseColor.rgb*=mix(vec3(.68,.74,.74),vec3(1.05,.995,.93),patina)*mix(1.,.70,baseDirt);
`;

export function createMainParkSurfaces(){
 const windows=new Set(),configured=new WeakSet();
 const windowLight=new THREE.Color(PARK_NIGHT_LOOK.window);
 let lawnMap;

 function install(material,id,mesh){
  if(!material.isMeshStandardMaterial||configured.has(material))return;
  const shopExterior=id.startsWith('shop-')&&mesh.name.includes('_EXTERIOR_');
  if((id==='common'||shopExterior)&&courtyardWindows.test(material.name)){
   configured.add(material);
   material.emissive.copy(windowLight);
   windows.add(material);
   return;
  }
  const plaster=(id==='common'||shopExterior)&&stoneAndPlaster.test(material.name);
  const meadow=id==='terrain-base'&&material.name===turfName;
  if(!plaster&&!meadow)return;
  if(meadow&&!lawnMap){
   lawnMap=new THREE.TextureLoader().load(lawnMapUrl);
   lawnMap.wrapS=lawnMap.wrapT=THREE.RepeatWrapping;
   lawnMap.colorSpace=THREE.SRGBColorSpace;
   lawnMap.anisotropy=4;
  }
  configured.add(material);
  const baseCompile=material.onBeforeCompile,baseKey=material.customProgramCacheKey;
  material.onBeforeCompile=function(shader,renderer){
   baseCompile.call(this,shader,renderer);
   if(meadow)shader.uniforms.uAvenueLawn={value:lawnMap};
   shader.vertexShader='varying vec3 vParkSurface;\n'+shader.vertexShader.replace('#include <project_vertex>',worldPosition+'\n#include <project_vertex>');
   const lawnUniform=meadow?'uniform sampler2D uAvenueLawn;\n':'';
   shader.fragmentShader=lawnUniform+'varying vec3 vParkSurface;\n'+shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+(plaster?stucco:turf));
  };
  material.customProgramCacheKey=function(){return baseKey.call(this)+(plaster?'|park-stucco':'|park-meadow');};
  material.needsUpdate=true;
 }

 return {install,update(night){
  for(const window of windows)window.emissiveIntensity=.006+.68*night;
 }};
}
