import * as THREE from 'three';
import {GHOST_TAIL_MORPHS,updateGhostTailMorph,transformAuthoredMorphs,prepareInstancedGhostMorph,makeRefinedGhostMaterial} from './ghost-tail-morph-k.js';
import {sampleSpiritMotion,sampleParadeSpiritMotion,sampleAmbientSpiritMotion} from './spirit-motion.js';
import {createGhostCaptureView} from './ghost-capture-view.js';
import {getParadePose,sampleParadeRoute,PARADE_ROUTE_LENGTH,WORLD_PARADE} from './parade-rules.js';
import {getGroundSurface} from './terrain-rules.js';

const CAPACITY=64,FADE_DISTANCE=360;
const spriteName=name=>THREE.PropertyBinding.sanitizeNodeName(name);
const seedFor=(text,index)=>{let value=2166136261;for(const char of String(text))value=Math.imul(value^char.charCodeAt(0),16777619);return(value^Math.imul(index+1,2654435761))>>>0;};

// Geometry and silhouettes are authored in Blender. Instancing and the lower
// cloth's secondary movement are engine animation, shared by every visitor.
export function createSpiritSystem(scene){
 const group=new THREE.Group();group.name='night-spirits-and-procession';group.visible=false;scene.add(group);
 const refinedMorphStates=new Map();
 const hunt=createGhostCaptureView(group);
 const templates=[],anchors=[],leaders=new Map(),object=new THREE.Object3D(),origin=new THREE.Vector3(),matrix=new THREE.Matrix4(),translation=new THREE.Matrix4();
 const ambientOut={},paradeOut={},motionOptions={};let ready=false,reduced=false,reducedAt=0,lastTime=0,ambientVisible=0,paradeVisible=0,lastParadeId=null,whiteTemplate=null,guide=null,guideVisible=false;
 const guidePosition=new THREE.Vector3(),guidePose={tailWind:{x:0,y:0,z:.3},tailPhase:0,tailStrength:.6,breath:.5,tailLeft:0,tailRight:0};
 function registerAmbient(root,layout){
  root.updateMatrixWorld(true);
  for(const def of layout.animations||[]){if(def.type!=='ghost')continue;const node=root.getObjectByName(spriteName(def.node));if(!node)continue;node.getWorldPosition(origin);for(let copy=0;copy<2;copy++){const index=anchors.length,position=origin.clone();if(copy)position.add(new THREE.Vector3(6,1,-7));anchors.push({position,seed:seedFor(def.node,index),index});}}
 }
 function install(gltf,layout){
  if(ready)throw new Error('Ghost templates already installed');
  gltf.scene.updateMatrixWorld(true);
  for(const [index,def]of layout.templates.entries()){
   const root=gltf.scene.getObjectByName(spriteName(def.root));if(!root)throw new Error('幽灵缺少建模根节点：'+def.id);
   const center=root.getWorldPosition(new THREE.Vector3()),parts=[],height=def.height||3,refined=def.morphMode==='authored-white-tail-v2';
   translation.makeTranslation(-center.x,-center.y,-center.z);
   root.traverse(node=>{
    if(!node.isMesh)return;
    if(Array.isArray(node.material))throw new Error('幽灵模板需按材质分件：'+node.name);
    const geometry=node.geometry.clone();matrix.multiplyMatrices(translation,node.matrixWorld);geometry.applyMatrix4(matrix);if(refined)transformAuthoredMorphs(geometry,matrix);
    const wind=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY*4),4),alpha=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY),1);
    wind.setUsage(THREE.DynamicDrawUsage);alpha.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('spiritWind',wind);geometry.setAttribute('spiritAlpha',alpha);
    const material=refined?makeRefinedGhostMaterial(node.material,{face:node.name===spriteName(def.faceNode)}):node.material.clone();
    if(!refined){material.transparent=true;material.depthWrite=false;material.side=THREE.DoubleSide;material.opacity=Math.min(.84,material.opacity??.65);material.flatShading=false;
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
    material.customProgramCacheKey=()=> 'authored-spirit-cloth-v1';}
    const mesh=new THREE.InstancedMesh(geometry,material,CAPACITY);mesh.name='SPIRITS_'+def.id+'_'+node.name;const morph=refined?prepareInstancedGhostMorph(mesh,node):{};mesh.count=0;mesh.castShadow=false;mesh.receiveShadow=false;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(mesh);
    parts.push({mesh,wind,alpha,baseOpacity:material.opacity,...morph});
   });
   if(!parts.length)throw new Error('幽灵模板为空：'+def.id);
   templates.push({def,parts,index,count:0,height,refined,frontTurn:(def.forwardAxis||layout.forwardAxis)==='+Z'?Math.PI:0});
  }
  if(templates.length!==8)throw new Error('需要八种不同的幽灵模板');
  ready=true;
 }
 function installAmbient(gltf,layout){
  if(whiteTemplate)throw new Error('White ambient ghost already installed');
  const def=layout.template;if(!def?.root)throw new Error('White ghost template metadata missing');gltf.scene.updateMatrixWorld(true);
  const root=gltf.scene.getObjectByName(spriteName(def.root));if(!root)throw new Error('White ghost root missing: '+def.root);
  const center=root.getWorldPosition(new THREE.Vector3()),parts=[],refined=def.morphMode==='authored-white-tail-v2';translation.makeTranslation(-center.x,-center.y,-center.z);
  root.traverse(node=>{
   if(!node.isMesh)return;if(Array.isArray(node.material))throw new Error('White ghost needs separated material parts');
   const geometry=node.geometry.clone();matrix.multiplyMatrices(translation,node.matrixWorld);geometry.applyMatrix4(matrix);
   // BufferGeometry.applyMatrix4 does not transform morph buffers. glTF root
   // Y-up conversion must affect their vectors as well as the base surface.
   const linear=new THREE.Matrix3().setFromMatrix4(matrix),normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix);
   for(const attribute of geometry.morphAttributes.position||[]){if(geometry.morphTargetsRelative)attribute.applyMatrix3(linear);else attribute.applyMatrix4(matrix);}
   for(const attribute of geometry.morphAttributes.normal||[]){if(geometry.morphTargetsRelative)attribute.applyMatrix3(normalMatrix);else attribute.applyNormalMatrix(normalMatrix);}
   const wind=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY*4),4),alpha=new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY),1);wind.setUsage(THREE.DynamicDrawUsage);alpha.setUsage(THREE.DynamicDrawUsage);geometry.setAttribute('spiritWind',wind);geometry.setAttribute('spiritAlpha',alpha);
   const material=refined?makeRefinedGhostMaterial(node.material,{face:node.name===spriteName(def.faceNode)}):node.material.clone();
   if(!refined){material.transparent=false;material.alphaHash=true;material.depthWrite=true;material.side=THREE.FrontSide;material.opacity=1;material.flatShading=false;
   material.onBeforeCompile=shader=>{shader.vertexShader='attribute float spiritAlpha; varying float vSpiritAlpha;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvSpiritAlpha=spiritAlpha;');shader.fragmentShader='varying float vSpiritAlpha;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vSpiritAlpha;');};material.customProgramCacheKey=()=> 'white-volume-spirit-native-morph-v1';}
   const mesh=new THREE.InstancedMesh(geometry,material,CAPACITY);mesh.name='WHITE_AMBIENT_'+node.name;mesh.castShadow=false;mesh.receiveShadow=false;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   const morphNames=node.morphTargetDictionary||{},morphObject={morphTargetInfluences:new Array((geometry.morphAttributes.position||[]).length).fill(0)};
   if(morphObject.morphTargetInfluences.length){mesh.setMorphAt(0,morphObject);mesh.morphTexture.needsUpdate=true;}
   mesh.count=0;group.add(mesh);parts.push({mesh,wind,alpha,morphNames,morphObject});
  });
  if(!parts.length||!parts.some(p=>p.morphObject.morphTargetInfluences.length>=3)){for(const p of parts){p.mesh.geometry.dispose();p.mesh.material.dispose();p.mesh.removeFromParent();}throw new Error('White ghost must retain real 3D geometry and three authored morph targets');}
  whiteTemplate={def,parts,count:0,refined,height:def.height||2.4,frontTurn:(def.forwardAxis||layout.forwardAxis)==='+Z'?Math.PI:0};
 }
 function put(template,position,rotation,pose,scale,opacity,actorKey){
  const index=template.count++;if(index>=CAPACITY)throw new Error('幽灵实例超过容量');
  object.position.set(position.x,position.y,position.z);object.rotation.set(rotation.pitch||0,rotation.yaw+template.frontTurn,rotation.roll||0,'YXZ');object.scale.setScalar(scale);object.updateMatrix();
  let refinedWeights=null;if(template.refined){const key=actorKey??(template.def.id+':'+index);let state=refinedMorphStates.get(key);if(!state){state={};refinedMorphStates.set(key,state);}refinedWeights=updateGhostTailMorph(state,pose,position,lastTime,{reducedMotion:reduced,yaw:rotation.yaw});}
  for(const part of template.parts){part.mesh.setMatrixAt(index,object.matrix);part.wind.setXYZW(index,pose.tailWind.x,pose.tailWind.z,pose.tailPhase,pose.tailStrength);part.alpha.setX(index,opacity);
   if(part.morphObject?.morphTargetInfluences.length){const weights=part.morphObject.morphTargetInfluences;weights.fill(0);if(refinedWeights){for(const name of GHOST_TAIL_MORPHS){const at=part.morphNames[name];if(at!==undefined)weights[at]=THREE.MathUtils.clamp(refinedWeights[name],0,1);}}else for(const [name,value]of [['TailLeft',pose.tailLeft??0],['TailRight',pose.tailRight??0],['BreathAndHands',pose.breath??.5]]){const at=part.morphNames[name];if(at!==undefined)weights[at]=THREE.MathUtils.clamp(value,0,1);}part.mesh.setMorphAt(index,part.morphObject);}
  }
 }
 function update(time,nightBlend,camera,parade,huntItems=null){
  for(const binding of leaders.values())binding.group.visible=false;
  lastTime=time;group.visible=(ready||!!whiteTemplate)&&nightBlend>.001;ambientVisible=paradeVisible=0;guideVisible=false;if(!group.visible)return;
  for(const template of templates)template.count=0;
  if(whiteTemplate)whiteTemplate.count=0;
  const visible=(position)=>1-THREE.MathUtils.smoothstep(camera.distanceTo(position),FADE_DISTANCE-60,FADE_DISTANCE);
  if(huntItems)ambientVisible=hunt.draw(time,nightBlend,huntItems,templates,whiteTemplate,put,visible,refinedMorphStates);
  for(const anchor of huntItems?[]:anchors){
   if(camera.distanceToSquared(anchor.position)>(FADE_DISTANCE+30)**2||ambientVisible>=(whiteTemplate?CAPACITY-2:CAPACITY))continue;
   Object.assign(motionOptions,{seed:anchor.seed,index:anchor.index,style:['drift','swoop','heavy','wisp'][anchor.index%4],baseHeight:0,reducedMotion:reduced,freezeAt:reducedAt});
   motionOptions.baseHeight=3.8;
   const pose=sampleAmbientSpiritMotion(time,motionOptions,ambientOut),position={x:anchor.position.x+pose.offset.x,y:anchor.position.y+pose.offset.y,z:anchor.position.z+pose.offset.z},opacity=visible(position)*nightBlend;
   // Most passers-by use the eight authored volumetric apparition types.
   // The small white guide is one accent, never the entire ghost population.
   const useWhite=!!whiteTemplate&&anchor.index%4===0,template=useWhite?whiteTemplate:templates[anchor.index%templates.length]||whiteTemplate;
   if(opacity<=.001||!template)continue;put(template,position,{yaw:pose.yaw+pose.torsoYaw,pitch:pose.pitch,roll:pose.roll},pose,useWhite?.72:.74+(anchor.index%5)*.055,opacity,'ambient:'+anchor.index);ambientVisible++;
  }
  if(whiteTemplate&&guide){
   const target=guide.target;let yaw=0;
   if(guide.waypoints.length>1){
    // Callers provide an already traversable public path. Project the player
    // onto it and lead along that polyline, never across a corner/wall.
    let nearest=Infinity,along=0,length=0;
    for(let i=1;i<guide.waypoints.length;i++){const a=guide.waypoints[i-1],b=guide.waypoints[i],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,len=Math.hypot(dx,dy,dz),t=THREE.MathUtils.clamp(((camera.x-a.x)*dx+(camera.y-a.y)*dy+(camera.z-a.z)*dz)/(len*len||1),0,1),distance=(camera.x-a.x-dx*t)**2+(camera.y-a.y-dy*t)**2+(camera.z-a.z-dz*t)**2;if(distance<nearest){nearest=distance;along=length+t*len;}length+=len;}
    let remaining=Math.min(length,along+7);
    for(let i=1;i<guide.waypoints.length;i++){const a=guide.waypoints[i-1],b=guide.waypoints[i],len=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);if(remaining<=len||i===guide.waypoints.length-1){const t=Math.min(1,remaining/(len||1));guidePosition.set(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t+1.6,a.z+(b.z-a.z)*t);yaw=Math.atan2(a.x-b.x,a.z-b.z);break;}remaining-=len;}
   }else{
    // Without a validated route this is a destination beacon, not a claim of
    // automatic navigation. The ghost never beckons the player into a wall.
    guidePosition.set(target.x,target.y+1.8,target.z);yaw=Math.atan2(target.x-camera.x,target.z-camera.z);
   }
   const decorationTime=reduced?reducedAt:time;guidePosition.y+=Math.sin(decorationTime*2)*.2;
   guidePose.tailPhase=decorationTime*3;guidePose.breath=.5+.5*Math.sin(decorationTime*2);guidePose.tailLeft=.15;guidePose.tailRight=0;
   if(visible(guidePosition)>.001){put(whiteTemplate,guidePosition,{yaw,pitch:0,roll:.05*Math.sin(decorationTime)},guidePose,.72,nightBlend,'guide');guideVisible=true;}
  }
  if(parade&&ready){
   if(lastParadeId!==parade.id)for(const key of refinedMorphStates.keys())if(key.startsWith('parade:'))refinedMorphStates.delete(key);lastParadeId=parade.id;
   const binding=leaders.get(parade.leaderNpcId),head=binding&&getParadePose(parade,-1,time,{sampleGround:p=>getGroundSurface(p)?.height});
   if(head){binding.group.visible=true;binding.group.position.set(head.position.x,head.position.y,head.position.z);binding.group.rotation.y=head.yaw;binding.mixer?.setTime(Math.max(0,time-parade.startAt));binding.update?.(head,time);}
   for(let index=0;index<(parade.castIds?.length?0:WORLD_PARADE.participantCount);index++){
    const route=getParadePose(parade,index,time,{sampleGround:p=>getGroundSurface(p)?.height});if(!route)continue;
    const routeSpeed=PARADE_ROUTE_LENGTH/WORLD_PARADE.routeSeconds,before=sampleParadeRoute(route.progress-.12/WORLD_PARADE.routeSeconds),after=sampleParadeRoute(route.progress+.12/WORLD_PARADE.routeSeconds);
    Object.assign(motionOptions,{seed:parade.seed,index,style:'drift',reducedMotion:reduced,freezeAt:reducedAt,pathVelocity:{x:route.tangent.x*routeSpeed,y:0,z:route.tangent.z*routeSpeed},pathAcceleration:{x:(after.tangent.x-before.tangent.x)*routeSpeed/.24,y:0,z:(after.tangent.z-before.tangent.z)*routeSpeed/.24}});
    const pose=sampleParadeSpiritMotion(time,motionOptions,paradeOut);
    const position=scene.userData.visitorCollision?.sampleParader(route,parade,time,index)??{x:route.position.x+pose.offset.x,y:route.position.y+pose.offset.y,z:route.position.z+pose.offset.z};
    const opacity=visible(position)*route.opacity*nightBlend;
    if(opacity<=.001)continue;if(templates[route.typeIndex].refined){const v=pose.refinedVelocity??={},a=pose.refinedAcceleration??={};for(const axis of ['x','y','z']){v[axis]=(pose.velocity[axis]||0)+(motionOptions.pathVelocity[axis]||0);a[axis]=(pose.acceleration[axis]||0)+(motionOptions.pathAcceleration[axis]||0);}}put(templates[route.typeIndex],position,{yaw:route.yaw+pose.yaw,pitch:pose.pitch,roll:pose.roll},pose,.88+(index%4)*.055,opacity,'parade:'+parade.id+':'+index);paradeVisible++;
   }
  }
  for(const template of [...templates,...(whiteTemplate?[whiteTemplate]:[])])for(const part of template.parts){part.mesh.count=template.count;part.mesh.instanceMatrix.needsUpdate=true;part.wind.needsUpdate=true;part.alpha.needsUpdate=true;if(part.mesh.morphTexture)part.mesh.morphTexture.needsUpdate=true;}
 }
 function registerLeader(npcId,binding){if(typeof npcId!=='string'||!binding?.group?.isObject3D)throw new TypeError('A parade leader needs an NPC id and a 3D group');binding.group.visible=false;group.add(binding.group);leaders.set(npcId,binding);}
 function setReducedMotion(value){if(value&&!reduced)reducedAt=lastTime;reduced=!!value;}
 function setGuideTarget(target,{waypoints=[]}={}){if(target==null){guide=null;return;}if(!['x','y','z'].every(k=>Number.isFinite(target[k]))||!Array.isArray(waypoints)||waypoints.some(p=>!p||!['x','y','z'].every(k=>Number.isFinite(p[k]))))throw new TypeError('Ghost guide target and route must contain finite world points');guide={target:{...target},waypoints:waypoints.map(p=>({...p})),startAt:lastTime};}
 function dispose(){hunt.dispose();refinedMorphStates.clear();for(const template of [...templates,...(whiteTemplate?[whiteTemplate]:[])])for(const part of template.parts){part.mesh.geometry.dispose();part.mesh.material.dispose();part.mesh.morphTexture?.dispose();}group.removeFromParent();}
 return{hunt,install,installAmbient,registerAmbient,registerLeader,update,setReducedMotion,setGuideTarget,guideTo:setGuideTarget,dispose,stats:()=>({ready,templates:templates.length,whiteAmbientReady:!!whiteTemplate,ambientAnchors:anchors.length,ambientVisible,paradeVisible,lastParadeId,reducedMotion:reduced,registeredLeaders:leaders.size,drawBatches:templates.reduce((sum,t)=>sum+t.parts.length,0)+(whiteTemplate?.parts.length||0),maxParticipants:WORLD_PARADE.participantCount,guideVisible,guideMode:guide?guide.waypoints.length>1?'public-path':'destination-beacon':null,guideTarget:guide?{...guide.target}:null,ambientRealtimeLights:0,refinedWhiteTemplates:templates.filter(t=>t.refined).length+(whiteTemplate?.refined?1:0),nativeMorphParts:[...templates,...(whiteTemplate?[whiteTemplate]:[])].reduce((sum,t)=>sum+t.parts.filter(p=>!!p.mesh.morphTexture).length,0)})};
}
