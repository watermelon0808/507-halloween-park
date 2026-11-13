import * as THREE from 'three';

// Quantize the orthographic shadow plane in the light's own basis. Keeping
// depth continuous preserves the existing near/far coverage and sun direction.
export function createShadowGrid(lightOffset,width,height,columns,rows){
 const direction=lightOffset.clone().normalize(),right=new THREE.Vector3().crossVectors(THREE.Object3D.DEFAULT_UP,direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right).normalize();
 const texelX=width/columns,texelY=height/rows;
 return {right,up,direction,texelX,texelY,snap(point,out){
  const x=Math.round(point.dot(right)/texelX)*texelX,y=Math.round(point.dot(up)/texelY)*texelY,z=point.dot(direction);
  return out.copy(right).multiplyScalar(x).addScaledVector(up,y).addScaledVector(direction,z);
 }};
}

// Zero-intensity slots still participate in Three's light count. This keeps
// NUM_POINT_LIGHTS fixed while candidates enter/leave the viewer's neighborhood.
export function updateFixedLightPool(pool,sources,budget,nightBlend,enabled){
 let active=0,landmarks=0;
 for(let i=0;i<pool.length;i++){
  const lamp=pool[i],source=sources[i];lamp.visible=i<budget;lamp.intensity=0;lamp.userData.worldLandmark=false;
  if(!lamp.visible||!source||!(enabled||source.day>0))continue;
  lamp.position.copy(source.position);if(Array.isArray(source.color))lamp.color.fromArray(source.color);else lamp.color.set(source.color);
  lamp.distance=source.range;lamp.intensity=source.day+(source.intensity-source.day)*nightBlend;lamp.userData.worldLandmark=!!source.landmark;
  if(lamp.intensity>0){active++;if(source.landmark)landmarks++;}
 }
 return {slots:budget,active,landmarks};
}

export function calibratedEmission(base,nightBlend,ordinaryLamp=false){
 const intensity=base*(.15+1.95*nightBlend);
 return ordinaryLamp?Math.min(2,intensity):intensity;
}

// This exact authored fixture is a street lantern, not a magical carrier.
// Its Cycles preview power clips nearby stone/bone under WebGL's inverse-square
// lighting; convert only these 22 common-street sockets to a small practical.
export function calibrateOrdinaryLampMarker(marker){
 if(!/^socket-common-\d+$/.test(marker.id||'')||marker.sourceObject!=='Carnival promenade lantern')return marker;
 return {...marker,candela:Math.min(45,marker.candela),dayCandela:Math.min(5,marker.dayCandela||0),ordinaryLamp:true};
}
