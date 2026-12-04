import {AdditiveBlending,BufferGeometry,Float32BufferAttribute,Group,MathUtils,Points,ShaderMaterial,Sphere,Vector3} from 'three';
import {WORLD_GIANT} from './game-rules.js';

// Scale about the soles. Sample the accepted expiry instead of restarting a
// blend on each network snapshot or when a spectator sees the actor mid-buff.
export function giantPresentationScale(time,expiry){
 if(!(expiry>0))return 1;
 const growth=MathUtils.smoothstep(time,expiry-WORLD_GIANT.duration,expiry-WORLD_GIANT.duration+.46);
 const release=1-MathUtils.smoothstep(time,expiry,expiry+.62);
 return 1+2*growth*release;
}

function beat(player,time){
 const a=player.action;
 if(a?.kind==='broom-takeoff'&&time>=a.effectAt-.10&&time<a.effectAt+.52)
  return {kind:0,phase:(time-a.effectAt+.10)/.62,origin:a.origin};
 if(a?.kind==='broom-land'&&a.groundContact&&time>=a.effectAt&&time<a.effectAt+.50)
  return {kind:1,phase:(time-a.effectAt)/.50,origin:a.target};
 if(a?.kind==='giant'&&time>=a.effectAt-.22&&time<a.effectAt+.54)
  return {kind:2,phase:(time-a.effectAt+.22)/.76,origin:a.origin};
 if(player.giantUntil>0&&time>=player.giantUntil&&time<player.giantUntil+.62&&player.grounded)
  return {kind:3,phase:(time-player.giantUntil)/.62,origin:player.position};
 return null;
}

const vertexShader=`
 attribute vec3 aSeed;
 uniform float uPhase,uKind,uProjection;
 varying float vAlpha;
 varying vec3 vTint;
 void main(){
   float t=clamp((uPhase-.14*aSeed.z)/.86,0.,1.);
   float giant=step(1.5,uKind),shrink=step(2.5,uKind);
   float radius=mix(.18+.92*t,.42+1.75*t,giant)*mix(.76,1.,aSeed.y);
   radius=mix(radius,1.75*(1.-t)+.30,shrink);
   float angle=aSeed.x*6.283185+(1.-giant)*t*(1.4+aSeed.z);
   float height=.055+sin(3.14159*t)*(.07+.38*aSeed.y)+t*t*step(uKind,.5)*.38;
   vec4 mv=modelViewMatrix*vec4(radius*cos(angle),height,radius*sin(angle),1.);
   gl_Position=projectionMatrix*mv;
   gl_PointSize=clamp((.018+.043*aSeed.y)*uProjection/max(.1,-mv.z),1.,13.);
   vTint=mix(vec3(.59,.82,.95),vec3(1.15,.56,.16),giant);
   vAlpha=smoothstep(0.,.11,t)*(1.-smoothstep(.26,1.,t));
 }`;
const fragmentShader=`
 varying float vAlpha; varying vec3 vTint;
 void main(){
   float r=length(gl_PointCoord*2.-1.);
   float a=exp(-r*r*5.)*(1.-smoothstep(.72,1.,r))*vAlpha;
   if(a<.006)discard;
   gl_FragColor=vec4(vTint*(.67+.65*exp(-r*r*19.)),a*.69);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`;

export function createGroundAbilityView(scene){
 const root=new Group();root.name='ground-ability-accents';scene.add(root);
 const geometry=new BufferGeometry(),count=88,seeds=[];
 for(let i=0;i<count;i++)seeds.push(i*.618034%1,i*.754878%1,i*.56984%1);
 geometry.setAttribute('position',new Float32BufferAttribute(new Float32Array(count*3),3));
 geometry.setAttribute('aSeed',new Float32BufferAttribute(seeds,3));
 geometry.boundingSphere=new Sphere(new Vector3(0,.4,0),2.7);
 const pool=[];
 function addSlot(){
  const uniforms={uPhase:{value:0},uKind:{value:0},uProjection:{value:600}};
  const material=new ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,blending:AdditiveBlending});
  const points=new Points(geometry,material);root.add(points);pool.push(points);return points;
 }
 function update(actors,time,camera,viewportHeight,reducedMotion){
  let used=0;
  if(!reducedMotion)for(const actor of actors.values()){
   const player=actor.frame?.p;
   if(!player||player.ride||used>=20)continue;
   const cue=beat(player,time);
   if(!cue?.origin||camera.position.distanceToSquared(cue.origin)>75*75)continue;
   const points=pool[used++]??addSlot(),u=points.material.uniforms;
   points.visible=true;points.position.copy(cue.origin);
   u.uPhase.value=cue.phase;u.uKind.value=cue.kind;u.uProjection.value=viewportHeight*camera.projectionMatrix.elements[5]*.5;
  }
  for(let i=used;i<pool.length;i++)pool[i].visible=false;
  root.visible=used>0;
 }
 return {update,reset(){root.visible=false;},dispose(){
  root.removeFromParent();geometry.dispose();for(const points of pool)points.material.dispose();
 }};
}
