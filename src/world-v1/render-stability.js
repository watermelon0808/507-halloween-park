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

// Exact ordinary-fixture contracts only. Cycles preview powers clip nearby
// stone/bone and the coaster canopy under WebGL inverse-square lighting.
export function calibrateOrdinaryLampMarker(marker){
 const regional=/^socket-(sky|forest|academy|ancient|anime)-\d+$/.exec(marker.id||''),profiles={sky:['Air-harbor lantern',45],forest:['Forest path lantern',30],academy:['Academy shielded courtyard lamp',35],ancient:['Ancient street lantern',45],anime:['Shielded city wall lantern',45]};
 if(regional&&marker.sourceObject===profiles[regional[1]][0])return {...marker,candela:Math.min(profiles[regional[1]][1],marker.candela),dayCandela:Math.min(5,marker.dayCandela||0),ordinaryLamp:true};
 if((/^socket-(ocean|underground)-\d+$/.test(marker.id||'')||/^fixture-(ocean-palace|mine-workshop)-(west|east)$/.test(marker.id||''))&&marker.sourceObject===`R4 M2_${marker.id} transmitting downward glass-X.001`){const ocean=marker.id.includes('ocean');return {...marker,candela:Math.min(ocean?75:90,marker.candela),dayCandela:Math.min(ocean?18:25,marker.dayCandela||0),ordinaryLamp:true};}
 if(marker.id?.startsWith('fixture-')&&marker.sourceObject==='W1_PRACTICAL_'+marker.id.slice(8)){
  const limit=/^fixture-(ferris|carousel|pirate)-(queue-left|queue-right|stair-side)$/.test(marker.id)?45:/^fixture-sky-observatory-(west|east)$/.test(marker.id)?65:/^fixture-forest-(door|hollow)$/.test(marker.id)?30:/^fixture-(academy-library|ancient-stage|anime-station)-(west|east)$/.test(marker.id)?50:/^fixture-carousel-eave-[0-3]$/.test(marker.id)||marker.id==='fixture-pirate-yard'?18:null;
  if(limit!==null)return {...marker,candela:Math.min(limit,marker.candela),dayCandela:Math.min(5,marker.dayCandela||0),ordinaryLamp:true};
 }
 if(/^socket-common-\d+$/.test(marker.id||'')){
  const source=marker.sourceObject||'';
  const cap=/^E2_ticket_house_(west|east) front opening interior light_socket$/.test(source)?35:/^E2 (E2_ticket_house_(west|east)|E2_shop_[A-Z_]+) wall lantern light_socket$/.test(source)?28:/^E2 gate lantern light_socket(?:\.001)?$/.test(source)?55:null;
  if(cap!==null)return {...marker,candela:Math.min(cap,marker.candela),dayCandela:Math.min(4,marker.dayCandela||0),ordinaryLamp:true};
 }
 if(/^socket-common-\d+$/.test(marker.id||'')&&marker.sourceObject==='Carnival promenade lantern')return {...marker,candela:Math.min(45,marker.candela),dayCandela:Math.min(5,marker.dayCandela||0),ordinaryLamp:true};
 if(/^fixture-coaster-platform-[0-3]$/.test(marker.id||'')&&marker.sourceObject==='W1_PRACTICAL_'+marker.id.slice(8)&&marker.binding?.ride==='coaster'&&marker.binding.node==='W1 coaster passenger station')return {...marker,candela:Math.min(20,marker.candela),dayCandela:Math.min(2,marker.dayCandela||0),ordinaryLamp:true};
 if(/^fixture-coaster-(queue-left|queue-right|stair-side)$/.test(marker.id||'')&&marker.sourceObject==='W1_PRACTICAL_'+marker.id.slice(8)&&!marker.binding)return {...marker,candela:Math.min(45,marker.candela),dayCandela:Math.min(5,marker.dayCandela||0),ordinaryLamp:true};
 return marker;
}
