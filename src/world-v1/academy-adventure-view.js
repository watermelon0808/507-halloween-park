import * as THREE from 'three';

// Visible machinery, course rings and the warning rune are all cloned from
// the Blender-authored pack. Only each student's private materials and clips
// change; source templates and the rest of the park are never animated.
export async function loadAcademyAdventureView({stage,world}={}) {
 const layout=world?.academyAdventure?.art??world?.['adventure-academy'];
 if(!layout)return null;
 const id=world.academyAdventure?.assetId??'adventure-academy',pack=stage.packs?.get(id)??await stage.load(id),group=pack.scene.clone(true);
 group.name='academy-adventure-playable';group.visible=true;stage.scene.add(group);
 const materials=new Set(),matMap=new Map();
 function ownMaterials(root){root.traverse(n=>{if(!n.isMesh)return;const own=m=>{if(!matMap.has(m)){const copy=m.clone();matMap.set(m,copy);materials.add(copy);}return matMap.get(m);};n.material=Array.isArray(n.material)?n.material.map(own):own(n.material);n.castShadow=true;n.receiveShadow=true;});}
 ownMaterials(group);
 const node=name=>group.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)),rings=[0,1,2].map(i=>node('ACADEMY_FLIGHT_RING_'+i));
 const mixer=new THREE.AnimationMixer(group),actions=new Map(pack.animations.map(c=>[c.name,mixer.clipAction(c)]));
 function hold(name,t){const a=actions.get(name);if(!a)return;a.enabled=true;a.setEffectiveWeight(1);a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.play();a.paused=true;a.time=Math.max(0,Math.min(t,a.getClip().duration));}
 const warning=rings[0].clone(true);warning.name='academy-guardian-warning-rune';warning.visible=false;stage.scene.add(warning);
 // Warning materials must also be private from the real flight ring.
 warning.traverse(n=>{if(!n.isMesh)return;n.material=[n.material].flat().map(m=>{const q=m.clone();materials.add(q);q.transparent=true;q.opacity=.56;q.depthWrite=false;q.emissive?.set(0xf3a347);q.emissiveIntensity=1.4;return q;});if(n.material.length===1)n.material=n.material[0];n.castShadow=false;});
 const idle=actions.get('guardian_guard');idle?.play();let phase='guard',phaseAt=0,current=idle,lastTime=-Infinity,disposed=false;
 function guardianPose(next,time,snapshot,dt){
  const clip=next==='open'?'guardian_guard':'guardian_'+next,action=actions.get(clip)??idle;
  if(next!==phase){phase=next;phaseAt=snapshot?.telegraph?.warningAt??time;action.reset().play();action.setEffectiveWeight(1);action.paused=false;action.setLoop(next==='guard'||next==='open'?THREE.LoopRepeat:THREE.LoopOnce,Infinity);action.clampWhenFinished=true;if(current&&current!==action)current.crossFadeTo(action,.14,false);current=action;}
  if(current){const d=current.getClip().duration;current.time=next==='guard'||next==='open'?(time%Math.max(d,.1)):Math.min(d,Math.max(0,time-phaseAt-dt));}
 }
 function update(dt,time,{challenge,player}={}){
  if(disposed||!Number.isFinite(time)||time<lastTime)return;lastTime=time;dt=Math.max(0,Math.min(.1,dt||0));
  const active=challenge?.regionId==='academy'&&challenge.available,near=!player?.position||Math.hypot(player.position.x+130,player.position.z+690)<190;
  group.visible=near;warning.visible=!!(active&&near&&challenge.telegraph);if(!near)return;
  const steam=active&&challenge.animation?.kind==='academy-steam'?time-challenge.animation.startAt:active&&challenge.stage>0?1.2:0;
  const conduct=active&&challenge.animation?.kind==='academy-conduct'?time-challenge.animation.startAt:active&&challenge.stage>1?1.2:0;
  hold('steam_focus',steam);hold('conduct',conduct);guardianPose(active?challenge.guardian.phase:'guard',time,challenge,dt);mixer.update(dt);
  rings.forEach((r,i)=>r?.traverse(n=>{if(!n.isMesh)return;for(const m of[n.material].flat())if(m.emissive&&m.emissive.getHex()!==0)m.emissiveIntensity=active&&challenge.rings[i]?.active?1.9:active&&challenge.rings[i]?.completed?.35:.7;}));
  if(warning.visible){const a=challenge.telegraph,n=challenge.rings[0].normal;warning.quaternion.setFromUnitVectors(new THREE.Vector3(n.x,n.y,n.z).normalize(),new THREE.Vector3(0,1,0));warning.position.set(a.position.x,a.position.y+.045,a.position.z);warning.scale.setScalar(a.radius/2.62);const u=THREE.MathUtils.clamp((time-a.warningAt)/(a.impactAt-a.warningAt),0,1);warning.traverse(o=>{if(o.isMesh)for(const m of[o.material].flat())m.opacity=.28+.38*u;});}
  group.updateMatrixWorld(true);
 }
 return{group,warning,mixer,update,getInteraction:()=>null,dispose(){if(disposed)return;disposed=true;mixer.stopAllAction();mixer.uncacheRoot(group);group.removeFromParent();warning.removeFromParent();for(const m of materials)m.dispose();}};
}
