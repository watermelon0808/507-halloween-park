import * as THREE from 'three';

const flightLimit=64, impactLimit=20, TAU=Math.PI*2;
const smooth=THREE.MathUtils.smoothstep;
const noProjectiles=[];
const vertex=`
 attribute vec3 aCenter,aVector;
 attribute vec4 aShape,aEffect;
 varying vec2 vFire;
 varying vec4 vEffect;
 varying float vStrength,vDepth,vSurfaceGap;
 #include <fog_pars_vertex>
 void main(){
  vec3 center=(modelViewMatrix*vec4(aCenter,1.)).xyz;
  vec3 axis=normalize(mat3(modelViewMatrix)*aVector);
  float roll=aShape.z,kind=aEffect.x;
  vec2 q=position.xy;
  vec3 across,longitudinal;
  if(kind>2.5 && kind<3.5){
   vec3 reference=abs(aVector.y)>.94?vec3(1.,0.,0.):vec3(0.,1.,0.);
   vec3 worldAcross=normalize(cross(reference,aVector));
   across=mat3(modelViewMatrix)*worldAcross;
   longitudinal=mat3(modelViewMatrix)*cross(aVector,worldAcross);
  }else{
   float alignment=smoothstep(.05,.28,length(axis.xy));
   longitudinal=normalize(mix(vec3(0.,1.,0.),vec3(axis.xy,axis.z*.22),alignment));
   vec3 broad=vec3(-longitudinal.y,longitudinal.x,0.);
   across=length(broad)>.001?normalize(broad):vec3(1.,0.,0.);
   across=across*cos(roll)+cross(longitudinal,across)*sin(roll);
   if(kind<.5||kind>3.5){
    float ripple=sin(q.y*5.1+aEffect.y*7.+aEffect.z*11.);
    q.x*=1.+.12*ripple*abs(q.x);
   }
  }
  vec3 offset=across*q.x*aShape.x+longitudinal*q.y*aShape.y;
  vec4 mvPosition=vec4(center+offset,1.);
  vSurfaceGap=aEffect.w+dot(offset,axis);
  vFire=position.xy;vEffect=aEffect;vStrength=aShape.w;vDepth=-mvPosition.z;
  gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
 }`;

const fragment=`
 varying vec2 vFire;
 varying vec4 vEffect;
 varying float vStrength,vDepth,vSurfaceGap;
 #include <fog_pars_fragment>
 float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
 }
 void main(){
  vec2 q=vFire;
  float edges=max(abs(q.x),abs(q.y));
  if (vDepth<=.18||dot(q,q)>1.26||edges>=1.)discard;
  float kind=vEffect.x,seed=vEffect.y,age=vEffect.z,bias=vEffect.w;
  vec3 col;float alpha;
  if(kind>.5 && kind<1.5){
   float capsule=dot(q*vec2(1.5,1.02),q*vec2(1.5,1.02));
   alpha=(1.-smoothstep(.08,1.,capsule))*vStrength;
   col=mix(vec3(2.4,.16,.016),vec3(4.2,1.36,.19),exp(-capsule*4.));
  }else if(kind>2.5 && kind<3.5){
   float detail=noise(q*9.+seed*11.);
   float r=length(q*vec2(.99,.94))+(detail-.51)*.37;
   float charred=(1.-smoothstep(.36,.96,r))*(.6+.4*detail);
   alpha=charred*vStrength;
   col=mix(vec3(.026,.010,.005),vec3(.096,.026,.008),detail);
   float hot=smoothstep(.58,.89,detail)*max(0.,1.-age/1.2);
   col+=vec3(1.2,.23,.019)*hot*charred;
  }else{
   float shell=noise(q*vec2(4.,5.)+vec2(seed*10.,age*4.7));
   float n=shell;
   if(kind<.5){
    float curls=noise(q*vec2(9.5,12.)+vec2(seed*19.,age*7.1)+shell*2.);
    n=shell*.66+curls*.34;
   }else {
    n=mix(shell,.5+.5*sin(q.x*14.+q.y*10.+age*7.+shell*6.),.15);
   }
   float tip=smoothstep(-.98,.28,q.y);
   float width=mix(.37,1.0,tip);
   float coreY=q.y-bias;
   float r=length(vec2(q.x/width,coreY*(coreY<0.?1.05:1.39)));
   float turbulent=r+(n-.58)*.46;
   float soft=(1.-smoothstep(.51,1.,turbulent))*smoothstep(-.99,-.74,q.y);
   if(kind>3.5||kind>1.5){
    float cloud=length(q*vec2(.97,.95))+(n-.5)*.45;
    float density=(1.-smoothstep(.43,1.,cloud))*(.35+.65*n);
    alpha=density*vStrength;
    col=mix(vec3(.010,.004,.002),vec3(.060,.022,.007),n);
   }else{
    float cells=smoothstep(.18,.86,n);
    float stream=exp(-abs(q.x+.10*sin(q.y*8.+seed*5.+age*11.))*6.);
    float core=(1.-smoothstep(.04,.56,r))*mix(.46,1.,stream);
    col=mix(vec3(.63,.022,.002),vec3(3.20,.44,.033),cells);
    col+=vec3(4.45,2.72,1.17)*core*core;
    alpha=soft*(.28+.56*cells+.15*stream)*vStrength;
   }
  }
  if(kind>3.5)alpha*=smoothstep(.01,.24,vSurfaceGap);
  alpha*=smoothstep(.18,.74,vDepth)*(1.-smoothstep(.86,1.,edges));
  if(alpha<.009)discard;
  gl_FragColor=vec4(col,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
 }`;

