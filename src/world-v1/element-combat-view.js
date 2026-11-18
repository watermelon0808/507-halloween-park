import * as THREE from'three';

const fireVertex=`
 varying vec3 vLocal,vNormal,vView;
 #include <fog_pars_vertex>
 void main(){vLocal=position;vNormal=normalize(normalMatrix*normal);vec4 mvPosition=modelViewMatrix*vec4(position,1.);vView=-mvPosition.xyz;gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
 }`;
const fireFragment=`
 uniform float uTime,uTail;varying vec3 vLocal,vNormal,vView;
 #include <fog_pars_fragment>
 float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
 void main(){vec3 p=vLocal*17.+vec3(0.,-uTime*2.7,uTime*4.);float n=noise(p)+.25*noise(p*2.1-vec3(0.,uTime*3.,0.));float hot=smoothstep(.2,.95,n),face=abs(dot(normalize(vNormal),normalize(vView)));
  vec3 color=mix(vec3(.48,.009,.001),vec3(1.9,.42,.012),hot);float alpha=smoothstep(.015,.38,face)*(.22+.64*hot)*(1.-uTail*.28)*smoothstep(.45,1.3,vView.z);if(alpha<.015)discard;gl_FragColor=vec4(color,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 #include <fog_fragment>
 }`;

