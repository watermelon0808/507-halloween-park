import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeTreeSpecimen,treeSpecies} from './entry.js';
const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,alpha:true,preserveDrawingBuffer:true});
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.04;
renderer.shadowMap.enabled=true;renderer.setSize(innerWidth,innerHeight);
const scene=new T.Scene();scene.background=new T.Color(0xdce1d9);
const camera=new T.PerspectiveCamera(32,innerWidth/innerHeight,.04,120);
const controls=new OrbitControls(camera,renderer.domElement);
scene.add(new T.HemisphereLight(0xecf4ff,0xabb08e,1.7));
const key=new T.DirectionalLight(0xfff1d5,2.9);key.position.set(-8,12,6);key.castShadow=true;
Object.assign(key.shadow.camera,{left:-7,right:7,top:7,bottom:-7,far:55});key.shadow.camera.updateProjectionMatrix();key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.014;scene.add(key);
const rim=new T.DirectionalLight(0xffe7b1,1.1);rim.position.set(4,6,-7);scene.add(rim);
const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({color:0xc1cbb8,roughness:1}));
floor.rotation.x=-Math.PI/2;floor.position.y=-.014;floor.receiveShadow=true;scene.add(floor);
scene.fog=new T.Fog(0xdce1d9,25,68);
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const ctx={THREE:T,load:u=>loader.loadAsync(u)};
const species=document.querySelector('#species'),tier=document.querySelector('#tier');
let current,zoom=false,serial=0;
async function show(index=0,lod='near',close=false){
 const call=++serial,spec=treeSpecies[index],tree=await makeTreeSpecimen(ctx,index,{lod});
 if(call!==serial)return;
 if(current)scene.remove(current);current=tree;scene.add(tree);tree.updateMatrixWorld(true);
 species.selectedIndex=index;tier.value=lod;zoom=close;document.querySelector('#detail').textContent=close?'整株':'枝叶近景';
 // Frame both levels using the same highest-detail bounding box and full-tree projection.
 const full=await makeTreeSpecimen(ctx,index,{lod:'near'});full.updateMatrixWorld(true);
 const box=new T.Box3().setFromObject(full),center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3());
 const distance=Math.max(size.y*2.15,Math.hypot(size.x,size.z)*1.20);
 if(close){
   const target=new T.Vector3(center.x+size.x*.24,box.min.y+size.y*.68,center.z+size.z*.24);
   controls.target.copy(target);camera.position.copy(target).add(new T.Vector3(1.46,.25,1.75));
 }else{controls.target.copy(center);camera.position.copy(center).add(new T.Vector3(.38,.12,1).normalize().multiplyScalar(distance));}
 controls.update();await renderer.compileAsync(scene,camera);
 renderer.render(scene,camera);
 return {id:spec.id,lod,close,eye:camera.position.toArray(),target:controls.target.toArray(),bbox:[box.min.toArray(),box.max.toArray()]};
}
species.onchange=()=>show(species.selectedIndex,tier.value,zoom);tier.onchange=species.onchange;document.querySelector('#detail').onclick=()=>show(species.selectedIndex,tier.value,!zoom);
controls.addEventListener('change',()=>renderer.render(scene,camera));
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.render(scene,camera);});
window.treeSpecimen={show,ready:show(),measure:()=>{
 const hold=[],target=renderer.getRenderTarget(),bg=scene.background,fog=scene.fog,sh=renderer.shadowMap.enabled;
 scene.background=new T.Color(0);scene.fog=null;floor.visible=false;renderer.shadowMap.enabled=false;
 const rt=new T.WebGLRenderTarget(384,Math.round(384/camera.aspect),{type:T.UnsignedByteType});
 const pixels=new Uint8Array(rt.width*rt.height*4),state=[];
 current.traverse(n=>{if(!n.isMesh)return;state.push([n,n.material,n.visible]);n.visible=n.material.userData.tissue==='foliage';});
 for(const masked of [false,true]){
  state.forEach(([n,m])=>{if(!n.visible)return;
    n.material=new T.ShaderMaterial({side:T.DoubleSide,forceSinglePass:true,depthWrite:false,depthTest:false,transparent:true,blending:T.AdditiveBlending,
      uniforms:{albedo:{value:m.map}},vertexShader:'varying vec2 vUvMask;void main(){vUvMask=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform sampler2D albedo;varying vec2 vUvMask;void main(){'+(masked?'if(texture2D(albedo,vUvMask).a<.36)discard;':'')+'gl_FragColor=vec4(1./255.,0.,0.,1.);}'});});
  renderer.setRenderTarget(rt);renderer.render(scene,camera);renderer.readRenderTargetPixels(rt,0,0,rt.width,rt.height,pixels);
  let shaded=0,area=0,max=0;for(let i=0;i<pixels.length;i+=4){const n=pixels[i];shaded+=n;area+=Number(n>0);max=Math.max(max,n);}
  hold.push({masked,area,pixelLayers:shaded,meanOnCoveredPixels:shaded/Math.max(1,area),peak:max,resolution:[rt.width,rt.height]});
  state.forEach(([n,m])=>{if(n.visible)n.material.dispose();n.material=m;});
 }
 state.forEach(([n,m,v])=>{n.visible=v;});rt.dispose();renderer.setRenderTarget(target);renderer.shadowMap.enabled=sh;scene.background=bg;scene.fog=fog;floor.visible=true;renderer.render(scene,camera);return hold;
}};
