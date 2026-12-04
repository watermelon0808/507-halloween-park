import { Box3, Color, Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { loadModelWithRetry } from './asset-retry.js';
import { ENTRANCE_EXHIBIT_DIR } from './entrance-exhibit-layout.js';
import { releasePreparedModelParser } from './model-lifetime.js';
import {normalizeFaceShape} from './face-shape.js';
import {deformVisitorFace} from './visitor-face-geometry.js';

// Pivot positions are in actor-local metres at rest. The fitted prop then follows
// the animated joint, including crouches, casting and the seated broom pose.
const fittings = {
  'foam-blade': {file:'foam-blade.glb',femaleFile:'foam-blade-female.glb',joint:'Head',sourcePose:true},
  'raven-mask': {file:'raven-mask.glb',femaleFile:'raven-mask-female.glb',joint:'Head',sourcePose:true,faceFitting:true},
  'ghost-paint': {file:'ghost-paint.glb',femaleFile:'ghost-paint-female.glb',joint:'Head',sourcePose:true,faceFitting:true},
  hat:   {file:'the-mask-prop-ae9e6458a11e01.glb', joint:'Head',size:.32,xyz:[0,1.70,0],skeleton:[0,1.91,0]},
  cap:   {file:'minion-prop-1fdb939b53793a.glb',joint:'Head',size:.29,yaw:Math.PI,xyz:[0,1.69,-.012],skeleton:[0,1.87,-.015]},
  mask:  {file:'no-face-prop-08687f94d46561.glb',joint:'Head',size:.30,yaw:Math.PI,xyz:[0,1.464,-.062],skeleton:[0,1.54,-.125]},
  peony: {file:'ruhua-prop-12b35721206282.glb',joint:'Head',size:.115,yaw:2.28,xyz:[.076,1.64,.005],skeleton:[.112,1.827,.025]},
  halo:  {file:'po-prop-1a6fc038b5a236.glb',joint:'Head',size:.25,pitch:-1.40,xyz:[0,1.82,.12],skeleton:[0,2.03,.13]},
  pack:  {file:'po-prop-2ae66957651ff7.glb',joint:'Chest',size:.42,yaw:Math.PI,xyz:[0,1.07,.12],skeleton:[0,1.14,.15]},
  pouch: {file:'zorro-prop-8e76d85eed7b14.glb',joint:'Hips',size:.16,yaw:Math.PI/1.5,xyz:[.155,.79,-.09],skeleton:[.163,.87,-.10]},
  kinchaku:{file:'no-face-prop-b7f8a30bb09e6d.glb',joint:'Hips',size:.16,yaw:Math.PI/2,xyz:[.174,.76,-.025],skeleton:[.16,.805,-.03]},
  ema:   {file:'no-face-prop-5f41bc46c1d890.glb',joint:'Hips',size:.20,yaw:Math.PI,xyz:[-.116,.745,-.145],skeleton:[-.12,.82,-.16]},
  velvet:{file:'the-mask-prop-f3f7cf0cb5ac29.glb',joint:'Chest',size:.29,xyz:[0,1.115,-.133],skeleton:[0,1.24,-.17]},
  jade:  {file:'landlady-prop-1807a3ca44fa5b.glb',joint:'Chest',size:.215,pitch:1.0,xyz:[0,1.38,-.082],skeleton:[0,1.49,-.13]},
};
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const prototypes = new Map();
function loadFitting(item, female) {
  const file = female && item.femaleFile ? item.femaleFile : item.file;
  if (!prototypes.has(file)) {
    const directory=item.sourcePose?'assets/world-v1/wardrobe-halloween/':ENTRANCE_EXHIBIT_DIR;
    const url = new URL('../../'+directory+file,import.meta.url).href;
    prototypes.set(file,loadModelWithRetry(loader,url).then(gltf=>{
      const scene=gltf.scene;
      releasePreparedModelParser(gltf);
      const bounds=new Box3().setFromObject(scene,true),size=bounds.getSize(new Vector3()),center=bounds.getCenter(new Vector3());
      if(bounds.isEmpty())throw new Error('配饰模型没有几何体');
      if(item.sourcePose)return scene;
      const scale=item.size/Math.max(size.x,size.y,size.z);
      const fit=new Group();
      fit.add(scene);
      fit.scale.setScalar(scale);
      fit.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
      return fit;
    }).catch(error=>{prototypes.delete(file);throw error;}));
  }
  return prototypes.get(file);
}

function dyeVisitorShirt(group, outfit) {
  const mesh=group.getObjectByName('VisitorBody');
  if(!mesh?.isMesh||outfit==='day')return null;
  // Use the original atlas for cloth folds. Rest-space height keeps the dye
  // anchored under skinning; the neckline and skin fall outside the cloth mask.
  const base=mesh.material,material=base.clone();
  const tint=new Color(outfit==='velvet'?0x8f324d:0x2b7569);
  material.onBeforeCompile=(shader,renderer)=>{
    base.onBeforeCompile(shader,renderer);
    shader.uniforms.wardrobeDye={value:tint};
    shader.vertexShader='varying float wardrobeHeight;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nwardrobeHeight=position.y;');
    shader.fragmentShader='varying float wardrobeHeight;\nuniform vec3 wardrobeDye;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`#include <map_fragment>
        float brightness=max(max(diffuseColor.r,diffuseColor.g),diffuseColor.b);
        float cloth=smoothstep(0.855,0.881,wardrobeHeight)*(1.0-smoothstep(1.438,1.473,wardrobeHeight))*
          (1.0-smoothstep(.105,.18,brightness));
        diffuseColor.rgb=mix(diffuseColor.rgb,wardrobeDye*(.30+4.0*brightness),cloth);`);
  };
  material.customProgramCacheKey=()=>base.customProgramCacheKey()+'|visitor-shirt-dye-'+outfit;
  material.userData.wardrobeActorOwned=true;
  mesh.material=material;
  return material;
}

export function dressActor(actor, appearance) {
  const ownedMaterial=dyeVisitorShirt(actor.group,appearance.outfit);
  const skeleton=actor.group.userData.characterType==='skeleton-soldier';
  const female=actor.group.userData.visitorBase==='visitor-female';
  const fittingsToLoad=[appearance.head,appearance.bag,appearance.outfit,appearance.face].map(id=>[id,fittings[id]])
    .filter(([,item])=>item&&(!skeleton||!item.sourcePose));
  let disposed=false;
  let faceShape=normalizeFaceShape(appearance.faceShape);
  const skins=new Set();
  const faceFittings=[];
  function fitFaceAccessory(fitting){
    const {position,rest}=fitting;
    const point=new Vector3();
    for(let i=0;i<position.count;i++){
      point.fromArray(rest,i*3);
      deformVisitorFace(point,faceShape);
      position.setXYZ(i,point.x,point.y,point.z);
    }
    position.needsUpdate=true;
    fitting.geometry.computeBoundingBox();
    fitting.geometry.computeBoundingSphere();
  }
  const attachments=fittingsToLoad.map(async ([id,item])=>{
    const joint=actor.group.getObjectByName(skeleton?(item.joint==='Head'?'skeleton-head':'skeleton-body'):item.joint);
    if(!joint)throw new Error('缺少配饰挂点 '+item.joint);
    const mount=new Group();
    mount.name='wardrobe-'+id;
    if(item.sourcePose)mount.rotation.y=Math.PI;
    else{
      mount.position.set(...(skeleton?item.skeleton:item.xyz));
      mount.rotation.set(item.pitch??0,item.yaw??0,0);
    }
    if(skeleton&&item.joint==='Head')mount.scale.setScalar(1.48);
    actor.group.add(mount);
    joint.attach(mount);
    const prototype=await loadFitting(item,female);
    if(disposed)return;
    const part=clone(prototype);
    part.traverse(node=>{
      if(node.isSkinnedMesh)skins.add(node.skeleton);
      if(!node.isMesh||!actor.setFaceShape||!item.faceFitting)return;
      const geometry=node.geometry.clone(),position=geometry.getAttribute('position');
      const rest=new Float32Array(position.count*3);
      for(let i=0;i<position.count;i++){
        rest.set([position.getX(i),position.getY(i),position.getZ(i)],i*3);
      }
      const fitting={geometry,position,rest};
      node.geometry=geometry;faceFittings.push(fitting);fitFaceAccessory(fitting);
    });
    mount.add(part);
  });
  if(actor.setFaceShape){
    const setFaceShape=actor.setFaceShape.bind(actor);
    actor.setFaceShape=value=>{
      faceShape=normalizeFaceShape(value);
      setFaceShape(faceShape);
      for(const fitting of faceFittings)fitFaceAccessory(fitting);
    };
  }
  actor.wardrobeReady=Promise.all([actor.guestSkin?.ready,...attachments]);
  // Rendering other players must survive an unavailable optional accessory.
  actor.wardrobeReady.catch(error=>console.warn('游客配饰加载失败',error));
  const previous=actor.dispose;
  actor.dispose=()=>{
    disposed=true;
    ownedMaterial?.dispose();
    for(const {geometry} of faceFittings)geometry.dispose();
    for(const skin of skins)skin.dispose();
    previous();
  };
  return actor;
}
