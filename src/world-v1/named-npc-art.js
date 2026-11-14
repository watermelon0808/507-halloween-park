import * as THREE from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import{actorCullingSphere,applyActorCulling}from'./actor-culling.js';

const LOOPING=new Set(['idle','rest','walk','parade','creature_idle']);
const clamp=(value,a,b)=>Math.max(a,Math.min(b,value));
const point=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k]));
const metadata=(world,def)=>def.art??def.layout??(def.characterRoot?def:null)??world.namedNPCs?.layouts?.[def.id]??world.namedNPCs?.layouts?.[def.assetId]??world[def.assetId];

function ownMaterials(root){
  const copies=new Map(),states=[];
  root.traverse(node=>{
    if(!node.isMesh)return;
    const materials=[node.material].flat().map(source=>{
      if(!copies.has(source)){
        const material=source.clone();copies.set(source,material);
        states.push({material,opacity:source.opacity,transparent:source.transparent,depthWrite:source.depthWrite});
      }
      return copies.get(source);
    });
    node.material=Array.isArray(node.material)?materials:materials[0];
    node.castShadow=true;node.receiveShadow=true;
    // Four named actors: retain animated limbs at screen edges without a
    // per-frame vertex pass over their skinned bounding spheres.
    if(node.isSkinnedMesh)node.frustumCulled=false;
  });
  let opacity=NaN,disposed=false;
  return{
    setOpacity(value){
      value=clamp(value,0,1);if(value===opacity)return;opacity=value;
      for(const s of states){const faded=value<.9999,transparent=s.transparent||faded;if(s.material.transparent!==transparent){s.material.transparent=transparent;s.material.needsUpdate=true;}s.material.opacity=s.opacity*value;s.material.depthWrite=faded?false:s.depthWrite;}
      root.traverse(node=>{if(node.isMesh)node.castShadow=value>.8;});
    },
    dispose(){if(disposed)return;disposed=true;for(const s of states)s.material.dispose();},
  };
}
function socket(root,name){return typeof name==='string'?root.getObjectByName(name):null;}
function validateTracks(root,clip,label){
  if(!clip?.tracks?.length||!Number.isFinite(clip.duration)||clip.duration<=0)throw new Error('角色动作缺失：'+label);
  for(const track of clip.tracks){const target=THREE.PropertyBinding.parseTrackName(track.name).nodeName;if(target&&target!==root.name&&!root.getObjectByName(target))throw new Error('角色动作越过独立子树：'+label+' / '+target);}
}
function sampleTime(record,time){
  let age=Math.max(0,time-record.origin);
  if(Number.isFinite(record.holdAt))age=Math.min(age,Math.max(0,record.holdAt));
  if(record.loop&&!Number.isFinite(record.holdAt))return age%record.clip.duration;
  return Math.min(record.clip.duration,age);
}

