import * as THREE from'three';
import{loadNamedNPCArt}from'./named-npc-art.js';
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
const place=(node,p)=>node.position.set(p.x,p.y,p.z);
// Reuse the proven native-clip mixer and ownership policy. Only this creature's
// templates and berry are new; their visible geometry is authored in Blender.
export async function loadForestAdventureView({stage,world,getPlayerHand}={}){
 const layout=world?.forestAdventure?.art??world?.['forest-adventure'];if(!layout)return null;
 const assetId=world.forestAdventure?.assetId??'forest-adventure',definitions=[{id:'forest-mossling',assetId,art:layout}],factory=await loadNamedNPCArt({stage,world:{namedNPCs:{characters:definitions}}}),pack=stage.packs?.get(assetId)??await stage.load(assetId),actor=factory.createActor({id:'forest-mossling'}),group=new THREE.Group();group.name='forest-adventure-playable';group.visible=false;stage.scene.add(group);group.add(actor.group);
 const privateMaterials=new Set(),copies=[];function clone(kind){const name=layout.templates[kind],template=pack.scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));if(!template)throw Error('森林项目缺少真实模型：'+kind);const node=template.clone(true),map=new Map();node.traverse(n=>{if(!n.isMesh)return;const cp=m=>{if(!map.has(m)){const q=m.clone();map.set(m,q);privateMaterials.add(q);}return map.get(m);};n.material=Array.isArray(n.material)?n.material.map(cp):cp(n.material);n.castShadow=true;n.receiveShadow=true;});node.visible=true;group.add(node);copies.push(node);return node;}
 const tracks=[clone('tracks'),clone('tracks')],vines=[clone('vine'),clone('vine')],den=clone('den'),berry=clone('berry');berry.visible=false;
 let lastTime=0,modelYaw=null,display=null,disposed=false;
 function update(dt,time,{challenge,player,firstPerson=false}={}){
  if(disposed||!Number.isFinite(time)||time<lastTime)return;lastTime=time;group.visible=challenge?.regionId==='forest'&&!!challenge.available;if(!group.visible)return;
  const beast=challenge.beast,desired=new THREE.Vector3(beast.position.x,beast.position.y,beast.position.z);display??=desired.clone();display.lerp(desired,display.distanceTo(desired)>6?1:1-Math.exp(-Math.max(0,dt)*14));const diff=Math.atan2(Math.sin(beast.yaw-(modelYaw??beast.yaw)),Math.cos(beast.yaw-(modelYaw??beast.yaw)));modelYaw=(modelYaw??beast.yaw)+diff*(1-Math.exp(-Math.max(0,dt)*12));actor.update(dt,{time,state:{...beast,id:'forest-mossling',position:{x:display.x,y:display.y,z:display.z},yaw:modelYaw,phase:challenge.phase,opacity:1}});
  if(challenge.den)place(den,challenge.den);
  const trackDefs=challenge.targets.filter(t=>t.kind==='track'),vineDefs=challenge.targets.filter(t=>t.kind==='forest-vine');
  trackDefs.forEach((t,i)=>{place(tracks[i],t.position);tracks[i].traverse(n=>{if(n.isMesh)for(const m of[n.material].flat())if(m.emissive){m.emissiveIntensity=t.completed?.13:challenge.shadowRevealed?2:.7;}});});
  vineDefs.forEach((t,i)=>{place(vines[i],{...t.position,y:t.position.y-.08});const phase=t.hazard.phase,angle=phase==='warning'?Math.sin(time*8)*.035:phase==='sweeping'?Math.sin(time*6)*.12:0;vines[i].rotation.z=angle;vines[i].traverse(n=>{if(!n.isMesh||![n.material].flat().some(m=>m.name.includes('soft_pollen')))return;for(const m of[n.material].flat()){m.emissive?.set(phase==='cooled'?0x7ee2ee:phase==='safe'?0x73c795:phase==='warning'?0xffbc5b:0xf18c60);m.emissiveIntensity=phase==='warning'?1.6:phase==='sweeping'?2:phase==='cooled'?1.1:.55;}});});
  const action=player?.action,own=action?.npcId==='forest-beast'&&time<action.endAt,carry=challenge.carryBerry&&challenge.stage>0&&challenge.stage<4,hand=getPlayerHand?.(player?.id,firstPerson);berry.visible=!!hand&&(own||carry);if(berry.visible){berry.position.copy(hand.position);berry.quaternion.copy(hand.quaternion);const mouth=actor.getMouthPosition(new THREE.Vector3());if(own&&action.forestContactApplied&&mouth){const u=smooth((time-action.effectAt)/Math.max(.1,action.recoverAt-action.effectAt));berry.position.lerp(mouth,u);berry.position.y+=Math.sin(u*Math.PI)*.12;berry.visible=u<.95;}}
 }
 return{group,actor,update,getMouthPosition:target=>actor.getMouthPosition(target),getHeadPosition:target=>actor.getHeadPosition(target),getInteraction:challenge=>challenge?.interaction??null,dispose(){if(disposed)return;disposed=true;factory.dispose();for(const m of privateMaterials)m.dispose();group.removeFromParent();}};
}
