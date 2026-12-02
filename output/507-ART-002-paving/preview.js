import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';

const base=4.064, lab=document.querySelector('#lab'), status=document.querySelector('#error');
const cameras={
  eye:{label:'玩家眼高',at:[-6.15,base+1.65,60.5],target:[-5.8,base,55.1],fov:51},
  ring:{label:'环铺近景',at:[7.4,base+.96,55.65],target:[5.8,base,53.6],fov:45},
  step:{label:'石缘台阶',at:[-21.0,4.75,52.0],target:[-19.3,3.99,49],fov:45},
  plan:{label:'广场全貌',at:[1,base+42,81],target:[0,base,49],fov:41}
};
const q=new URLSearchParams(location.search);
const state={variant:q.get('variant')==='b'?'b':'a',phase:q.get('phase')==='night'?'night':'day',
  water:q.get('water')||(q.get('phase')==='night'?'wet':'dry'),view:cameras[q.get('view')]?q.get('view'):'eye'};
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5)); renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFShadowMap;renderer.info.autoReset=false;
lab.prepend(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.05,240);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=false;orbit.maxPolarAngle=Math.PI*.492;
orbit.minDistance=.38;orbit.maxDistance=78;
RectAreaLightUniformsLib.init();
const sun=new T.DirectionalLight(0xfff1d6,2.20),sky=new T.HemisphereLight(0xe4eeff,0xa99a83,1);
sun.position.set(-24,34,65);sun.target.position.set(0,base,49);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-26,right:26,top:23,bottom:-23,near:.1,far:110});
sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(2048,2048);
sun.shadow.normalBias=.006;sun.shadow.bias=-.000045;
scene.add(sun,sun.target,sky);
const pools=[];
for(const [x,z,dx,dz,w,h,power] of [[-7.6,45,-6,54,.32,1.25,39],[7.6,45,6,54,.32,1.25,39],
  [-13.5,36,-9,53,1.25,2.2,20],[13.5,36,9,53,1.25,2.2,20],
  [-18.6,50,-14,56,.40,1.3,31],[17.0,55,12,60,.45,1.35,30]]) {
  const l=new T.RectAreaLight(0xffb66c,power,w,h);
  l.position.set(x,base+2.2,z);l.lookAt(dx,base,dz);
  l.userData.powerAtNight=power;pools.push(l);scene.add(l);
}
// The two neutral sky probes provide incident light only. The warm reflections come from the measured light positions above.
const pmrem=new T.PMREMGenerator(renderer);
function makeProbe(zenith,horizon,under){
  const size=64, data=new Float32Array(size*2*size*4), lo=new T.Color(under), mid=new T.Color(horizon),hi=new T.Color(zenith),color=new T.Color();
  for(let y=0;y<size;y++){
    const height=Math.sin(((y+.5)/size-.5)*Math.PI);
    if(height>=0) color.copy(mid).lerp(hi,Math.pow(height,.62));
    else color.copy(mid).lerp(lo,Math.min(1,-height*3));
    for(let x=0;x<size*2;x++)data.set([color.r,color.g,color.b,1],4*(y*size*2+x));
  }
  const texture=new T.DataTexture(data,size*2,size,T.RGBAFormat,T.FloatType);
  texture.mapping=T.EquirectangularReflectionMapping;texture.needsUpdate=true;
  const target=pmrem.fromEquirectangular(texture);texture.dispose();return target;
}
const environments={day:makeProbe(0x8cb5df,0xf2ead7,0x70675a),night:makeProbe(0x35547c,0x53637a,0x222635)};
pmrem.dispose();
const stage=new T.Mesh(new T.PlaneGeometry(240,240),new T.MeshStandardMaterial({color:0x898c87,roughness:1}));
stage.rotation.x=-Math.PI/2;stage.position.set(0,base-.70,49);stage.receiveShadow=true;scene.add(stage);
const wet={value:0}, cache=new Map(), loader=new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
let visibleModel,seq=0;
const texMax=Math.min(8,renderer.capabilities.getMaxAnisotropy());
function configure(material){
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
async function getModel(variant){
  const gltf=await loader.loadAsync(variant==='a'?'./model/paving.glb':'./model/paving-b.glb');
  const mats=new Set();
  gltf.scene.traverse(n=>{if(!n.isMesh)return;n.castShadow=n.receiveShadow=true;
    for(const m of Array.isArray(n.material)?n.material:[n.material])mats.add(m);
  });
  mats.forEach(configure);
  if(![...mats].some(m=>m.name.startsWith('Pave_')))throw Error('模型缺少约定的石材材质名');
  gltf.scene.visible=false;scene.add(gltf.scene);return gltf.scene;
}
function preset(id){
  const shot=cameras[id];state.view=id;camera.fov=shot.fov;camera.updateProjectionMatrix();
  camera.position.fromArray(shot.at);orbit.target.fromArray(shot.target);orbit.update();
  document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===id));
}
function light(){
  const night=state.phase==='night';wet.value=state.water==='wet'?1:0;
  scene.environment=environments[state.phase].texture;scene.environmentIntensity=night?.37:.45;
  scene.background=new T.Color(night?0x25344b:0xd2d7d5);scene.fog=new T.Fog(scene.background,night?39:49,night?98:131);
  sun.color.set(night?0x9ab5e8:0xfff0d8);sun.intensity=night?.48:2.05;
  sky.color.set(night?0x9fb4e0:0xe5efff);sky.groundColor.set(night?0x524e52:0xb4a68a);sky.intensity=night?.63:1.11;
  renderer.toneMappingExposure=night?1.03:1.0;
  pools.forEach(l=>l.intensity=night?l.userData.powerAtNight:0);
  stage.material.color.set(night?0x41464b:0x898c87);
  for (const key of ['phase','water','variant']) document.getElementById(key).value=state[key];
}
async function choose(variant){
  state.variant=variant;const ticket=++seq;status.textContent='载入石材…';
  if(!cache.has(variant))cache.set(variant,getModel(variant));
  try{
    const root=await cache.get(variant);
    if(ticket!==seq)return;
    if(visibleModel)visibleModel.visible=false;
    root.visible=true;visibleModel=root;light();
    await renderer.compileAsync(scene,camera);if(ticket===seq)status.textContent='';
  }catch(e){status.textContent='模型加载失败 · '+String(e.message);throw e;}
}
for(const [id,shot] of Object.entries(cameras)){
 const btn=document.createElement('button');btn.textContent=shot.label;btn.dataset.id=id;btn.onclick=()=>preset(id);
 document.querySelector('nav').append(btn);
}
document.querySelector('#variant').onchange=e=>choose(e.target.value);
document.querySelector('#phase').onchange=e=>{state.phase=e.target.value;state.water=state.phase==='night'?'wet':'dry';light();};
document.querySelector('#water').onchange=e=>{state.water=e.target.value;light();};
function resize(){renderer.setSize(lab.clientWidth,lab.clientHeight,false);camera.aspect=lab.clientWidth/lab.clientHeight;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();preset(state.view);light();
document.querySelector('#spec').textContent='40 × 30 m　·　中央留空 Ø12 m';
const gl=renderer.getContext(), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
let run=null;
function draw(stamp){
  let query,previous;
  if(run) {
    previous=run.last;
    if(run.move){
      const f=run.timings.length/run.total,dx=1.6*Math.sin(2*Math.PI*f),dz=1.45*Math.sin(Math.PI*f);
      camera.position.set(run.start.x+dx,run.start.y,run.start.z-dz);
      camera.lookAt(run.focus.x+dx*.65,run.focus.y,run.focus.z-dz);
    }
    if(previous!==null)run.timings.push(stamp-previous);
    run.last=stamp;
    if(ext && run.submitted<48){query=gl.createQuery();gl.beginQuery(ext.TIME_ELAPSED_EXT,query);run.submitted++;}
  }
  renderer.info.reset();renderer.render(scene,camera);
  if(!run)return;
  if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);run.pending.push(query);}
  if(ext && gl.getParameter(ext.GPU_DISJOINT_EXT))run.disjoint=true;
  while(run.pending.length && gl.getQueryParameter(run.pending[0],gl.QUERY_RESULT_AVAILABLE)){
    const q=run.pending.shift();run.gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(q);
  }
  if(run.timings.length>=run.total){
    const done=run;run=null;for(const q of done.pending)gl.deleteQuery(q);
    camera.position.copy(done.start);camera.lookAt(done.focus);
    const sorted=done.timings.slice().sort((a,b)=>a-b),g=done.gpu.sort((a,b)=>a-b);
    const p=(a,x)=>a[Math.min(a.length-1,Math.floor(a.length*x))];
    done.resolve({...stats(),frames:sorted.length,p50_ms:p(sorted,.5),p95_ms:p(sorted,.95),
      fps:1000*sorted.length/done.timings.reduce((a,b)=>a+b,0),
      gpuFrames:g.length,gpuP95_ms:(!done.disjoint&&g.length===48)?p(g,.95):null});
  }
}
function stats(){const dbg=gl.getExtension('WEBGL_debug_renderer_info');return {...state,position:camera.position.toArray(),target:orbit.target.toArray(),fov:camera.fov,
  pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight],gpu:dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),
  calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};}
async function set({variant=state.variant,phase=state.phase,water=state.water,view=state.view}){
  state.phase=phase;state.water=water;light();preset(view);if(!visibleModel||state.variant!==variant)await choose(variant);
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return stats();
}
renderer.setAnimationLoop(draw);
window.pavingReview={set,stats,ready:choose(state.variant),
  benchmark:()=>new Promise(resolve=>{run={start:camera.position.clone(),focus:orbit.target.clone(),resolve,gpu:[],timings:[],pending:[],submitted:0,disjoint:false,last:null,move:true,total:240};})};
