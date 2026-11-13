import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LAKE } from './adventure-rules.js';

const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => {const p=clamp(value);return p*p*(3-2*p);};
const up = new THREE.Vector3(0,1,0);
const bobPoint = new THREE.Vector3(-5.8,LAKE.surface+.07,18.5);

// The hand, shaft, projectile and line all sample this same absolute-time pose.
export function getFishingPose(state,time){
  const action=state.action,kind=action?.kind||'',fishing=state.fishing;
  const destination=fishing?.target??action?.target;
  const waterTarget=destination&&['x','y','z'].every(k=>Number.isFinite(destination[k]))?new THREE.Vector3(destination.x,destination.y+.07,destination.z):bobPoint;
  const active=!!fishing||kind.startsWith('fishing-')&&time<action.endAt;
  const origin=new THREE.Vector3(state.x??state.position?.x??0,state.y??state.position?.y??0,state.z??state.position?.z??0);
  const facing=Math.atan2(origin.x-waterTarget.x,origin.z-waterTarget.z);
  const forward=new THREE.Vector3(-Math.sin(facing),0,-Math.cos(facing)),right=new THREE.Vector3(Math.cos(facing),0,-Math.sin(facing));
  let angle=.62,lift=0;
  if(kind==='fishing-cast'&&time<action.endAt){
    const p=clamp((time-action.startAt)/Math.max(.001,action.effectAt-action.startAt));
    angle=p<.58?.62-1.4*smooth(p/.58):-.78+1.82*smooth((p-.58)/.42);
    if(time>=action.effectAt)angle=1.04-.42*smooth((time-action.effectAt)/.35);
    lift=Math.sin(p*Math.PI)*.22;
  }
  if(kind==='fishing-reel'&&time<action.endAt){
    const p=smooth((time-action.startAt)/Math.max(.001,action.effectAt-action.startAt));
    angle=.62-.93*p;lift=.18*p;
    if(time>action.effectAt)angle=-.31+.55*smooth((time-action.effectAt)/.6);
  }
  if(kind==='fishing-stow'&&time<action.endAt){const p=smooth((time-action.startAt)/(action.endAt-action.startAt));angle=.62-p*.8;lift=-p*.62;}
  const grip=origin.clone().addScaledVector(right,.18).addScaledVector(forward,.34);grip.y+=1.16+lift;
  const direction=forward.clone().multiplyScalar(Math.sin(angle)).addScaledVector(up,Math.cos(angle));
  const tip=grip.clone().addScaledVector(direction,1.85);
  const bob=waterTarget.clone();
  const release=fishing?.releaseAt??(kind==='fishing-cast'?action.effectAt:-Infinity);
  const flightTime=Number.isFinite(fishing?.waterAt)&&Number.isFinite(release)?Math.max(.1,fishing.waterAt-release):.55;
  if(time<release)bob.copy(tip);
  else if(time<release+flightTime){
    const p=clamp((time-release)/flightTime),start=action?.kind==='fishing-cast'?action.origin:fishing?.origin;
    const castOrigin=start?new THREE.Vector3(start.x,start.y,start.z):origin;
    const releaseTip=castOrigin.clone().addScaledVector(right,.18).addScaledVector(forward,.34+Math.sin(1.04)*1.85);releaseTip.y+=1.16+Math.cos(1.04)*1.85;
    bob.lerpVectors(releaseTip,waterTarget,p);bob.y+=Math.sin(p*Math.PI)*.8;
  }
  else bob.y+=Math.sin(time*(fishing&&time>=fishing.biteAt?16:2))*(fishing&&time>=fishing.biteAt?.08:.018);
  if(['fishing-reel','fishing-stow'].includes(kind)&&time>=action.effectAt){
    bob.lerpVectors(waterTarget,tip,smooth((time-action.effectAt)/Math.max(.001,(action.recoverAt??action.endAt)-action.effectAt)));
  }
  const inverse=new THREE.Quaternion().setFromAxisAngle(up,-facing);
  const rightHand=grip.clone().sub(origin).applyQuaternion(inverse);
  const leftHand=grip.clone().addScaledVector(direction,.20).sub(origin).applyQuaternion(inverse);
  return {active,facing,origin,grip,direction,tip,bob,waterTarget,flightTime,handTargets:{left:leftHand,right:rightHand},releaseAt:release};
}

