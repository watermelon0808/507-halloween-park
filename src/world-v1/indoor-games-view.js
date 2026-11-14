import * as THREE from 'three';

// The pack is installed once as static, world-positioned architecture. Its
// Blender-authored pivots remain intact; this controller moves only mechanisms.
export async function loadIndoorGamesView({stage,world,onNote}={}){
 const definition=world?.indoorGames;if(!definition)return null;const id=definition.assetId??'indoor-games-f',pack=stage.packs?.get(id)??await stage.load(id),root=pack.scene;
 if(!root.parent)stage.scene.add(root);root.visible=true;
 const node=name=>root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)),materials=new Set(),restore=[],nodes=new Map(),rest=new Map();
 for(const r of definition.rooms??definition.art?.rooms??[]){const group=node('INDOOR_'+r.id.toUpperCase()+'_CONSOLE');if(group){const map=new Map();group.traverse(n=>{if(!n.isMesh)return;const original=n.material,copy=m=>{if(!map.has(m)){const q=m.clone();map.set(m,q);materials.add(q);}return map.get(m);};restore.push({n,original});n.material=Array.isArray(original)?original.map(copy):copy(original);});nodes.set(r.id,group);}}
 const pivots=['INDOOR_SKY_VANE','INDOOR_UNDERGROUND_NEEDLE','INDOOR_ACADEMY_PRISM','INDOOR_OCEAN_SHELL_0','INDOOR_OCEAN_SHELL_1','INDOOR_OCEAN_SHELL_2','INDOOR_ANIME_WARNING'];for(const key of pivots){const n=node(key);if(n)rest.set(key,{position:n.position.clone(),quaternion:n.quaternion.clone()});}
 const warning=node('INDOOR_ANIME_WARNING');if(warning)warning.visible=false;
 let disposed=false,context=null,master=null,muted=false,lastTime=-Infinity;const cues=new Map(),previous=new Map(),pulse=new Map();
 async function unlock(){try{const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)return false;if(!context){context=new Audio();master=context.createGain();master.gain.value=muted?0:.07;master.connect(context.destination);}await context.resume();return context.state==='running';}catch{return false;}}
 function note(index,position){onNote?.(index,position);if(!context||context.state!=='running'||muted)return;const time=context.currentTime,o=context.createOscillator(),gain=context.createGain();o.type='sine';o.frequency.value=[261.63,329.63,392][index];gain.gain.setValueAtTime(.0001,time);gain.gain.exponentialRampToValueAtTime(.7,time+.015);gain.gain.exponentialRampToValueAtTime(.0001,time+.55);o.connect(gain).connect(master);o.start(time);o.stop(time+.56);o.onended=()=>{o.disconnect();gain.disconnect();};}
 function update(dt,time,{indoor,player}={}){
  if(disposed||!Number.isFinite(time)||time<lastTime)return;lastTime=time;const snapshot=indoor??player?.indoorGames??player?.indoor;if(!snapshot)return;
  if(warning)warning.visible=false;
  for(const g of snapshot.games??[]){const group=nodes.get(g.roomId);if(!group)continue;const room=(definition.rooms??definition.art?.rooms??[]).find(r=>r.id===g.roomId),near=!player?.position||Math.hypot(player.position.x-room.room.x,player.position.z-room.room.z)<35;
   if(!near)continue;group.traverse(n=>{if(!n.isMesh)return;for(const m of[n.material].flat())if(m.emissive?.getHex())m.emissiveIntensity=g.phase==='complete'?.95:g.phase==='rest'?.25:.7;});
   if(g.kind==='wind'){const vane=node('INDOOR_SKY_VANE');if(vane&&g.wind)vane.rotation.y=g.wind.heading;}
   if(g.kind==='pressure'){const needle=node('INDOOR_UNDERGROUND_NEEDLE');if(needle)needle.rotation.z=-(-Math.PI*.75+THREE.MathUtils.clamp(g.pressure,0,1)*Math.PI*1.5);}
   if(g.kind==='prism'){const prism=node('INDOOR_ACADEMY_PRISM');if(prism){const target=g.orientation*Math.PI/4;prism.rotation.y+=(target-prism.rotation.y)*(1-Math.exp(-Math.max(0,dt)*12));prism.traverse(n=>{if(n.isMesh)for(const m of[n.material].flat())m.emissiveIntensity=g.phase==='melting'?1.8:g.frozenUntil>time?1.2:.7;});}}
   if(g.kind==='shell'){
    if(g.phase==='listen'){const elapsed=time-g.startedAt;for(let i=0;i<3;i++){const key=g.startedAt+':'+i;if(elapsed>=[.5,1.4,2.3][i]&&elapsed<[.5,1.4,2.3][i]+.25&&cues.get(key)!==true){cues.set(key,true);const index=[0,2,1][i];pulse.set(index,time);note(index,room.console);}}}
    const old=previous.get(g.roomId);if(g.phase==='perform'||g.phase==='finishing'||g.phase==='complete')if(old?.startedAt===g.startedAt&&g.noteIndex>old.noteIndex){const index=[0,2,1][g.noteIndex-1];pulse.set(index,time);note(index,room.console);}
    for(let i=0;i<3;i++){const shell=node('INDOOR_OCEAN_SHELL_'+i),age=time-(pulse.get(i)??-Infinity),baseline=rest.get('INDOOR_OCEAN_SHELL_'+i);if(shell&&baseline){const weight=age>=0&&age<.45?Math.sin(age/.45*Math.PI):0;shell.position.y=baseline.position.y-weight*.06;shell.rotation.x=weight*.045;shell.traverse(n=>{if(n.isMesh)for(const m of[n.material].flat())if(m.emissive?.getHex())m.emissiveIntensity=.7+weight*1.5;});}}
   }
   if(g.telegraph&&warning){warning.visible=true;const p=g.telegraph.position,worldPoint=new THREE.Vector3(p.x,p.y+.035,p.z);warning.parent.updateMatrixWorld(true);warning.position.copy(warning.parent.worldToLocal(worldPoint));warning.traverse(n=>{if(n.isMesh)for(const m of[n.material].flat())if(m.emissive)m.emissiveIntensity=1+.5*Math.sin(time*9)**2;});}
   previous.set(g.roomId,{startedAt:g.startedAt,noteIndex:g.noteIndex});
  }
  root.updateMatrixWorld(true);
 }
 return{root,update,unlock,setMuted(value){muted=!!value;if(master)master.gain.value=muted?0:.07;},getInteractions:s=>s?.interactions??[],dispose(){if(disposed)return;disposed=true;if(warning)warning.visible=false;for(const[key,v]of rest){const n=node(key);if(n){n.position.copy(v.position);n.quaternion.copy(v.quaternion);}}for(const{n,original}of restore)n.material=original;for(const m of materials)m.dispose();context?.close().catch(()=>{});}};
}
