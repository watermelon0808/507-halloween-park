import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';

const ROLES=['idle','walk','greet','parade'];
const REGIONS={common:'公共园区',sky:'坠月天域',ocean:'沉冠海国',underground:'灰烬深城',forest:'噬影密林',academy:'黑月学院',ancient:'灯尽古都',anime:'结界之都'};
const CLIP_NAMES={idle:'待机',walk:'行走 / 游动',greet:'招呼',parade:'巡游'};

export function measureReviewActor(actor){
 actor.updateWorldMatrix(true,true);let meshes=0;actor.traverse(n=>{if(n.isMesh){meshes++;if(n.isSkinnedMesh)n.skeleton.update();}});
 const bounds=new THREE.Box3().setFromObject(actor,true),size=bounds.getSize(new THREE.Vector3());
 if(!meshes||bounds.isEmpty()||![...bounds.min,...bounds.max].every(Number.isFinite)||size.length()<.01)throw new Error('角色没有可审阅的实体网格');
 return{bounds,size,meshes};
}
export function cloneReviewCharacter(gltf,definition){
 const art=definition.art??definition,template=gltf.scene.getObjectByName(art.characterRoot);
 if(!template)throw new Error('角色根节点缺失：'+definition.id);
 template.updateWorldMatrix(true,true);const actor=cloneSkeleton(template);
 // Preserve the authored world transform and handedness, even when a pack
 // has a transformed ancestor. Framing only translates a separate stage.
 actor.matrix.copy(template.matrixWorld);actor.matrix.decompose(actor.position,actor.quaternion,actor.scale);actor.visible=true;
 const clips={};for(const role of ROLES){const name=art.clips?.[role]??definition.clips?.[role],clip=gltf.animations.find(c=>c.name===name);if(!clip?.tracks?.length)throw new Error('原生动作缺失：'+role+' / '+definition.id);for(const t of clip.tracks){const target=THREE.PropertyBinding.parseTrackName(t.name).nodeName;if(target&&target!==actor.name&&!actor.getObjectByName(target))throw new Error('动作骨架不在独立角色中：'+target);}clips[role]=clip;}
 actor.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;if(n.isSkinnedMesh){n.frustumCulled=false;for(const bone of n.skeleton.bones)if(!actor.getObjectById(bone.id))throw new Error('骨架克隆缺少角色内的骨骼：'+n.name);}}});
 return{actor,clips,...measureReviewActor(actor)};
}
export function frameReviewCamera(camera,controls,bounds,aspect){
 const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),radius=Math.max(.1,size.length()*.5),halfFov=THREE.MathUtils.degToRad(camera.fov*.5),view=new THREE.Vector3(...(size.z>size.x*2&&size.z>size.y*2?[1,.22,-.55]:[.28,.12,-1])).normalize(),right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),view).normalize(),up=new THREE.Vector3().crossVectors(view,right),tanY=Math.tan(halfFov),tanX=tanY*aspect;let distance=.2;
 // Fit the actual box in this view's horizontal and vertical frusta. A sphere
 // fit wasted most of a wide viewport for a long dragon or a small animal.
 for(const x of[bounds.min.x,bounds.max.x])for(const y of[bounds.min.y,bounds.max.y])for(const z of[bounds.min.z,bounds.max.z]){const p=new THREE.Vector3(x,y,z).sub(center);distance=Math.max(distance,p.dot(view)+1.16*Math.max(Math.abs(p.dot(right))/tanX,Math.abs(p.dot(up))/tanY)+radius*.025);}
 controls.target.copy(center);camera.position.copy(center).addScaledVector(view,distance);camera.near=Math.max(.005,radius/150);camera.far=Math.max(100,distance+radius*20);camera.updateProjectionMatrix();controls.minDistance=radius*.45;controls.maxDistance=Math.max(distance*6,radius*8);controls.update();
 return{size,center,radius,distance};
}
export function transitionReviewAction(mixer,previous,clip,{loop=true,restart=false,fade=.18}={}){
 const next=mixer.clipAction(clip);
 if(previous===next&&restart)next.reset();
 else if(previous!==next){next.reset();if(previous)next.crossFadeFrom(previous,fade,false);}
 next.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,Infinity);next.clampWhenFinished=true;next.enabled=true;next.play();return next;
}
export function disposeReviewActor(actor){
 // SkeletonUtils creates private Skeleton instances. Mesh geometry, source
 // materials and textures remain owned by the reusable asset pack cache.
 const skeletons=new Set();actor?.traverse(n=>{if(n.isSkinnedMesh)skeletons.add(n.skeleton);});for(const skeleton of skeletons)skeleton.dispose();actor?.removeFromParent();
}
function disposePack(gltf){const geometries=new Set(),materials=new Set(),textures=new Set();gltf.scene.traverse(n=>{if(n.geometry)geometries.add(n.geometry);for(const m of n.material?[n.material].flat():[]){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures){t.dispose();t.source?.data?.close?.();}}

async function boot(){
 const $=s=>document.querySelector(s),canvas=$('#cast-canvas'),viewport=$('#viewport'),panel=$('#load-panel'),message=$('#load-message'),progress=$('#load-progress'),retry=$('#retry'),query=new URL(location.href),reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
 let renderer;try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});}catch(e){message.textContent='无法建立 WebGL 画面。请启用浏览器硬件加速后刷新此页。';panel.classList.add('error');progress.hidden=true;retry.hidden=false;retry.onclick=()=>location.reload();return;}
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(42,1,.01,200),controls=new OrbitControls(camera,canvas);controls.enableDamping=!reduced;controls.dampingFactor=.09;
 const sky=new THREE.HemisphereLight('#e7edf2','#716d64',2),key=new THREE.DirectionalLight('#fff1dc',3.2),fill=new THREE.DirectionalLight('#d5e2ee',1.1),rim=new THREE.DirectionalLight('#e9eef3',1.3);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.00015;key.shadow.normalBias=.025;key.shadow.radius=4;scene.add(sky,key,key.target,fill,fill.target,rim,rim.target);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({color:'#8b9298',roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;ground.position.y=-.007;scene.add(ground);
 const display=new THREE.Group();scene.add(display);const loader=new GLTFLoader(),cache=new Map();let world,definitions=[],filtered=[],selected=null,current=null,mixer=null,action=null,role=ROLES.includes(query.searchParams.get('clip'))?query.searchParams.get('clip'):'idle',playing=!reduced,light=query.searchParams.get('light')==='night'?'night':'day',serial=0,activeAsset=null,disposed=false,frameHandle=0,last=performance.now(),lastLabel=0;
 function loading(text,error=false){panel.hidden=false;panel.classList.toggle('error',error);message.textContent=text;progress.hidden=error;progress.removeAttribute('value');retry.hidden=!error;viewport.setAttribute('aria-busy',String(!error));}
 function buttons(enabled){for(const b of document.querySelectorAll('[data-clip],#play-pause,#restart,#frame'))b.disabled=!enabled;}
 function lightScene(){scene.background=new THREE.Color(light==='night'?'#303b4b':'#8a939a');sky.intensity=light==='night'?.9:2;key.intensity=light==='night'?2:3.2;key.color.set(light==='night'?'#ccd8ed':'#fff1dc');fill.intensity=light==='night'?.7:1.1;rim.intensity=light==='night'?1.5:1.3;ground.material.color.set(light==='night'?'#515d70':'#8b9298');for(const b of document.querySelectorAll('[data-light]'))b.setAttribute('aria-pressed',String(b.dataset.light===light));}
 function resize(){const w=viewport.clientWidth,h=viewport.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/Math.max(h,1);camera.updateProjectionMatrix();}const observer=new ResizeObserver(resize);observer.observe(viewport);resize();lightScene();
 function trimCache(){for(const [id,p]of cache){if(cache.size<=4)break;if(id===activeAsset||!p.gltf)continue;cache.delete(id);disposePack(p.gltf);}}
 function loadAsset(id,request){if(cache.has(id)){const p=cache.get(id);cache.delete(id);cache.set(id,p);return p.promise;}const info=world.assets.find(a=>a.id===id);if(!info)throw new Error('清单未登记模型文件：'+id);const entry={gltf:null,promise:null};entry.promise=loader.loadAsync(info.url,e=>{if(request!==serial)return;progress.value=e.total?Math.min(.98,e.loaded/e.total):info.bytes?Math.min(.95,e.loaded/info.bytes):.15;message.textContent='正在加载模型 '+(e.loaded/1048576).toFixed(1)+' MB';}).then(gltf=>{entry.gltf=gltf;trimCache();return gltf;}).catch(e=>{cache.delete(id);throw e;});cache.set(id,entry);return entry.promise;}
 function clearActor(){if(mixer&&current){mixer.stopAllAction();mixer.uncacheRoot(current.actor);}if(current)disposeReviewActor(current.actor);current=mixer=action=null;}
 function updateURL(){const u=new URL(location.href);if(selected)u.searchParams.set('character',selected.id);u.searchParams.set('clip',role);u.searchParams.set('light',light);history.replaceState(null,'',u);}
 function playClip(next,restart=false){if(!current)return;role=next;const clip=current.clips[role];if(!clip)return;action=transitionReviewAction(mixer,action,clip,{loop:role!=='greet',restart});mixer.timeScale=playing?1:0;for(const b of document.querySelectorAll('[data-clip]'))b.setAttribute('aria-pressed',String(b.dataset.clip===role));$('#play-pause').textContent=playing?'暂停':'播放';updateURL();}
 function frame(){if(!current)return;const measured=measureReviewActor(display),f=frameReviewCamera(camera,controls,measured.bounds,camera.aspect),extent=Math.max(f.size.x,f.size.z,f.size.y,1);ground.scale.set(extent*12,extent*12,1);for(const lamp of[key,fill,rim])lamp.target.position.copy(f.center);key.position.copy(f.center).add(new THREE.Vector3(-1.4,2.4,-1.7).multiplyScalar(extent));fill.position.copy(f.center).add(new THREE.Vector3(1.8,1.1,-.3).multiplyScalar(extent));rim.position.copy(f.center).add(new THREE.Vector3(.2,1.7,1.8).multiplyScalar(extent));const c=key.shadow.camera;Object.assign(c,{left:-extent*1.2,right:extent*1.2,top:extent*1.2,bottom:-extent*1.2,near:.05,far:extent*8});c.updateProjectionMatrix();}
 function renderList(){const search=$('#cast-search').value.trim().toLocaleLowerCase(),region=$('#cast-region').value;filtered=definitions.filter(d=>(!region||(d.regionId??d.region)===region)&&(!search||[d.name,d.source,d.id].join(' ').toLocaleLowerCase().includes(search)));const list=$('#cast-list');list.replaceChildren();for(const d of filtered){const b=document.createElement('button'),name=document.createElement('strong'),source=document.createElement('span');name.textContent=d.name;source.textContent=d.source||'暮光乐园';b.append(name,source);b.setAttribute('aria-current',String(d.id===selected?.id));b.onclick=()=>select(d);list.append(b);}if(!filtered.length){const p=document.createElement('p');p.className='empty-list';p.textContent='没有匹配的角色。可以清空搜索或切换园区。';list.append(p);}$('#list-count').textContent=filtered.length+' / '+definitions.length+' 位角色';$('#previous').disabled=$('#next').disabled=filtered.length<2;}
 async function select(def){selected=def;const request=++serial;activeAsset=def.assetId;clearActor();buttons(false);loading('正在准备 '+def.name+' 的真实模型…');$('#character-name').textContent=def.name;$('#character-origin').textContent=(def.source?'《'+def.source+'》　':'')+(REGIONS[def.regionId??def.region]??'园区嘉宾');$('#character-count').textContent=(definitions.indexOf(def)+1)+' / '+definitions.length;$('#character-features').textContent=(def.matchingFeatures??def.art?.matchingFeatures??[]).join('；');$('#source-work').textContent='原作 / 作品：'+(def.source||'暮光乐园');$('#source-file').textContent='Blender 来源：'+(def.art?.source??'清单中未附源文件路径');renderList();updateURL();
  try{const pack=await loadAsset(def.assetId,request);if(request!==serial||disposed)return;current=cloneReviewCharacter(pack,def);display.position.set(0,0,0);display.add(current.actor);mixer=new THREE.AnimationMixer(current.actor);action=transitionReviewAction(mixer,null,current.clips.idle);mixer.setTime(0);current.actor.updateWorldMatrix(true,true);const measured=measureReviewActor(current.actor),center=measured.bounds.getCenter(new THREE.Vector3());display.position.set(-center.x,-measured.bounds.min.y,-center.z);frame();buttons(true);playClip(role,true);panel.hidden=true;viewport.setAttribute('aria-busy','false');trimCache();}
  catch(e){if(request!==serial||disposed)return;clearActor();buttons(false);loading('模型未能载入：'+e.message,true);console.error('Cast review load failed',def.id,e);}
 }
 function step(direction){if(!filtered.length)return;const i=filtered.findIndex(d=>d.id===selected?.id);select(filtered[(Math.max(i,0)+direction+filtered.length)%filtered.length]);}
 $('#cast-search').addEventListener('input',renderList);$('#cast-region').addEventListener('change',renderList);$('#previous').onclick=()=>step(-1);$('#next').onclick=()=>step(1);$('#frame').onclick=frame;$('#restart').onclick=()=>{playing=true;playClip(role,true);};$('#play-pause').onclick=()=>{playing=!playing;if(mixer)mixer.timeScale=playing?1:0;$('#play-pause').textContent=playing?'暂停':'播放';};for(const b of document.querySelectorAll('[data-clip]'))b.onclick=()=>{playing=true;playClip(b.dataset.clip,true);};for(const b of document.querySelectorAll('[data-light]'))b.onclick=()=>{light=b.dataset.light;lightScene();updateURL();};retry.onclick=()=>selected?select(selected):location.reload();
 document.addEventListener('keydown',e=>{if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1);}if(e.key.toLowerCase()==='f')frame();});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();loading('三维画面连接已中断，请重新加载审阅页。',true);retry.onclick=()=>location.reload();});
 function tick(now){if(disposed)return;frameHandle=requestAnimationFrame(tick);const dt=Math.min(.05,(now-last)/1000);last=now;if(document.hidden)return;if(mixer)mixer.update(dt);controls.update();renderer.render(scene,camera);if(action&&now-lastLabel>150){lastLabel=now;$('#clip-time').textContent=CLIP_NAMES[role]+'　'+action.time.toFixed(1)+' / '+action.getClip().duration.toFixed(1)+' 秒';}}frameHandle=requestAnimationFrame(tick);
 addEventListener('pagehide',()=>{disposed=true;serial++;cancelAnimationFrame(frameHandle);clearActor();observer.disconnect();controls.dispose();for(const p of cache.values())if(p.gltf)disposePack(p.gltf);cache.clear();ground.geometry.dispose();ground.material.dispose();renderer.dispose();},{once:true});
 try{const response=await fetch('/api/world',{cache:'no-store'});if(!response.ok)throw new Error('HTTP '+response.status);const data=await response.json();world=data.world??data;definitions=world.paradeCast?.characters??[];if(!definitions.length)throw new Error('服务端尚未提供角色清单');for(const region of Object.keys(REGIONS)){if(!definitions.some(d=>(d.regionId??d.region)===region))continue;const option=document.createElement('option');option.value=region;option.textContent=REGIONS[region];$('#cast-region').append(option);}const initial=definitions.find(d=>d.id===query.searchParams.get('character'))??definitions[0];await select(initial);}
 catch(e){loading('角色清单未能载入：'+e.message+'。请确认乐园服务正在运行。',true);}
}
if(typeof document!=='undefined')boot().catch(e=>{const p=document.querySelector('#load-message');if(p)p.textContent='审阅页未能启动：'+e.message;console.error(e);});