// All solid projectile silhouettes are Blender templates. The soft trail,
// steam and lightning are bounded engine particles, never terrain/prop models.
export async function loadElementCombatView({stage,world}={}){
 const layout=world?.elementProjectiles;if(!layout)return null;
 const pack=await stage.load('element-projectiles'),group=new THREE.Group();group.name='authoritative-element-projectiles';stage.scene.add(group);
 const templates=new Map(),live=new Map(),privateMaterials=new Set(),fireTails=new WeakMap(),fireMaterials=new Map(),fireTime={value:0};
 for(const kind of['fire','water','ice','shadow']){const n=pack.scene.getObjectByName(layout.templates[kind]);if(!n)throw Error('缺少元素模型：'+kind);templates.set(kind,n);}
 let fireTailTemplate;templates.get('fire').traverse(n=>{if(n.isMesh&&[n.material].flat().some(m=>m.name==='ELEMENT_F_ember_filigree'))fireTailTemplate=n;});
 if(!fireTailTemplate)throw Error('火球模型缺少尾焰');
 fireTailTemplate.geometry.computeBoundingBox();const fireTailReach=fireTailTemplate.geometry.boundingBox.max.z*fireTailTemplate.scale.z;
 if(!(fireTailReach>0))throw Error('火球尾焰方向无效');
 // Keep the authored surfaces/UVs. Shared animated fire shading replaces the
 // opaque glowing plastic appearance without editing the GLB's materials.
 templates.get('fire').traverse(n=>{if(!n.isMesh)return;for(const original of[n.material].flat()){if(fireMaterials.has(original))continue;const material=new THREE.ShaderMaterial({name:original.name,vertexShader:fireVertex,fragmentShader:fireFragment,uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:fireTime,uTail:{value:original.name==='ELEMENT_F_ember_filigree'?1:0}},transparent:true,depthWrite:false,fog:true,toneMapped:true});fireMaterials.set(original,material);privateMaterials.add(material);}});
 const shadeFire=node=>node.traverse(n=>{if(n.isMesh)n.material=Array.isArray(n.material)?n.material.map(m=>fireMaterials.get(m)??m):fireMaterials.get(n.material)??n.material;});
 if(stage.compileAsync){const warm=templates.get('fire').clone(true);shadeFire(warm);try{await stage.compileAsync(warm,stage.camera,stage.scene);}catch(error){group.removeFromParent();for(const material of privateMaterials)material.dispose();throw error;}}
 const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'#ffffffff');g.addColorStop(.15,'#fffffff2');g.addColorStop(.45,'#ffffff55');g.addColorStop(1,'#ffffff00');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);const sprite=new THREE.CanvasTexture(c);
 const max=2048,positions=new Float32Array(max*3),colors=new Float32Array(max*3),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));const material=new THREE.PointsMaterial({map:sprite,size:.34,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:true});const trail=new THREE.Points(geometry,material);trail.name='projectile-flight-trail';trail.frustumCulled=false;group.add(trail);
 const cloudGeom=new THREE.BufferGeometry(),cloudPos=new Float32Array(512*3),cloudCol=new Float32Array(512*3);cloudGeom.setAttribute('position',new THREE.BufferAttribute(cloudPos,3));cloudGeom.setAttribute('color',new THREE.BufferAttribute(cloudCol,3));const cloudMat=new THREE.PointsMaterial({map:sprite,size:1.4,vertexColors:true,transparent:true,opacity:.48,depthWrite:false,fog:true});const clouds=new THREE.Points(cloudGeom,cloudMat);clouds.frustumCulled=false;group.add(clouds);
 const boltGeom=new THREE.BufferGeometry(),boltPos=new Float32Array(64*32*6);boltGeom.setAttribute('position',new THREE.BufferAttribute(boltPos,3));const boltMat=new THREE.LineBasicMaterial({color:0xb8d8ff,transparent:true,opacity:.95,toneMapped:false});const bolts=new THREE.LineSegments(boltGeom,boltMat);bolts.frustumCulled=false;group.add(bolts);
 const palette={fire:new THREE.Color(3,.35,.025),water:new THREE.Color(.1,.8,1.4),ice:new THREE.Color(.4,1.1,1.6),shadow:new THREE.Color(.8,.1,1.8)},forward=new THREE.Vector3(0,0,-1),v=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3();let lastCount=0;
 const hash=(id)=>{let n=0;for(const c of id)n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;return n%997;};
 let fireEpoch;
 function update(time,state){
  fireTime.value=time-(fireEpoch??=time);
  const active=new Set();let count=0,cloudCount=0,boltCount=0;
  for(const p of state?.projectiles||[]){if(p.endAt<=time||p.startAt>time)continue;active.add(p.id);let node=live.get(p.id);if(!node){node=templates.get(p.element)?.clone(true);if(!node)continue;node.traverse(n=>{if(n.isMesh){n.castShadow=false;n.receiveShadow=false;}});if(p.element==='fire'){const tail=node.getObjectByName(fireTailTemplate.name);fireTails.set(node,{tail,scale:tail.scale.clone()});shadeFire(node);}group.add(node);live.set(p.id,node);}
   const dt=THREE.MathUtils.clamp(time-p.updatedAt,0,.12);node.position.set(p.position.x+p.direction.x*p.speed*dt,p.position.y+p.direction.y*p.speed*dt,p.position.z+p.direction.z*p.speed*dt);v.set(p.direction.x,p.direction.y,p.direction.z);node.quaternion.setFromUnitVectors(forward,v);const seed=hash(p.id),pulse=1+.07*Math.sin(time*17+seed);
   const travelled=p.origin?Math.max(0,(node.position.x-p.origin.x)*v.x+(node.position.y-p.origin.y)*v.y+(node.position.z-p.origin.z)*v.z):Math.max(0,time-(p.startAt??time))*p.speed,formation=p.element==='fire'?THREE.MathUtils.lerp(.12,1,THREE.MathUtils.smoothstep(travelled,0,2.4)):1,modelScale=pulse*formation,trailLength=Math.max(0,travelled-1.5),tail=fireTails.get(node);node.scale.setScalar(modelScale);
   // Fire coalesces as it leaves the caster. A full-width coil held only .55m
   // ahead still filled first-person view even after shortening its length.
   // Both width and length now unfold beyond the launch area in world space.
   if(tail){const growth=THREE.MathUtils.clamp(trailLength/(fireTailReach*modelScale),.001,1);tail.tail.visible=trailLength>.02;tail.tail.scale.set(tail.scale.x*growth,tail.scale.y*growth,tail.scale.z*growth);tail.tail.updateMatrix();}
   const color=palette[p.element];for(let j=0;j<20&&count<max;j++){const q=j/20,ang=j*2.4+time*8+seed,r=.03+q*.18,back=q*(p.element==='fire'?1.5:.9);if(trailLength<.02||back>trailLength)continue;const px=node.position.x-v.x*back+Math.cos(ang)*r,py=node.position.y-v.y*back+Math.sin(ang)*r,pz=node.position.z-v.z*back,eye=stage.camera?.position;if(eye&&(px-eye.x)**2+(py-eye.y)**2+(pz-eye.z)**2<1)continue;positions.set([px,py,pz],count*3);colors.set([color.r*(1-q),color.g*(1-q),color.b*(1-q)],count*3);count++;}
  }
  for(const[id,node]of live)if(!active.has(id)){node.removeFromParent();live.delete(id);}
  for(const f of state?.flashes||[]){if(time>=f.endAt||time<f.startAt)continue;a.set(f.origin.x,f.origin.y,f.origin.z);b.set(f.position.x,f.position.y,f.position.z);const seed=hash(f.id);for(let i=0;i<24&&boltCount+2<boltPos.length/3;i++){for(const q of[i/24,(i+1)/24]){v.lerpVectors(a,b,q);const wave=Math.sin(Math.PI*q)*.15;v.x+=Math.sin(q*97+seed+Math.floor(time*30))*wave;v.y+=Math.cos(q*71+seed)*wave;boltPos.set(v.toArray(),boltCount++*3);}}}
  for(const r of state?.reactions||[]){const age=time-r.startAt,life=r.endAt-r.startAt;if(age<0||age>life)continue;const seed=hash(r.id),steam=r.type==='steam'||r.type==='melt',n=steam?28:18;for(let i=0;i<n;i++){const angle=i*2.39996+seed,q=(i+.5)/n,spread=steam?(.3+age*.85)*Math.sqrt(q):.2+age*2.3;v.set(r.position.x+Math.cos(angle)*spread,r.position.y+(steam?age*.85+Math.sin(angle*2)*spread*.35:Math.sin(angle)*spread),r.position.z+Math.sin(angle)*spread);if(steam&&cloudCount<512){cloudPos.set(v.toArray(),cloudCount*3);const fade=(1-age/life)*(.3+.4*q);cloudCol.set([fade*.75,fade*.87,fade],cloudCount++*3);}else if(count<max){positions.set(v.toArray(),count*3);const fade=(1-age/life)*1.6;colors.set(r.type==='conduct'?[fade*.5,fade*.8,fade]:[fade*.5,fade,fade],count++*3);}}}
  geometry.setDrawRange(0,count);geometry.attributes.position.needsUpdate=geometry.attributes.color.needsUpdate=true;cloudGeom.setDrawRange(0,cloudCount);cloudGeom.attributes.position.needsUpdate=cloudGeom.attributes.color.needsUpdate=true;boltGeom.setDrawRange(0,boltCount);boltGeom.attributes.position.needsUpdate=true;lastCount=count;
 }
 return{update,stats:()=>({activeProjectiles:live.size,trailParticles:lastCount,capacity:max,geometrySource:layout.source}),dispose(){group.removeFromParent();geometry.dispose();material.dispose();cloudGeom.dispose();cloudMat.dispose();boltGeom.dispose();boltMat.dispose();sprite.dispose();for(const m of privateMaterials)m.dispose();live.clear();}};
}
