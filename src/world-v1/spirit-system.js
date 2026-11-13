import * as THREE from 'three';
import {sampleSpiritMotion,sampleParadeSpiritMotion} from './spirit-motion.js';
import {getParadePose,sampleParadeRoute,PARADE_ROUTE_LENGTH,WORLD_PARADE} from './parade-rules.js';
import {getGroundSurface} from './terrain-rules.js';

const CAPACITY=64,FADE_DISTANCE=360;
const spriteName=name=>THREE.PropertyBinding.sanitizeNodeName(name);
const seedFor=(text,index)=>{let value=2166136261;for(const char of String(text))value=Math.imul(value^char.charCodeAt(0),16777619);return(value^Math.imul(index+1,2654435761))>>>0;};

// Geometry and silhouettes are authored in Blender. Instancing and the lower
// cloth's secondary movement are engine animation, shared by every visitor.
export function createSpiritSystem(scene){
 const group=new THREE.Group();group.name='night-spirits-and-procession';group.visible=false;scene.add(group);
 const templates=[],anchors=[],leaders=new Map(),object=new THREE.Object3D(),origin=new THREE.Vector3(),matrix=new THREE.Matrix4(),translation=new THREE.Matrix4();
 const ambientOut={},paradeOut={},motionOptions={};let ready=false,reduced=false,reducedAt=0,lastTime=0,ambientVisible=0,paradeVisible=0,lastParadeId=null;
 function registerAmbient(root,layout){
  root.updateMatrixWorld(true);
  for(const def of layout.animations||[]){if(def.type!=='ghost')continue;const node=root.getObjectByName(spriteName(def.node));if(!node)continue;node.getWorldPosition(origin);anchors.push({position:origin.clone(),seed:seedFor(def.node,anchors.length),index:anchors.length});}
 }
 function install(gltf,layout){
  if(ready)throw new Error('Ghost templates already installed');
  gltf.scene.updateMatrixWorld(true);
  for(const [index,def]of layout.templates.entries()){
   const root=gltf.scene.getObjectByName(spriteName(def.root));if(!root)throw new Error('幽灵缺少建模根节点：'+def.id);
   const center=root.getWorldPosition(new THREE.Vector3()),parts=[],height=def.height||3;
   translation.makeTranslation(-center.x,-center.y,-center.z);
   root.traverse(node=>{
    if(!node.isMesh)return;
    if(Array.isArray(node.material))throw new Error('幽灵模板需按材质分件：'+node.name);
    const geometry=node.geometry.clone();matrix.multiplyMatrices(translation,node.matrixWorld);geometry.applyMatrix4(matrix);
    const wind=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY*4),4),alpha=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY),1);
    wind.setUsage(THREE.DynamicDrawUsage);alpha.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('spiritWind',wind);geometry.setAttribute('spiritAlpha',alpha);
    const material=node.material.clone();material.transparent=true;material.depthWrite=false;material.side=THREE.DoubleSide;material.opacity=Math.min(.84,material.opacity??.65);material.flatShading=false;
    material.onBeforeCompile=shader=>{
     shader.uniforms.spiritHeight={value:height};
     shader.uniforms.spiritTailAnchor={value:node.name===spriteName(def.bodyNode)?def.tailAnchorY??height*.43:0};
     shader.vertexShader='attribute vec4 spiritWind; attribute float spiritAlpha; varying float vSpiritAlpha; varying float vSpiritHeight; uniform float spiritHeight; uniform float spiritTailAnchor;\n'+shader.vertexShader;
     shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float weight=spiritTailAnchor>0.0?pow(clamp(1.0-position.y/spiritTailAnchor,0.0,1.0),1.35):0.0;
      transformed.x+=weight*(spiritWind.x+sin(position.y*2.7+spiritWind.z)*0.12*spiritWind.w);
      transformed.z+=weight*(spiritWind.y+cos(position.y*2.1+spiritWind.z*0.83)*0.09*spiritWind.w);
      vSpiritAlpha=spiritAlpha; vSpiritHeight=position.y/spiritHeight;`);
     shader.fragmentShader='varying float vSpiritAlpha; varying float vSpiritHeight;\n'+shader.fragmentShader;
     shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vSpiritAlpha*(0.2+0.8*smoothstep(0.0,0.3,vSpiritHeight));');
    };
    material.customProgramCacheKey=()=> 'authored-spirit-cloth-v1';
    const mesh=new THREE.InstancedMesh(geometry,material,CAPACITY);mesh.name='SPIRITS_'+def.id+'_'+node.name;mesh.count=0;mesh.castShadow=false;mesh.receiveShadow=false;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(mesh);
    parts.push({mesh,wind,alpha,baseOpacity:material.opacity});
   });
   if(!parts.length)throw new Error('幽灵模板为空：'+def.id);
   templates.push({def,parts,index,count:0,height,frontTurn:(def.forwardAxis||layout.forwardAxis)==='+Z'?Math.PI:0});
  }
  if(templates.length!==8)throw new Error('需要八种不同的幽灵模板');
  ready=true;
 }
 function put(template,position,rotation,pose,scale,opacity){
  const index=template.count++;if(index>=CAPACITY)throw new Error('幽灵实例超过容量');
  object.position.set(position.x,position.y,position.z);object.rotation.set(rotation.pitch||0,rotation.yaw+template.frontTurn,rotation.roll||0,'YXZ');object.scale.setScalar(scale);object.updateMatrix();
  for(const part of template.parts){part.mesh.setMatrixAt(index,object.matrix);part.wind.setXYZW(index,pose.tailWind.x,pose.tailWind.z,pose.tailPhase,pose.tailStrength);part.alpha.setX(index,opacity);}
 }
 function update(time,nightBlend,camera,parade){
  for(const binding of leaders.values())binding.group.visible=false;
  lastTime=time;group.visible=ready&&nightBlend>.001;ambientVisible=paradeVisible=0;if(!group.visible)return;
  for(const template of templates)template.count=0;
  const visible=(position)=>1-THREE.MathUtils.smoothstep(camera.distanceTo(position),FADE_DISTANCE-60,FADE_DISTANCE);
  for(const anchor of anchors){
   if(camera.distanceToSquared(anchor.position)>(FADE_DISTANCE+8)**2)continue;
   Object.assign(motionOptions,{seed:anchor.seed,index:anchor.index,style:['drift','swoop','heavy','wisp'][anchor.index%4],baseHeight:0,reducedMotion:reduced,freezeAt:reducedAt});
   const pose=sampleSpiritMotion(time,motionOptions,ambientOut),position={x:anchor.position.x+pose.offset.x,y:anchor.position.y+pose.offset.y,z:anchor.position.z+pose.offset.z},opacity=visible(position)*nightBlend;
   if(opacity<=.001)continue;const template=templates[anchor.index%templates.length];put(template,position,{yaw:pose.yaw+pose.torsoYaw,pitch:pose.pitch,roll:pose.roll},pose,.82+(anchor.index%5)*.07,opacity);ambientVisible++;
  }
  if(parade){
   lastParadeId=parade.id;
   const binding=leaders.get(parade.leaderNpcId),head=binding&&getParadePose(parade,-1,time,{sampleGround:p=>getGroundSurface(p)?.height});
   if(head){binding.group.visible=true;binding.group.position.set(head.position.x,head.position.y,head.position.z);binding.group.rotation.y=head.yaw;binding.mixer?.setTime(Math.max(0,time-parade.startAt));binding.update?.(head,time);}
   for(let index=0;index<WORLD_PARADE.participantCount;index++){
    const route=getParadePose(parade,index,time,{sampleGround:p=>getGroundSurface(p)?.height});if(!route)continue;
    const routeSpeed=PARADE_ROUTE_LENGTH/WORLD_PARADE.routeSeconds,before=sampleParadeRoute(route.progress-.12/WORLD_PARADE.routeSeconds),after=sampleParadeRoute(route.progress+.12/WORLD_PARADE.routeSeconds);
    Object.assign(motionOptions,{seed:parade.seed,index,style:'drift',reducedMotion:reduced,freezeAt:reducedAt,pathVelocity:{x:route.tangent.x*routeSpeed,y:0,z:route.tangent.z*routeSpeed},pathAcceleration:{x:(after.tangent.x-before.tangent.x)*routeSpeed/.24,y:0,z:(after.tangent.z-before.tangent.z)*routeSpeed/.24}});
    const pose=sampleParadeSpiritMotion(time,motionOptions,paradeOut),position={x:route.position.x+pose.offset.x,y:route.position.y+pose.offset.y,z:route.position.z+pose.offset.z},opacity=visible(position)*route.opacity*nightBlend;
    if(opacity<=.001)continue;put(templates[route.typeIndex],position,{yaw:route.yaw+pose.yaw,pitch:pose.pitch,roll:pose.roll},pose,.88+(index%4)*.055,opacity);paradeVisible++;
   }
  }
  for(const template of templates)for(const part of template.parts){part.mesh.count=template.count;part.mesh.instanceMatrix.needsUpdate=true;part.wind.needsUpdate=true;part.alpha.needsUpdate=true;}
 }
 function registerLeader(npcId,binding){if(typeof npcId!=='string'||!binding?.group?.isObject3D)throw new TypeError('A parade leader needs an NPC id and a 3D group');binding.group.visible=false;group.add(binding.group);leaders.set(npcId,binding);}
 function setReducedMotion(value){if(value&&!reduced)reducedAt=lastTime;reduced=!!value;}
 function dispose(){for(const template of templates)for(const part of template.parts){part.mesh.geometry.dispose();part.mesh.material.dispose();}group.removeFromParent();}
 return{install,registerAmbient,registerLeader,update,setReducedMotion,dispose,stats:()=>({ready,templates:templates.length,ambientAnchors:anchors.length,ambientVisible,paradeVisible,lastParadeId,reducedMotion:reduced,registeredLeaders:leaders.size,drawBatches:templates.reduce((sum,t)=>sum+t.parts.length,0),maxParticipants:WORLD_PARADE.participantCount})};
}