export async function loadFishingView({scene,renderer,getState}){
  const gltf=await new GLTFLoader().loadAsync(new URL('../assets/park/fishing-action-props.glb',import.meta.url).href);
  const templates=Object.fromEntries(['FishingRod','FishingFloat','Fish_Silver','Fish_Carp','Fish_Blue','Fish_Ghost'].map(name=>{
    const node=gltf.scene.getObjectByName(name);if(!node)throw new Error(`Fishing prop missing: ${name}`);return[name,node];
  }));
  const geometries=new Set(),materials=new Set(),textures=new Set();
  gltf.scene.traverse(node=>{if(!node.isMesh)return;geometries.add(node.geometry);node.castShadow=node.receiveShadow=true;for(const mat of [node.material].flat()){materials.add(mat);for(const value of Object.values(mat))if(value?.isTexture){textures.add(value);value.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());}}});
  const root=new THREE.Group();root.name='fishing-action-views';scene.add(root);
  const actors=new Map(),catches=new Map();
  const lineMaterial=new THREE.LineBasicMaterial({color:'#dfddd0',transparent:true,opacity:.82});
  const rippleMaterial=new THREE.LineBasicMaterial({color:'#a8c6d0',transparent:true,opacity:.4,depthWrite:false});
  const rippleGeometry=new THREE.BufferGeometry().setFromPoints(Array.from({length:48},(_,i)=>new THREE.Vector3(Math.cos(i/48*Math.PI*2),0,Math.sin(i/48*Math.PI*2))));
  const clone=name=>{const group=templates[name].clone(true);group.position.set(0,0,0);return group;};
  function actor(id){
    if(actors.has(id))return actors.get(id);
    const group=new THREE.Group();group.name=`fishing-view-${id}`;root.add(group);
    const rod=clone('FishingRod'),bob=clone('FishingFloat');group.add(rod,bob);
    const lineGeometry=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(33*3),3));
    const line=new THREE.Line(lineGeometry,lineMaterial);group.add(line);
    const ripple=new THREE.LineLoop(rippleGeometry,rippleMaterial.clone());group.add(ripple);
    const fish=Object.fromEntries(['Silver','Carp','Blue','Ghost'].map(name=>{const node=clone('Fish_'+name);node.visible=false;group.add(node);return[name,node];}));
    const record={group,rod,bob,line,ripple,fish,lastSeen:-Infinity};actors.set(id,record);return record;
  }
  function handle(message){
    if(message.type==='catch'&&message.phase!=='stored'){
      const id=message.id||getState().myId;
      catches.set(id,{...message,startAt:message.startAt??getState().time,endAt:message.endAt??getState().time+.65});
    }
    if(message.type==='action'&&!message.action)catches.delete(message.id);
  }
  function update(dt,time,players=[]){
    const live=new Set();
    for(const state of players){
      const id=state.id,pose=getFishingPose(state,time),catchEvent=catches.get(id),catchActive=catchEvent&&time<catchEvent.endAt+.2;
      if(!pose.active&&!catchActive)continue;
      live.add(id);const view=actor(id),bobPoint=pose.waterTarget;view.group.visible=true;view.lastSeen=time;
      view.rod.visible=view.bob.visible=view.line.visible=pose.active||!!catchActive;
      view.rod.position.copy(pose.grip);view.rod.quaternion.setFromUnitVectors(up,pose.direction);
      const action=state.action,equip=action?.kind==='fishing-cast'?smooth((time-action.startAt)/.18):action?.kind==='fishing-stow'?1-smooth((time-action.recoverAt)/Math.max(.001,action.endAt-action.recoverAt)):1;
      view.rod.scale.setScalar(equip);view.bob.position.copy(pose.bob);
      const lineEnd=pose.bob.clone();
      for(const node of Object.values(view.fish))node.visible=false;
      if(catchActive){
        const p=clamp((time-catchEvent.startAt)/Math.max(.2,catchEvent.endAt-catchEvent.startAt));
        const key={silver:'Silver',carp:'Carp',blue:'Blue',ghost:'Ghost'}[catchEvent.fish?.id]||'Silver',fish=view.fish[key];
        fish.visible=time>=catchEvent.startAt;
        fish.position.lerpVectors(bobPoint,pose.grip,smooth(p));fish.position.y+=Math.sin(p*Math.PI)*1.3;
        fish.rotation.set(Math.sin(time*28)*.12,-pose.facing+Math.PI/2,Math.PI*.25-Math.sin(p*Math.PI)*.55);
        fish.scale.setScalar(1-smooth((p-.85)/.15)*.65);
        fish.traverse(node=>{if(node.name.includes('_Tail'))node.rotation.y=Math.sin(time*34)*.45;});
        lineEnd.set(.272,0,-.009).multiplyScalar(fish.scale.x).applyEuler(fish.rotation).add(fish.position);view.bob.visible=false;
      }
      const positions=view.line.geometry.attributes.position;
      for(let i=0;i<=32;i++){const p=i/32;positions.setXYZ(i,THREE.MathUtils.lerp(pose.tip.x,lineEnd.x,p),THREE.MathUtils.lerp(pose.tip.y,lineEnd.y,p)-Math.sin(p*Math.PI)*.12,THREE.MathUtils.lerp(pose.tip.z,lineEnd.z,p));}
      positions.needsUpdate=true;view.line.geometry.computeBoundingSphere();
      const landing=Math.max(0,time-pose.releaseAt-pose.flightTime),splash=landing<.65;
      view.ripple.visible=splash||!!catchActive;view.ripple.position.copy(bobPoint);view.ripple.position.y=bobPoint.y-.035;
      const rippleAge=catchActive?clamp((time-catchEvent.startAt)/.7):landing/.65;
      view.ripple.scale.setScalar(.15+rippleAge*.85);view.ripple.material.opacity=(1-rippleAge)*.5;
    }
    for(const[id,view]of actors)if(!live.has(id))view.group.visible=false;
    for(const[id,event]of catches)if(time>event.endAt+.2)catches.delete(id);
    const self=players.find(p=>p.id===getState().myId);
    if(self){const pose=getFishingPose(self,time);root.userData.phase=pose.active?(self.action?.kind||'waiting'):'idle';root.userData.catchActive=catches.has(self.id);}
  }
  function reset(){catches.clear();for(const view of actors.values())view.group.visible=false;}
  return {root,handle,update,reset,getHandTargets:(state,time)=>{const p=getFishingPose(state,time);return p.active?p.handTargets:null;},getFacingYaw:(state,time)=>{const p=getFishingPose(state,time);return p.active?p.facing:null;},dispose(){reset();root.removeFromParent();for(const view of actors.values()){view.line.geometry.dispose();view.ripple.material.dispose();}rippleGeometry.dispose();lineMaterial.dispose();rippleMaterial.dispose();geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}};
}
