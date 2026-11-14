import * as THREE from 'three';

// All visible meshes and templates come from the editable Blender pack. This
// controller only places/animates authored nodes and plays the musical cues.
export async function loadIndoorGamesGView({stage,world,onNote,onError,deferInitial=false}={}){
 const definition=world?.indoorGamesG;if(!definition)return null;
 const regional=definition.assetIds??definition.art?.assetIds;
 const root=new THREE.Group();root.name='INDOOR_G_REGIONAL_CONTROLLER';stage.scene.add(root);root.visible=true;
 const rooms=definition.rooms??definition.art?.rooms??[],byId=new Map(rooms.map(r=>[r.id,r])),nodes=new Map(),rest=new Map(),clonedMaterials=new Map(),restore=[],cues=new Set();
 // Visibility follows the whole building, including upper stair landings.
 // Route coordinates are native east/north/up; cache their game-space bounds
 // once rather than walking every stair point in the frame loop.
 const visibilityPoint=new THREE.Vector3(),roomVolumes=new Map(rooms.map(r=>{
  const c=r.room,yaw=r.yawNative??0,hx=(Math.abs(Math.cos(yaw))*r.width+Math.abs(Math.sin(yaw))*r.depth)/2,hz=(Math.abs(Math.sin(yaw))*r.width+Math.abs(Math.cos(yaw))*r.depth)/2;
  const box=new THREE.Box3(new THREE.Vector3(c.x-hx,c.y,c.z-hz),new THREE.Vector3(c.x+hx,c.y+(r.height??0),c.z+hz)),b=r.interiorBounds;
  if(b){box.expandByPoint(new THREE.Vector3(b.minX,b.minY,b.minZ));box.expandByPoint(new THREE.Vector3(b.maxX,b.maxY,b.maxZ));}
  for(const route of r.stairsRoutes??[])for(const p of route)box.expandByPoint(new THREE.Vector3(p[0],p[2],-p[1]));
  return[r.id,box];
 }));
 const roomDistance=(r,p)=>roomVolumes.get(r.id).distanceToPoint(visibilityPoint.set(p.x,p.y,p.z));
 const get=name=>root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
 function find(r,suffix){return get('G_ROOM_'+r.id+'_'+suffix);}
 function register(region){for(const r of rooms){
  if(region&&r.regionId!==region)continue;
  const map=new Map();for(const key of['STATIC','STAIRS','RESULT','CARRY_TEMPLATE','HELD','NEEDLE','HAMMER','PRISM','GUIDANCE','CORE','WARNING','ITEM_0','ITEM_1','ITEM_2']){const n=find(r,key);if(!n)continue;map.set(key,n);rest.set(n,{position:n.position.clone(),quaternion:n.quaternion.clone(),scale:n.scale.clone()});if(['RESULT','CARRY_TEMPLATE','HELD','WARNING','GUIDANCE'].includes(key))n.visible=false;
   if(key!=='STATIC'&&key!=='STAIRS'){
    // Each slot owns its pulse; meshes within that subtree still share.
    const materials=clonedMaterials.get(n)??new Map();clonedMaterials.set(n,materials);
    n.traverse(o=>{if(!o.isMesh)return;restore.push([o,o.material]);o.material=[o.material].flat().map(m=>{if(!materials.has(m)){const clone=m.clone();if(m.userData.fixtureSelfLightContract){clone.onBeforeCompile=m.onBeforeCompile;clone.customProgramCacheKey=m.customProgramCacheKey;}materials.set(m,clone);}return materials.get(m);});if(o.material.length===1)o.material=o.material[0];});
   }
  }nodes.set(r.id,map);
 }}
 const pendingLoads=new Map(),loadedRegions=new Set(),loadErrors=new Map();
 async function ensureRegion(region){
  if(loadedRegions.has(region))return true;if(pendingLoads.has(region))return pendingLoads.get(region);
  const id=regional?.[region]??definition.assetId??'interiors-g';
  const assetIds=[...new Set([id,...rooms.filter(r=>!regional||r.regionId===region).map(r=>r.interiorAssetId).filter(Boolean)])];
  const failure=loadErrors.get(region);if(failure&&Date.now()<failure.retryAt)return false;
  const promise=(async()=>{const packs=await Promise.all(assetIds.map(id=>stage.packs?.get(id)??stage.load(id)));for(const pack of packs){root.add(pack.scene);pack.scene.visible=true;}register(regional?region:null);loadedRegions.add(region);loadErrors.delete(region);return true;})().catch(error=>{loadErrors.set(region,{error:String(error),retryAt:Date.now()+10000});onError?.(error,region);return false;}).finally(()=>pendingLoads.delete(region));pendingLoads.set(region,promise);return promise;
 }
 const ready=deferInitial?Promise.resolve(true):ensureRegion(regional?'common':'all');if(!deferInitial&&!await ready)throw Error('室内模型加载失败，请重试。');
 let disposed=false,lastTime=-Infinity,snapshot=null,localPlayer=null,heldNode=null,heldData=null,audio=null,gain=null,muted=false;const remoteHeld=new Map(),remoteActors=new Map(),releaseContacts=new Map();
 function worldPosition(n,p){n.parent?.updateMatrixWorld(true);n.position.copy(n.parent?n.parent.worldToLocal(new THREE.Vector3(p.x,p.y,p.z)):new THREE.Vector3(p.x,p.y,p.z));}
 function pulse(n,value){n?.traverse(o=>{if(!o.isMesh)return;for(const m of[o.material].flat())if(m.emissive?.getHex())m.emissiveIntensity=.45+value;});}
 async function unlock(){try{const A=globalThis.AudioContext||globalThis.webkitAudioContext;if(!A)return false;if(!audio){audio=new A();gain=audio.createGain();gain.gain.value=muted?0:.07;gain.connect(audio.destination);}await audio.resume();return audio.state==='running';}catch{return false;}}
 function note(index,p){onNote?.(index,p);if(!audio||audio.state!=='running'||muted)return;const t=audio.currentTime,o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=[261.63,329.63,392][index];g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.6,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.6);o.connect(g).connect(gain);o.start(t);o.stop(t+.62);o.onended=()=>{o.disconnect();g.disconnect();};}
 function resetNode(n){const r=rest.get(n);if(r){n.position.copy(r.position);n.quaternion.copy(r.quaternion);n.scale.copy(r.scale);}}
 function carryTargets(p,prop){
  if(!p?.position||!prop)return null;const r=byId.get(prop.roomId),scale=r?.heldPropScale??1,yaw=p.yaw??0,f=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw)),center=new THREE.Vector3(p.position.x,p.position.y+1.12,p.position.z).addScaledVector(f,.46);if(p.action?.kind?.startsWith('element-')&&lastTime<p.action.endAt&&['lantern','satchel'].includes(prop.kind))center.addScaledVector(right,-.22);
  const age=Math.max(0,lastTime-prop.pickedAt),blend=THREE.MathUtils.smoothstep(age,0,.4),drop=(prop.kind==='lantern'?.92:prop.kind==='satchel'?.8:prop.kind==='seedling'?.45:.15)*scale,source=r?.fixtures?.[prop.kind==='seedling'||prop.kind==='food'?'source':'item-'+prop.index];if(source&&blend<1){const base=prop.kind==='seedling'?.3:prop.kind==='food'?1.22:1.09;center.lerp(new THREE.Vector3(source.x,source.y+base+drop,source.z),1-blend);}
  const a=p.action,key=prop.roomId+':'+prop.pickedAt;let release=releaseContacts.get(p.id);
  if(release&&(release.key!==key||a&&a.id!==release.actionId)){releaseContacts.delete(p.id);release=null;}
  if(a?.indoorGRoomId===prop.roomId&&['place','feed','launch'].includes(a.indoorOperation)&&a.target){const target=new THREE.Vector3(a.target.x,a.target.y,a.target.z),weight=THREE.MathUtils.smoothstep(lastTime,a.startAt,a.effectAt);center.lerp(target,weight);if(lastTime>=a.effectAt)releaseContacts.set(p.id,{key,actionId:a.id,target});}
  else if(release)center.copy(release.target); // Wait for authoritative release, including a delayed next snapshot.
  const handYaw=(r?.yawNative??yaw)+Math.atan2(Math.sin(yaw-(r?.yawNative??yaw)),Math.cos(yaw-(r?.yawNative??yaw)))*blend,edge=new THREE.Vector3(Math.cos(handYaw),0,-Math.sin(handYaw)),left=center.clone().addScaledVector(edge,-.18*scale),handRight=center.clone().addScaledVector(edge,.18*scale);
  return{left,right:handRight,center};
 }
 function poseHeld(node,p,prop,r){const targets=carryTargets(p,prop),drop=(prop.kind==='lantern'?.92:prop.kind==='satchel'?.8:prop.kind==='seedling'?.45:.15)*(r.heldPropScale??1);node.visible=true;worldPosition(node,{x:targets.center.x,y:targets.center.y-drop,z:targets.center.z});node.quaternion.identity().slerp(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),(p.yaw??0)-(r.yawNative??0)),THREE.MathUtils.smoothstep(timeSince(prop.pickedAt),0,.4));}
 const timeSince=at=>Math.max(0,lastTime-at);
 function update(dt,time,{indoorGamesG,indoorG,player,remotePlayers=[]}={}){
  if(disposed||!Number.isFinite(time)||time<lastTime)return;lastTime=time;snapshot=indoorGamesG??indoorG??player?.indoorGamesG;localPlayer=player;
  if(regional&&player?.position)for(const r of rooms)if(roomDistance(r,player.position)<Math.max(75,r.width*2))void ensureRegion(r.regionId);
  if(heldNode)heldNode.visible=false;heldNode=null;heldData=null;
  for(const [id,map]of nodes){const r=byId.get(id),near=!player?.position||roomDistance(r,player.position)<Math.max(45,r.width*1.5);for(const[k,n]of map){if(k==='STATIC'||k==='STAIRS')n.visible=near;else n.visible=near&&!['RESULT','WARNING','GUIDANCE','CARRY_TEMPLATE','HELD'].includes(k);}}
  if(!snapshot)return;
  for(const g of snapshot.games??[]){
   const r=byId.get(g.roomId),map=nodes.get(g.roomId);if(!r||!map)continue;if(player?.position&&roomDistance(r,player.position)>Math.max(45,r.width*1.5))continue;
   const phaseAge=Math.max(0,time-g.startedAt),active=!['idle','rest'].includes(g.phase),done=['result','complete'].includes(g.phase),result=map.get('RESULT'),guidance=map.get('GUIDANCE'),warning=map.get('WARNING');
   if(result){result.visible=done;resetNode(result);result.position.y+=done?Math.sin(Math.min(1,(time-(g.completedAt??time-.5)))*Math.PI)*.12:0;pulse(result,done?.8:0);}
   if(guidance){guidance.visible=active&&!!g.guidance;if(g.guidance)worldPosition(guidance,g.guidance);guidance.rotation.y=time*.6;pulse(guidance,.7+.4*Math.sin(time*4)**2);}
   const core=map.get('CORE');if(core){pulse(core,['counter','seal','result'].includes(g.phase)?1.35:.2);if(g.family==='theatre'&&player?.position){const yaw=player.aimYaw??player.yaw??0,pitch=player.aimPitch??player.pitch??0,eye=new THREE.Vector3(player.position.x,player.position.y+1.3,player.position.z),direction=new THREE.Vector3(-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)),normal=new THREE.Vector3(-Math.sin(r.yawNative),0,-Math.cos(r.yawNative)),right=new THREE.Vector3(Math.cos(r.yawNative),0,-Math.sin(r.yawNative)),center=new THREE.Vector3(r.console.x,r.console.y+1.6,r.console.z),denominator=direction.dot(normal);if(Math.abs(denominator)>.04){const travel=THREE.MathUtils.clamp(center.clone().sub(eye).dot(normal)/denominator,.2,8),offset=eye.addScaledVector(direction,travel).sub(center),target=center.clone().addScaledVector(right,THREE.MathUtils.clamp(offset.dot(right),-.85,.85));target.y+=THREE.MathUtils.clamp(offset.y,-.65,.65);const current=core.getWorldPosition(new THREE.Vector3()).lerp(target,1-Math.exp(-Math.max(0,dt)*14));worldPosition(core,current);}}}
   if(warning){warning.visible=!!g.telegraph;if(g.telegraph){worldPosition(warning,{...g.telegraph.position,y:g.telegraph.position.y+.035});pulse(warning,.6+.7*Math.sin(time*12)**2);}}
   const needle=map.get('NEEDLE');if(needle){resetNode(needle);needle.rotation.z=-(-Math.PI*.72+THREE.MathUtils.clamp(g.family==='alloy'?g.temperature:g.family==='recipe'?g.beat:g.pressure,0,1)*Math.PI*1.44);}
   const prism=map.get('PRISM');if(prism){const target=g.orientation*Math.PI/4;prism.rotation.y+=(target-prism.rotation.y)*(1-Math.exp(-Math.max(0,dt)*12));pulse(prism,g.frozenUntil>time?.9:g.wetUntil>time?.5:.15);}
   const hammer=map.get('HAMMER');if(hammer){resetNode(hammer);const a=player?.action,age=a?.indoorGRoomId===g.roomId&&a.indoorOperation==='hammer'?time-a.effectAt:Infinity;if(age>=-.32&&age<.67){let stroke;if(age<0){const t=THREE.MathUtils.clamp((age+.32)/.32,0,1);stroke=t*t*(3-2*t);}else if(age<.1)stroke=1;else{const t=THREE.MathUtils.clamp((age-.1)/.57,0,1);stroke=1-t*t*(3-2*t);}hammer.position.y-=stroke*.65;hammer.rotation.x=-stroke*.75;}}
   for(let i=0;i<3;i++){
    const item=map.get('ITEM_'+i);if(!item)continue;resetNode(item);item.visible=!(g.heldProp?.index===i||g.placedProp?.index===i||g.family==='care'&&g.kind==='care'&&['feed','result','complete'].includes(g.phase));
    if(g.family==='repair')item.rotation.y=(g.orientations[i]??0)*Math.PI*2/3;
    if(g.family==='memory'){
     if(g.phase==='listen'&&g.sequence&&g.playbackIndex>=0&&g.playbackIndex<g.sequence.length){const index=g.sequence[g.playbackIndex],key=g.roomId+':'+g.startedAt+':'+g.playbackIndex;if(index===i&&!cues.has(key)){cues.add(key);note(index,r.console);}}
     if(g.lastNote?.index===i){const key=g.roomId+':pressed:'+g.lastNote.at;if(!cues.has(key)){cues.add(key);note(i,r.console);}}const lit=g.phase==='listen'&&g.sequence?.[g.playbackIndex]===i||g.lastNote?.index===i&&time-g.lastNote.at<.5;item.position.y+=lit?Math.sin(phaseAge*12)*.035:0;pulse(item,lit?1.3:.1);
    }
    if(g.lastIngredient?.index===i){const age=time-g.lastIngredient.at;if(age>=0&&age<.9){item.rotation.z=Math.sin(age/.9*Math.PI)*1.0;item.position.y+=Math.sin(age/.9*Math.PI)*.15;}}
   }
   const carry=map.get('CARRY_TEMPLATE');
   if(carry&&g.heldProp&&player){poseHeld(carry,player,g.heldProp,r);heldNode=carry;heldData=g.heldProp;}
   else if(carry&&g.placedProp){const p=r.fixtures?.output??r.console;carry.visible=true;worldPosition(carry,{x:p.x,y:p.y+g.placedProp.height,z:p.z});carry.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),g.placedProp.yaw-(r.yawNative??0));}
   // A lantern only rises after contact has actually released it.
   if(carry&&g.launchAt&&g.kind==='paper'&&!g.heldProp){const age=time-g.launchAt;if(age>=0&&age<3){carry.visible=true;const p=r.fixtures?.output??r.console;worldPosition(carry,{x:p.x,y:p.y+2-.92*(r.heldPropScale??1)+age*.7,z:p.z});carry.rotation.y=(g.launchYaw??0)-(r.yawNative??0)+age*.35;}}
  }
  remoteActors.clear();const seenRemote=new Set();for(const p of remotePlayers instanceof Map?remotePlayers.values():remotePlayers){const prop=p.indoorGHeld;if(!prop||p.id===player?.id||!p.position||player?.position&&Math.hypot(p.position.x-player.position.x,p.position.y-player.position.y,p.position.z-player.position.z)>50)continue;const r=byId.get(prop.roomId),template=nodes.get(prop.roomId)?.get('CARRY_TEMPLATE');if(!r||!template)continue;seenRemote.add(p.id);remoteActors.set(p.id,p);let entry=remoteHeld.get(p.id);if(!entry||entry.roomId!==prop.roomId){entry?.node.removeFromParent();const node=template.clone(true);node.name='G_REMOTE_HELD_'+p.id;root.add(node);entry={roomId:prop.roomId,node};remoteHeld.set(p.id,entry);}poseHeld(entry.node,p,prop,r);}
  for(const[id,entry]of remoteHeld)if(!seenRemote.has(id)){entry.node.removeFromParent();remoteHeld.delete(id);}
  for(const id of releaseContacts.keys())if(!(id===player?.id?heldData:remoteActors.get(id)?.indoorGHeld))releaseContacts.delete(id);
  root.updateMatrixWorld(true);if(cues.size>200)cues.clear();
 }
 return{root,ready,ensureRegion,update,unlock,getLoadErrors:()=>Object.fromEntries(loadErrors),getInteractions:s=>s?.interactions??[],getHandWorldTargets(playerOrId=localPlayer){const p=typeof playerOrId==='string'?localPlayer?.id===playerOrId?localPlayer:remoteActors.get(playerOrId):playerOrId,prop=p?.id===localPlayer?.id?heldData:p?.indoorGHeld,t=carryTargets(p,prop);if(!t)return null;const casting=p.action?.kind?.startsWith('element-')&&lastTime<p.action.endAt;if(prop.kind==='lantern'||prop.kind==='satchel')return casting?{left:t.center}:{right:t.center};return casting?{left:t.left}:{left:t.left,right:t.right};},getHeldProp(){return heldData?{...heldData,node:heldNode?.name,worldSpace:true}:null;},setMuted(v){muted=!!v;if(gain)gain.gain.value=muted?0:.07;},dispose(){if(disposed)return;disposed=true;for(const entry of remoteHeld.values())entry.node.removeFromParent();remoteHeld.clear();releaseContacts.clear();for(const[n,r]of rest){n.position.copy(r.position);n.quaternion.copy(r.quaternion);n.scale.copy(r.scale);}for(const[o,m]of restore)o.material=m;for(const materials of clonedMaterials.values())for(const m of materials.values())m.dispose();audio?.close().catch(()=>{});}};
}