/** Assets remain owned by stage; this factory only owns cloned materials/rigs. */
export async function loadNamedNPCArt({stage,world}={}){
  if(typeof stage?.load!=='function')throw new TypeError('Named NPC art requires stage.load');
  const definitions=world?.namedNPCs?.characters??[];
  const packs=new Map(),actors=new Set(),props=new Set();let disposed=false;
  await Promise.all(definitions.map(async def=>{
    if(!def.id||!def.assetId)throw new Error('角色场景登记不完整');
    const art=metadata(world,def);if(!art?.characterRoot||!art?.clips)throw new Error('角色制作元数据缺失：'+def.id);
    const gltf=await stage.load(def.assetId);
    if(!gltf?.scene?.isObject3D||!Array.isArray(gltf.animations))throw new Error('角色GLB载入失败：'+def.id);
    // Some stage implementations attach every loaded pack. Source templates
    // must never also appear at the world origin next to their cloned actors.
    gltf.scene.visible=false;gltf.scene.removeFromParent();
    const root=socket(gltf.scene,art.characterRoot);if(!root)throw new Error('角色根节点缺失：'+art.characterRoot);
    const clips=new Map(gltf.animations.map(clip=>[clip.name,clip]));
    for(const name of Object.values(art.clips))validateTracks(root,clips.get(name),def.id+'/'+name);
    for(const [kind,p]of Object.entries(art.props??{}))if(!socket(gltf.scene,p.root))throw new Error('角色道具缺失：'+def.id+'/'+kind);
    if(art.handSocket&&!socket(root,art.handSocket))throw new Error('角色手部挂点缺失：'+def.id);
    if(art.headSocket&&!socket(root,art.headSocket))throw new Error('角色头部挂点缺失：'+def.id);
    if(art.creature){const beast=socket(gltf.scene,art.creature.root);if(!beast)throw new Error('独立幼兽根节点缺失');for(const name of Object.values(art.creature.clips??{}))validateTracks(beast,clips.get(name),def.id+'/'+name);}
    packs.set(def.id,{def,art,gltf,root,clips,culling:art.conservativeCulling?actorCullingSphere(root):null});
  }));

  function packFor(id){return packs.get(id)??[...packs.values()].find(pack=>pack.def.assetId===id||pack.art.id===id);}
  function cloneProp(characterId,kind){
    if(disposed)throw new Error('Named NPC art factory disposed');
    const pack=packFor(characterId),info=pack?.art.props?.[kind];if(!info)return null;
    const template=socket(pack.gltf.scene,info.root),prop=template.clone(true),materials=ownMaterials(prop);
    prop.visible=true;prop.userData.namedNPCProp={characterId:pack.def.id,kind,authoring:'Blender',sourceRoot:info.root};
    // Geometry/texture storage is shared with stage. Only these private
    // materials are released when a held prop leaves the player/NPC hand.
    let released=false;
    prop.setOpacity=value=>materials.setOpacity(Number.isFinite(value)?value:1);
    prop.dispose=()=>{if(released)return;released=true;prop.removeFromParent();materials.dispose();props.delete(prop);};
    props.add(prop);return prop;
  }
  function createActor(def){
    if(disposed)throw new Error('Named NPC art factory disposed');
    const id=def?.id,characterId=def?.characterId??(id==='hagrid-creature'?'hagrid':id),pack=packFor(characterId);
    if(!pack)throw new Error('未知角色模型：'+characterId);
    const isCreature=def.isCreature===true||id==='hagrid-creature',art=isCreature?pack.art.creature:pack.art;
    if(!art)throw new Error('角色没有独立幼兽模板：'+characterId);
    const root=cloneSkeleton(socket(pack.gltf.scene,isCreature?art.root:art.characterRoot));
    const group=new THREE.Group();group.name='named-npc:'+id;group.visible=false;group.add(root);
    group.userData.namedNPC={id,characterId:pack.def.id,isCreature,sourceRoot:root.name,authoring:'Blender',sourceSha256:pack.art.sourceSha256};
    const owned=ownMaterials(root),mixer=new THREE.AnimationMixer(root),clipMap=new Map();
    if(pack.culling&&!isCreature)applyActorCulling(root,pack.culling);
    for(const [role,name]of Object.entries(art.clips??{}))clipMap.set(role,pack.clips.get(name));
    // Server snapshots use native clip names. Accept semantic role names too.
    for(const clip of clipMap.values())clipMap.set(clip.name,clip);
    const hand=socket(root,art.handSocket),head=socket(root,art.headSocket),mouth=socket(root,art.mouthSocket);
    let current=null,previous=null,transitionAt=0,lastTime=null,released=false,held=null,heldKind=null,handoffCompleted=false;
    const actions=new Map();
    function actionFor(clip,slot){
      const key=clip.uuid+':'+slot;if(actions.has(key))return actions.get(key);
      // A second action identity permits a restart of the same native clip
      // to blend with its previous held pose, without copying track buffers.
      const variant=new THREE.AnimationClip(clip.name+'#'+slot,clip.duration,clip.tracks,clip.blendMode),action=mixer.clipAction(variant);
      action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.paused=true;actions.set(key,action);return action;
    }
    function record(clip,state,origin){
      const slot=current?.slot===0?1:0;
      const action=actionFor(clip,slot);action.reset().play();action.paused=true;
      return{clip,origin,holdAt:state.holdAt,loop:LOOPING.has(clip.name)||Object.entries(art.clips??{}).some(([role,name])=>name===clip.name&&LOOPING.has(role)),action,slot};
    }
    function heldProp(state,time,opacity){
      if(isCreature||!hand)return;
      let kind=null;
      if(state.phase==='greet'||state.phase==='offer')handoffCompleted=false;
      if(state.interaction?.step==='received')handoffCompleted=true;
      if(pack.def.id==='noface'&&(['offer','receive'].includes(state.phase)||state.phase==='recover'&&held?.visible)&&state.clip==='offer'&&!handoffCompleted)kind='ticket';
      if(pack.def.id==='hagrid'&&state.phase==='receive'&&state.interaction?.step==='receive-feed')kind='feed';
      if(kind&&heldKind!==kind){held?.dispose();held=cloneProp(pack.def.id,kind);heldKind=kind;
        if(held){const info=pack.art.props[kind];hand.add(held);if(Array.isArray(info.socketPosition))held.position.fromArray(info.socketPosition);if(Array.isArray(info.socketRotation))held.rotation.fromArray(info.socketRotation);}
      }
      if(held){held.visible=!!kind;held.setOpacity(opacity);}
    }
    function update(dt,{time,state}={}){
      if(released||!state||!Number.isFinite(time))return;
      if(lastTime!==null&&time<lastTime-1e-6)return;
      const clip=clipMap.get(state.clip)??clipMap.get('idle');if(!clip)return;
      const origin=Number.isFinite(state.clipAt)?state.clipAt:current?.origin??time;
      if(!current||current.clip!==clip||current.origin!==origin){
        previous?.action.stop();previous=current;current=record(clip,state,origin);transitionAt=time;
      }
      current.holdAt=Number.isFinite(state.holdAt)?state.holdAt:undefined;
      const fade=previous?clamp((time-transitionAt)/.22,0,1):1,weight=fade*fade*(3-2*fade);
      for(const [entry,w]of[[current,weight],[previous,1-weight]])if(entry){entry.action.enabled=true;entry.action.paused=true;entry.action.time=sampleTime(entry,time);entry.action.setEffectiveWeight(w);}
      mixer.update(0);
      if(previous&&fade>=1){previous.action.stop();previous=null;}
      if(point(state.position))group.position.set(state.position.x,state.position.y,state.position.z);
      if(Number.isFinite(state.yaw))group.rotation.y=state.yaw;
      const opacity=Number.isFinite(state.opacity)?clamp(state.opacity,0,1):1;
      owned.setOpacity(opacity);group.visible=opacity>.001;heldProp(state,time,opacity);
      group.updateMatrixWorld(true);root.traverse(node=>{if(node.isSkinnedMesh)node.skeleton.update();});lastTime=time;
    }
    const worldPosition=(node,target=new THREE.Vector3())=>{if(!node||released)return null;group.updateWorldMatrix(true,true);return node.getWorldPosition(target);};
    const actor={group,root,clipMap,update,
      getHandPosition:target=>worldPosition(hand,target),getHeadPosition:target=>worldPosition(head,target),getMouthPosition:target=>worldPosition(mouth,target),
      getSocketPosition:(name,target)=>worldPosition(socket(root,art[name+'Socket']??name),target),
      getHandQuaternion(target=new THREE.Quaternion()){if(!hand||released)return null;group.updateWorldMatrix(true,true);return hand.getWorldQuaternion(target);},
      dispose(){
        if(released)return;released=true;held?.dispose();mixer.stopAllAction();mixer.uncacheRoot(root);group.removeFromParent();owned.dispose();const skeletons=new Set();root.traverse(node=>{if(node.isSkinnedMesh)skeletons.add(node.skeleton);});for(const skeleton of skeletons)skeleton.dispose();actors.delete(actor);
      },
    };
    actors.add(actor);return actor;
  }
  return{createActor,cloneProp,definitions,
    dispose(){if(disposed)return;for(const actor of [...actors])actor.dispose();for(const prop of [...props])prop.dispose();packs.clear();disposed=true;},
  };
}
