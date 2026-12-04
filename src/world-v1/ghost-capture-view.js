import * as THREE from 'three';
import {GHOST_BODY_HEIGHT,sampleCatchableGhost} from './ghost-capture.js';

export function createGhostCaptureView(group){
 const captures=new Map(),drawn=new Set(),previous=new Set();
 const pose={},base=new THREE.Vector3(),offset=new THREE.Vector3(),tilt=new THREE.Euler(0,0,0,'YXZ');
 const aim=new THREE.Vector3(),axis=new THREE.Vector3(0,0,1),destination=new THREE.Vector3();
 let ringGeometry=null,ringMaterial=null;
 function capture(event){
  if(captures.has(event.ghost.id))return;
  ringGeometry??=new THREE.TorusGeometry(1,.035,6,48);
  ringMaterial??=new THREE.MeshBasicMaterial({color:0xa3fff2,transparent:true,opacity:.88,depthWrite:false});
  const ring=new THREE.Mesh(ringGeometry,ringMaterial);
  ring.name='Spirit capture ring';ring.frustumCulled=false;group.add(ring);
  aim.set(event.target.x-event.palm.x,event.target.y-event.palm.y,event.target.z-event.palm.z).normalize();
  ring.quaternion.setFromUnitVectors(axis,aim);
  captures.set(event.ghost.id,{event,ring});
  drawn.delete(event.ghost.id);
 }
 function draw(time,nightBlend,items,templates,fallback,put,visible,morphs){
  drawn.clear();
  const model=ghost=>templates[ghost.seed%Math.max(1,templates.length)]||fallback;
  function render(ghost,center,scale,alpha){
   const template=model(ghost);if(!template)return false;
   const size=scale*GHOST_BODY_HEIGHT/template.height;
   tilt.set(pose.pitch,pose.yaw+template.frontTurn,pose.roll,'YXZ');
   offset.set(0,.60*GHOST_BODY_HEIGHT*scale,0).applyEuler(tilt);
   base.set(center.x,center.y,center.z).sub(offset);
   const opacity=visible(base)*nightBlend*alpha;
   if(opacity<.005)return false;
   put(template,base,pose,pose,size,opacity,'hunt:'+ghost.id);return true;
  }
  for(const ghost of items||[]){
   if(ghost.kind!=='ghost'||time<ghost.spawnAt||time>=ghost.expiresAt||captures.has(ghost.id))continue;
   const {center}=sampleCatchableGhost(ghost,time,pose);
   if(render(ghost,center,1,1))drawn.add(ghost.id);
  }
  for(const [id,{event,ring}]of captures){
   const age=Math.max(0,time-event.startAt);
   if(age>.72){ring.removeFromParent();captures.delete(id);morphs.delete('hunt:'+id);continue;}
   sampleCatchableGhost(event.ghost,event.startAt,pose);
   const reach=THREE.MathUtils.smoothstep(age,0,.22),recover=THREE.MathUtils.smoothstep(age,.22,.66);
   destination.copy(event.target).lerp(event.palm,recover);
   ring.position.copy(event.palm).lerp(destination,reach);
   ring.scale.setScalar((.12+.67*reach)*(1-recover)+.035);
   ring.visible=nightBlend>.01&&age<.66;
   if(age<.66)render(event.ghost,destination,1-.94*recover,1-recover);
  }
  for(const id of previous)if(!drawn.has(id)&&!captures.has(id))morphs.delete('hunt:'+id);
  previous.clear();for(const id of drawn)previous.add(id);
  return drawn.size;
 }
 function reset(){
  for(const {ring}of captures.values())ring.removeFromParent();
  captures.clear();drawn.clear();previous.clear();
 }
 function dispose(){reset();ringGeometry?.dispose();ringMaterial?.dispose();}
 return{capture,draw,reset,dispose,visible:id=>drawn.has(id)};
}