function batch(name,capacity,blending){
 const plane=new THREE.PlaneGeometry(2,2,5,4);
 const geometry=new THREE.InstancedBufferGeometry().copy(plane);
 plane.dispose();
 const make=(attribute,size)=>{
  const buffer=new THREE.InstancedBufferAttribute(new Float32Array(capacity*size),size);
  buffer.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(attribute,buffer);
  return buffer;
 };
 const centers=make('aCenter',3),axes=make('aVector',3),shapes=make('aShape',4),types=make('aEffect',4);
 const attributes=[centers,axes,shapes,types];
 const ranges=attributes.map(()=>({start:0,count:0}));
 const material=new THREE.ShaderMaterial({name,vertexShader:vertex,fragmentShader:fragment,
  uniforms:THREE.UniformsUtils.clone(THREE.UniformsLib.fog),transparent:true,
  depthTest:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,blending,fog:true,toneMapped:true});
 const mesh=new THREE.Mesh(geometry,material);mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;
 geometry.instanceCount=0;let count=0;
 return {mesh,start(){count=0;},push(p,d,w,length,roll,alpha,kind,seed,age,bias=0){
  if(count===capacity)return;
  centers.setXYZ(count,p.x,p.y,p.z);axes.setXYZ(count,d.x,d.y,d.z);
  shapes.setXYZW(count,w,length,roll,alpha);types.setXYZW(count,kind,seed,age,bias);count++;
 },end(){
  geometry.instanceCount=count;mesh.visible=count!==0;
  if(!count)return;
  for(let index=0;index<attributes.length;index++){
   const attr=attributes[index],range=ranges[index];range.count=count*attr.itemSize;
   attr.clearUpdateRanges();attr.updateRanges.push(range);attr.needsUpdate=true;
  }
 },dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();}};
}

function seedOf(id){
 let seed=2166136261;
 for(let i=0;i<id.length;i++)seed=Math.imul(seed^id.charCodeAt(i),16777619);
 return(seed>>>0)/4294967296;
}
const frac=x=>x-Math.floor(x);
const random=(seed,i)=>frac(Math.sin(seed*91.53+i*12.9898)*43758.5453);

