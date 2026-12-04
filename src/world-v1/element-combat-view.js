import * as THREE from'three';
import { createLightningView } from './lightning-view.js';
import { projectileFragment } from './projectile-shading.js';
import { createElementTrails } from './element-trails.js';
import { createFireView } from './element-fire-view.js';

const projectileVertex=`
 varying vec3 vLocal,vNormal,vView;
 #include <fog_pars_vertex>
 void main(){vLocal=position;vNormal=normalize(normalMatrix*normal);vec4 mvPosition=modelViewMatrix*vec4(position,1.);vView=-mvPosition.xyz;gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
 }`;
// Water, ice and shadow keep their authored GLB carriers.
export async function loadElementCombatView({stage,world,getCastOrigin,reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches}={}){
 const layout=world?.elementProjectiles;if(!layout)return null;
 const pack=await stage.load('element-projectiles'),group=new THREE.Group();group.name='authoritative-element-projectiles';stage.scene.add(group);
 const templates=new Map(),live=new Map(),active=new Set(),privateMaterials=new Set(),materials=new Map(),projectileTime={value:0},launchOffsets=new WeakMap();
 for(const kind of['water','ice','shadow']){const n=pack.scene.getObjectByName(layout.templates[kind]);if(!n)throw Error('缺少元素模型：'+kind);templates.set(kind,n);}
 const fire=createFireView({stage,getCastOrigin});group.add(...fire.meshes);
 fire.setReducedMotion(reducedMotion);
 for(const [kind,template] of templates)template.traverse(node=>{
   if(!node.isMesh)return;
   for(const source of [node.material].flat()){
     if(materials.has(source))continue;
     const detail=/_(foam|edge|orbit)$/.test(source.name);
     const material=new THREE.ShaderMaterial({name:source.name,defines:{[kind.toUpperCase()]:1},
       vertexShader:projectileVertex,fragmentShader:projectileFragment,
       uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:projectileTime,
         uDetail:{value:detail?1:0}},
       transparent:true,depthWrite:false,fog:true,toneMapped:true});
     materials.set(source,material);privateMaterials.add(material);
   }
 });
 const shade=node=>node.traverse(n=>{if(n.isMesh)n.material=Array.isArray(n.material)?n.material.map(m=>materials.get(m)??m):materials.get(n.material)??n.material;});
 const lightning=createLightningView({getCastOrigin,reducedMotion});group.add(lightning.mesh);
 const sweptTrails=createElementTrails();group.add(sweptTrails.mesh);
 if(stage.compileAsync){const warm=new THREE.Group();for(const template of templates.values()){const copy=template.clone(true);shade(copy);warm.add(copy);}for(const effect of [lightning.mesh,sweptTrails.mesh,...fire.meshes]){const node=effect.clone(false);node.visible=true;warm.add(node);}try{await stage.compileAsync(warm,stage.camera,stage.scene);}catch(error){group.removeFromParent();lightning.dispose();sweptTrails.dispose();fire.dispose();for(const material of privateMaterials)material.dispose();throw error;}}
 const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#ffffffff');g.addColorStop(.15,'#fffffff2');g.addColorStop(.45,'#ffffff55');g.addColorStop(1,'#ffffff00');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);const sprite=new THREE.CanvasTexture(c);
 const max=2048,positions=new Float32Array(max*3),colors=new Float32Array(max*3),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));const material=new THREE.PointsMaterial({map:sprite,size:.34,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:true});const trail=new THREE.Points(geometry,material);trail.name='projectile-flight-trail';trail.frustumCulled=false;group.add(trail);
 const cloudGeom=new THREE.BufferGeometry(),cloudPos=new Float32Array(512*3),cloudCol=new Float32Array(512*3);cloudGeom.setAttribute('position',new THREE.BufferAttribute(cloudPos,3));cloudGeom.setAttribute('color',new THREE.BufferAttribute(cloudCol,3));const cloudMat=new THREE.PointsMaterial({map:sprite,size:1.4,vertexColors:true,transparent:true,opacity:.48,depthWrite:false,fog:true});const clouds=new THREE.Points(cloudGeom,cloudMat);clouds.frustumCulled=false;group.add(clouds);
 const palette={water:new THREE.Color(.1,.8,1.4),ice:new THREE.Color(.4,1.1,1.6),shadow:new THREE.Color(.8,.1,1.8)},forward=new THREE.Vector3(0,0,-1),v=new THREE.Vector3();let lastCount=0;
 const hash=(id)=>{let n=0;for(const c of id)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;return n%997;};
 const basisX=new THREE.Vector3(),basisY=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),right=new THREE.Vector3(1,0,0),socket=new THREE.Vector3();
 let animationEpoch;
 function update(time,state){
  projectileTime.value=time-(animationEpoch??=time);
  fire.update(time,state?.projectiles);
  active.clear();let count=0,cloudCount=0;
  sweptTrails.begin();
  for(const p of state?.projectiles||[]){if(p.element==='fire'||p.endAt<=time||p.startAt>time)continue;active.add(p.id);let node=live.get(p.id);if(!node){node=templates.get(p.element)?.clone(true);if(!node)continue;node.traverse(n=>{if(n.isMesh){n.castShadow=false;n.receiveShadow=false;}});shade(node);const palm=p.origin&&getCastOrigin?.(p.actionId,socket);if(palm&&socket.distanceTo(p.origin)<3)launchOffsets.set(node,socket.clone().sub(p.origin));group.add(node);live.set(p.id,node);}
   const dt=THREE.MathUtils.clamp(time-p.updatedAt,0,.12);node.position.set(p.position.x+p.direction.x*p.speed*dt,p.position.y+p.direction.y*p.speed*dt,p.position.z+p.direction.z*p.speed*dt);v.set(p.direction.x,p.direction.y,p.direction.z);node.quaternion.setFromUnitVectors(forward,v);const seed=hash(p.id),pulse=1+.07*Math.sin(time*17+seed);
   const travelled=p.origin?Math.max(0,(node.position.x-p.origin.x)*v.x+(node.position.y-p.origin.y)*v.y+(node.position.z-p.origin.z)*v.z):Math.max(0,time-(p.startAt??time))*p.speed;
   const formation=THREE.MathUtils.lerp(.12,1,THREE.MathUtils.smoothstep(travelled,0,p.element==='water'?2.6:2.4)),modelScale=pulse*formation,trailLength=Math.max(0,travelled-1.5);
   node.scale.setScalar(modelScale);
   const offset=launchOffsets.get(node);if(offset)node.position.addScaledVector(offset,1-THREE.MathUtils.smoothstep(travelled,0,1.8));
   sweptTrails.add(p.element,node.position,v,travelled,seed,stage.camera?.position);
   const color=palette[p.element],n=reducedMotion?12:26;
   basisX.crossVectors(v,Math.abs(v.y)<.95?up:right).normalize();basisY.crossVectors(v,basisX);
   for(let j=0;j<n&&count<max;j++){
     const q=j/n,shadow=p.element==='shadow',water=p.element==='water',ice=p.element==='ice';
     const back=q*(shadow?1.85:water?1.35:ice?1.05:1.5);if(trailLength<.02||back>trailLength)continue;
     const angle=shadow?q*9+seed+time*4:j*2.4+seed+time*(ice?1:4),r=shadow?.20*(1-q)+.03:ice?.03+.04*q:.03+q*.18;
     const ax=Math.cos(angle)*r,ay=Math.sin(angle)*r,lift=water?-.22*q*q:0;
     const px=node.position.x-v.x*back+basisX.x*ax+basisY.x*ay,py=node.position.y-v.y*back+basisX.y*ax+basisY.y*ay+lift,pz=node.position.z-v.z*back+basisX.z*ax+basisY.z*ay;
     const eye=stage.camera?.position;if(eye&&(px-eye.x)**2+(py-eye.y)**2+(pz-eye.z)**2<1)continue;
     const i=count++*3,fade=(1-q)*(reducedMotion?.6:1);
     positions[i]=px;positions[i+1]=py;positions[i+2]=pz;colors[i]=color.r*fade;colors[i+1]=color.g*fade;colors[i+2]=color.b*fade;
   }
  }
  for(const[id,node]of live)if(!active.has(id)){node.removeFromParent();live.delete(id);}
  sweptTrails.finish(projectileTime.value,reducedMotion);
  lightning.update(time,state?.flashes);
  for(const r of state?.reactions||[]){const age=time-r.startAt,life=r.endAt-r.startAt;if(age<0||age>life)continue;const seed=hash(r.id),steam=r.type==='steam'||r.type==='melt',n=steam?28:18;for(let i=0;i<n;i++){const angle=i*2.39996+seed,q=(i+.5)/n,spread=steam?(.3+age*.85)*Math.sqrt(q):.2+age*2.3;v.set(r.position.x+Math.cos(angle)*spread,r.position.y+(steam?age*.85+Math.sin(angle*2)*spread*.35:Math.sin(angle)*spread),r.position.z+Math.sin(angle)*spread);if(steam&&cloudCount<512){cloudPos.set(v.toArray(),cloudCount*3);const fade=(1-age/life)*(.3+.4*q);cloudCol.set([fade*.75,fade*.87,fade],cloudCount++*3);}else if(count<max){positions.set(v.toArray(),count*3);const fade=(1-age/life)*1.6;colors.set(r.type==='conduct'?[fade*.5,fade*.8,fade]:[fade*.5,fade,fade],count++*3);}}}
  geometry.setDrawRange(0,count);geometry.attributes.position.needsUpdate=geometry.attributes.color.needsUpdate=true;cloudGeom.setDrawRange(0,cloudCount);cloudGeom.attributes.position.needsUpdate=cloudGeom.attributes.color.needsUpdate=true;lastCount=count;
 }
 function reset(){
  for(const node of live.values())node.removeFromParent();
  live.clear();active.clear();animationEpoch=undefined;
  fire.reset();update(0);
 }
 return {update,reset,impact:fire.impact,setReducedMotion(enabled){
  reducedMotion=!!enabled;lightning.setReducedMotion(enabled);fire.setReducedMotion(enabled);
 },stats(){
  const flame=fire.stats();
  return {...flame,activeProjectiles:live.size+flame.fireProjectiles,trailParticles:lastCount,
   sweptTrails:sweptTrails.mesh.geometry.instanceCount,lightningSegments:lightning.mesh.geometry.instanceCount,capacity:max,geometrySource:layout.source};
 },dispose(){
  group.removeFromParent();geometry.dispose();material.dispose();cloudGeom.dispose();cloudMat.dispose();
  lightning.dispose();sweptTrails.dispose();fire.dispose();sprite.dispose();
  for(const m of privateMaterials)m.dispose();live.clear();
 }};
}