export function createFireView({stage,getCastOrigin}){
 const hot=batch('fire-volumetric-flame-and-embers',flightLimit*17+impactLimit*24,THREE.AdditiveBlending);
 const soft=batch('fire-smoke-and-scorch',flightLimit*4+impactLimit*3,THREE.NormalBlending);
 hot.mesh.renderOrder=5;soft.mesh.renderOrder=4;
 const meshes=[soft.mesh,hot.mesh];
 const flight=Array.from({length:flightLimit},()=>({id:null,last:0,offset:new THREE.Vector3(),seed:0}));
 const marks=Array.from({length:impactLimit},()=>({id:null,actionId:null,at:-Infinity,position:new THREE.Vector3(),
  contact:new THREE.Vector3(),normal:new THREE.Vector3(0,1,0),scorch:false,seed:0}));
 const head=new THREE.Vector3(),direction=new THREE.Vector3(),palm=new THREE.Vector3();
 const side=new THREE.Vector3(),up=new THREE.Vector3(),point=new THREE.Vector3(),sparkAxis=new THREE.Vector3();
 const vertical=new THREE.Vector3(0,1,0),horizontal=new THREE.Vector3(1,0,0);
 const heatPoint=new THREE.Vector3();
 let heat=0,heatRadius=0,counter=0,fireCount=0,markCount=0,impactCount=0,half=false,clock=0;
 const offerHeat=(p,strength,radius)=>{
  if(strength<=heat)return;
  heatPoint.copy(p);heat=strength;heatRadius=radius;
 };
 const setBasis=axis=>{
  side.crossVectors(axis,Math.abs(axis.y)<.94?vertical:horizontal).normalize();
  up.crossVectors(axis,side);
 };

 function impact(event){
  if(event?.element!=='fire'||typeof event.id!=='string'||!Number.isFinite(event.startAt)||
     !event.position||!Number.isFinite(event.position.x+event.position.y+event.position.z))return false;
  let slot=marks[0];
  for(const mark of marks){
   if(mark.id===event.id)return false;
   if(mark.at<slot.at)slot=mark;
  }
  slot.id=event.id;slot.actionId=event.actionId;slot.at=event.startAt;slot.position.copy(event.position);slot.seed=seedOf(event.id);
  slot.normal.copy(event.normal||vertical);
  if(slot.normal.lengthSq()<.001)slot.normal.copy(vertical);
  slot.normal.normalize();
  slot.scorch=!event.targetId&&!!event.contact&&Number.isFinite(event.contact.x+event.contact.y+event.contact.z);
  if(slot.scorch)slot.contact.copy(event.contact).addScaledVector(slot.normal,.02);
  stage.flashFireImpact?.(slot.scorch?slot.contact:slot.position,event.startAt);
  return true;
 }

 function update(time,projectiles=noProjectiles){
  counter++;heat=0;fireCount=markCount=impactCount=0;clock=time;
  hot.start();soft.start();
  const gain=half?.5:1;
  projectilesLoop:for(const p of projectiles){
   if(p.element!=='fire'||p.startAt>time||p.endAt<=time)continue;
   for(const mark of marks)if(mark.id&&mark.actionId===p.actionId&&time>=mark.at)continue projectilesLoop;
   const elapsed=THREE.MathUtils.clamp(time-p.updatedAt,0,.12);
   direction.copy(p.direction);
   head.copy(p.position).addScaledVector(direction,p.speed*elapsed);
   const travel=p.origin?point.copy(head).sub(p.origin).dot(direction):(time-p.startAt)*p.speed;
   let slot=null,free=flight[0];
   for(const item of flight){
    if(item.id===p.id){slot=item;break;}
    if(item.last<free.last)free=item;
   }
   if(!slot){
    slot=free;slot.id=p.id;slot.seed=seedOf(p.id);slot.offset.set(0,0,0);
    if(p.origin&&getCastOrigin?.(p.actionId,palm)&&palm.distanceToSquared(p.origin)<9)slot.offset.copy(palm).sub(p.origin);
   }
   slot.last=counter;fireCount++;
   head.addScaledVector(slot.offset,1-smooth(travel,0,1.8));
   const eyeDistance=stage.camera?.position?.distanceTo(head)??6;
   if(eyeDistance>95)continue;
   const age=Math.max(0,time-p.startAt),grow=.18+.82*smooth(travel,0,2.1);
   const width=Math.min(grow*.76,Math.max(.19,eyeDistance*.34)),length=Math.min(grow*1.23,Math.max(.31,eyeDistance*.48));
   const close=smooth(eyeDistance,.35,1.15);
   setBasis(direction);
   for(let i=0;i<3;i++)hot.push(head,direction,width*(1-i*.11),length,-.78+i*.78,close*gain*(i===1?.89:.60),0,slot.seed+i*.17,age,.17);
   for(let i=0;i<2;i++){
    point.copy(head).addScaledVector(direction,-length*(.38+i*.5)).addScaledVector(up,.065+i*.16);
    soft.push(point,direction,width*(1.12+i*.28),length*(1.03+i*.17),i===0?-.42:.52,close*gain*(.58-i*.17),2,slot.seed+i*.31,age,.0);
   }
   for(let i=0;i<(half?6:12);i++){
    const q=(i+.5)/12,back=.34+q*3.5;if(back>travel-.92)continue;
    const roll=q*TAU*2.6+slot.seed*TAU,spread=(.16+q*.41)*Math.sin(q*5.2+age*10.);
    point.copy(head).addScaledVector(direction,-back).addScaledVector(side,Math.cos(roll)*spread).addScaledVector(up,Math.sin(roll)*spread+.25*q*q);
    hot.push(point,direction,.034+.036*random(slot.seed,i),.18+.19*q,0,gain*(1-q*.69),1,slot.seed,age);
   }
   const heatVisibility=1-smooth(eyeDistance,7,14);
   if(heatVisibility>.01)offerHeat(head,.30*close*grow*heatVisibility,1.55*grow);
  }
  for(const hit of marks){
   const age=time-hit.at;
   if(age<0||age>=10.6)continue;
   const range=stage.camera?.position?.distanceToSquared(hit.position)??0;
   if(range>95*95)continue;
   if(hit.scorch){
    const fade=smooth(age,-.04,.12)*(1-smooth(age,8,10.6));
    soft.push(hit.contact,hit.normal,.76,.68,0,fade*gain,3,hit.seed,age);
    markCount++;
   }
   if(age>.92)continue;
   impactCount++;setBasis(hit.normal);
   const envelope=1-smooth(age,.075,.43);
   point.copy(hit.position).addScaledVector(hit.normal,.12+age*.9);
   if(envelope>.01){
    const radius=.53+smooth(age,0,.14)*.72;
    hot.push(point,hit.normal,radius,radius*.87,-.23,envelope*gain,0,hit.seed,age,0);
    hot.push(point,hit.normal,radius*.86,radius*.84,.57,envelope*gain*.74,0,hit.seed+.17,age,0);
    offerHeat(point,envelope*.78,2.1);
   }
   for(let i=0;i<2;i++){
    const q=age+i*.14,alpha=smooth(q,0,.15)*(1-smooth(q,.26,.96));
    if(alpha<.02)continue;
    point.copy(hit.position).addScaledVector(hit.normal,.20+q*.87).addScaledVector(up,.12+q*.53).addScaledVector(side,(i-.5)*q*1.5);
    const gap=hit.scorch?Math.max(0,(point.x-hit.contact.x)*hit.normal.x+
     (point.y-hit.contact.y)*hit.normal.y+(point.z-hit.contact.z)*hit.normal.z):.5;
    soft.push(point,hit.normal,.45+q*.98,.55+q*.78,(i-.5)*1.18,gain*alpha*.7,4,hit.seed+i*.25,q,gap);
   }
   for(let i=0;i<(half?9:18);i++){
    const seed=hit.seed,angle=TAU*random(seed,i+31),drag=1-Math.exp(-3.2*age);
    sparkAxis.copy(hit.normal).multiplyScalar(.27+random(seed,i+61)).addScaledVector(side,Math.cos(angle)).addScaledVector(up,Math.sin(angle)).normalize();
    point.copy(hit.position).addScaledVector(sparkAxis,(1.15+random(seed,i+101)*2.8)*drag);
    point.y+=.18*age-.9*age*age;
    if(hit.scorch&&point.sub(hit.contact).dot(hit.normal)<.02)continue;
    if(hit.scorch)point.add(hit.contact);
    const alpha=(1-smooth(age,.17,.42+random(seed,i+141)*.43))*gain;
    hot.push(point,sparkAxis,.035+.027*random(seed,i+171),.26-.18*smooth(age,.14,.82),0,alpha,1,seed,age);
   }
  }
  soft.end();hot.end();
  if(heat>0)stage.setFireHeat?.(heatPoint,heat,heatRadius);
 }

 function reset(){
  for(const slot of flight){slot.id=null;slot.last=0;}
  for(const mark of marks){mark.id=null;mark.at=-Infinity;}
  counter=0;
  stage.resetFireImpact?.();
  update(clock);
 }
 return {meshes,impact,update,reset,setReducedMotion(value){half=!!value;},
  stats:()=>({fireProjectiles:fireCount,fireImpacts:impactCount,fireScorches:markCount,fireDrawCalls:Number(hot.mesh.visible)+Number(soft.mesh.visible)}),
  dispose(){hot.dispose();soft.dispose();}};
}
