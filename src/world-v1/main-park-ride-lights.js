import {Group,InstancedMesh,Matrix4,MeshStandardMaterial,PropertyBinding,Quaternion,Vector3} from 'three';
import {PARK_NIGHT_LOOK} from './park-night-look.js';
import {westRideFixturePosition} from './west-ride-scale-v5.js';

export const RIDE_LIGHT_FIXTURE_ASSET='ride-night-fixture';
const fixtureRides=new Set(['ride-carousel','ride-pirate','ride-coaster','ride-coaster-track-main']);
export const usesRideLightFixture=id=>fixtureRides.has(id);

const lantern=parseInt(PARK_NIGHT_LOOK.lantern.slice(1),16);
const windowLight=parseInt(PARK_NIGHT_LOOK.window.slice(1),16);
const ferrisLight=parseInt(PARK_NIGHT_LOOK.ferris.slice(1),16);
const AMBER={glass:0xb7743e,glow:lantern,strength:1.24,trim:0x644234};
const SEA_GLASS={glass:0x326966,glow:0x69e4d5,strength:1.08,trim:0x473e36};
const RED={glass:0x812d36,glow:0xe84a43,strength:.93,trim:0x57352c};
const VIOLET={glass:0x665871,glow:0xb8a1e4,strength:.74,trim:0x574437};
const FERRIS_ACCENT={glow:ferrisLight,strength:1.72};
const OPAL={glass:0xddad80,glow:windowLight,strength:1.48,trim:0x644234};
const MATERIAL_LIGHTS={
 'ride-ferris':{'E2_LIGHT_glow':{glow:ferrisLight,strength:1.8}},
 'ride-coaster-track-main':{
  'Sealed bronze marker glass':{glow:lantern,strength:1.22},
  'Enamel oxide maroon':{glow:0xa24454,strength:.41},
 },
 'ride-drop':{
  'Expanded_Controlled_Amber':{glow:lantern,strength:1.16},
  'Expanded_Blackened_Iron':{glow:0x536999,strength:.22},
 },
};

const find=(root,name)=>root.getObjectByName(PropertyBinding.sanitizeNodeName(name))??root.getObjectByName(name);
const fixture=(position,normal,radius)=>({position,normal,radius});
function ring(count,radius,height,size,phase=0){
 return Array.from({length:count},(_,i)=>{
  const angle=(i+phase)*Math.PI*2/count,x=Math.cos(angle),z=Math.sin(angle);
  return fixture([radius*x,height,radius*z],[x,0,z],size);
 });
}

function portLights(){
 return [-1,1].flatMap(side=>[-2.8,-1.4,0,1.4,2.8].map(x=>{
  const width=.055+1.30*(1-(x/4)**2)**.38,angle=.10*Math.PI,q=Math.abs(x/4);
  const keel=.27+.90*q**2.5,rim=1.88+.31*q**3;
  const y=keel+(rim-keel)*(1-Math.sin(angle)**.74)-.04*Math.sin(angle);
  return fixture([x,y,side*((width+.04)*Math.cos(angle)+.04)],[0,0,side],.106);
 }));
}

export function createMainParkRideLighting(){
 const materials=new Map(),assemblies=[],sets=[],fixtureStyles=new Map(),installed=new Set();
 const up=new Vector3(0,1,0),point=new Vector3(),normal=new Vector3(),dimensions=new Vector3();
 const q=new Quaternion(),matrix=new Matrix4();
 let lensShape,housingShape,lensMap,housingMap,blend=0;
 const ferrisNight={value:0};
 // Preserve atmospheric falloff on the distant ring while keeping its lit
 // perimeter readable from the avenue. Depth testing still uses the real rim.
 function distantRim(material){
  material.onBeforeCompile=shader=>{
   shader.uniforms.ferrisNight=ferrisNight;
   shader.vertexShader='uniform float ferrisNight;\n'+shader.vertexShader.replace('#include <fog_vertex>',
    '#include <fog_vertex>\n#ifdef USE_FOG\n vFogDepth *= mix(1.0, 0.50, ferrisNight);\n#endif');
  };
  material.customProgramCacheKey=()=>'ferris-rim-fog-v1';
 }

 function drive(material,profile){
  material.emissive.setHex(profile.glow);
  material.emissiveIntensity=profile.strength*blend;
  materials.set(material,profile.strength);
 }
 function materialAccents(root,id){
  const profiles=MATERIAL_LIGHTS[id];if(!profiles)return 0;
  const variants=new Map();
  function updateVariant(source){
   const profile=profiles[source?.name];if(!profile||!source.emissive)return source;
   if(!variants.has(source)){
    const clone=source.clone();drive(clone,profile);variants.set(source,clone);
   }
   return variants.get(source);
  }
  root.traverse(node=>{
   if(node.isMesh)node.material=Array.isArray(node.material)?node.material.map(updateVariant):updateVariant(node.material);
  });
  return variants.size;
 }
 function fixtureMaterials(style){
  if(!fixtureStyles.has(style)){
   const lens=new MeshStandardMaterial({color:style.glass,map:lensMap,roughness:.52,metalness:.06});
   const housing=new MeshStandardMaterial({color:style.trim,map:housingMap,roughness:.56,metalness:.48});
   drive(lens,style);fixtureStyles.set(style,{lens,housing});
  }
  return fixtureStyles.get(style);
 }
 function mount(anchor,name,placements,style){
  if(!anchor||!lensShape||!housingShape)return 0;
  const parts=fixtureMaterials(style),group=new Group();group.name='Night fixtures · '+name;
  const housing=new InstancedMesh(housingShape,parts.housing,placements.length);
  const lens=new InstancedMesh(lensShape,parts.lens,placements.length);
  housing.name='Metal lens housings';lens.name='Colored glass lenses';
  for(const [index,{position,normal:axis,radius}] of placements.entries()){
   normal.fromArray(axis).normalize();q.setFromUnitVectors(up,normal);
   dimensions.setScalar(radius);point.fromArray(position);
   matrix.compose(point,q,dimensions);housing.setMatrixAt(index,matrix);
   lens.setMatrixAt(index,matrix);
  }
  housing.computeBoundingSphere();lens.computeBoundingSphere();
  group.add(housing,lens);anchor.add(group);assemblies.push(group);
  return placements.length;
 }
 function source(node,local,intensity,range,color){
  const p={x:local[0],y:local[1],z:local[2]};
  return {node,position:new Vector3(),binding:{localPosition:p},color,intensity,range,
   day:0,mode:'night',ordinaryLamp:true};
 }
 function readFixtureTemplate(template){
  if(!template||lensShape)return;
  const lens=find(template,'Ride Light Lens'),housing=find(template,'Ride Light Housing');
  if(!lens?.isMesh||!housing?.isMesh)throw new Error('游乐设施灯具模板缺少灯罩或灯壳');
  lensShape=lens.geometry;housingShape=housing.geometry;lensMap=lens.material.map;housingMap=housing.material.map;
 }
 function patternFerris(root){
  const front=find(root,'W1_rotor__E2_LIGHT_glow');
  if(!front?.geometry.index)return 0;
  const geometry=front.geometry.clone(),positions=geometry.attributes.position,index=geometry.index;
  const mainIndices=[],accentIndices=[],bulbs=new Set();
  for(let i=0;i<index.count;i+=3){
   const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
   const theta=Math.atan2(positions.getY(a)+positions.getY(b)+positions.getY(c),
    positions.getX(a)+positions.getX(b)+positions.getX(c));
   const bulb=(Math.round(theta*96/(Math.PI*2))+96)%96;
   bulbs.add(bulb);
   (bulb%4===0?accentIndices:mainIndices).push(a,b,c);
  }
  geometry.setIndex([...mainIndices,...accentIndices]);geometry.clearGroups();
  geometry.addGroup(0,mainIndices.length,0);geometry.addGroup(mainIndices.length,accentIndices.length,1);
  const main=front.material,accent=main.clone();accent.name='Ferris accent glass';
  drive(accent,FERRIS_ACCENT);
  distantRim(main);distantRim(accent);
  front.geometry=geometry;front.material=[main,accent];
  const rear=front.clone();rear.name='Ferris outer rear lenses';rear.castShadow=false;
  rear.scale.set(front.scale.x*1.022,front.scale.y*1.022,-front.scale.z);
  front.parent.add(rear);assemblies.push(rear);
  return bulbs.size;
 }
 function traceFerrisRim(root){
  const rail=find(root,'W1_rotor__E2_iron');
  if(!rail?.geometry.index)return false;
  const radialScale=rail.userData.radialScaleV5??1;
  const geometry=rail.geometry.clone(),position=geometry.attributes.position,index=geometry.index;
  const structure=[],rim=[],spokes=[];
  for(let i=0;i<index.count;i+=3){
   const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
   const r=j=>Math.hypot(position.getX(j),position.getY(j))/radialScale;
   const ra=r(a),rb=r(b),rc=r(c),radius=(ra+rb+rc)/3;
   const angle=Math.atan2(position.getY(a)+position.getY(b)+position.getY(c),
    position.getX(a)+position.getX(b)+position.getX(c));
   const beam=Math.round(32*angle/(Math.PI*2));
   if(radius>=12.33&&radius<=12.70)rim.push(a,b,c);
   else if(Math.max(ra,rb,rc)-Math.min(ra,rb,rc)>8&&beam%4===0)spokes.push(a,b,c);
   else structure.push(a,b,c);
  }
  if(!rim.length){geometry.dispose();return false;}
  geometry.setIndex([...structure,...rim,...spokes]);geometry.clearGroups();
  geometry.addGroup(0,structure.length,0);geometry.addGroup(structure.length,rim.length,1);
  geometry.addGroup(structure.length+rim.length,spokes.length,2);
  const base=rail.material,accent=base.clone(),spoke=base.clone();
  accent.name='Ferris moonlit outer rail';spoke.name='Ferris eight illuminated spokes';
  drive(accent,{glow:ferrisLight,strength:1.12});drive(spoke,{glow:ferrisLight,strength:.93});
  distantRim(accent);distantRim(spoke);
  rail.geometry=geometry;rail.material=[base,accent,spoke];
  return true;
 }
 // Each row follows a copper seam of the actual eight-panel canopy.
 function carouselCrown(){
  return Array.from({length:8},(_,panel)=>{
   const a=panel*Math.PI/4,x=Math.cos(a),z=Math.sin(a);
   return [[1.7,7.75],[2.55,7.30],[3.4,6.85],[4.35,6.375],[5.3,5.90],[6.15,5.76]]
    .map(([r,h])=>fixture([x*r,h+.075,z*r],[x*.35,1,z*.35],.131));
  }).flat();
 }
 function lightCarouselLining(root){
  const fabric=find(root,'W1_rotor-carousel__E2_cloth');
  if(!fabric?.material?.emissive)return false;
  const cloth=fabric.material.clone();cloth.name='Carousel backlit woven canopy';
  drive(cloth,{glow:0xb35846,strength:.32});fabric.material=cloth;
  return true;
 }
 function install(id,root,template){
  if(installed.has(id))return [];
  if(usesRideLightFixture(id))readFixtureTemplate(template);
  let accents=materialAccents(root,id),fixtures=0;
  const sources=[];
  const atNewSurface=(position)=>root.userData.rideScaleV5?westRideFixturePosition(id,position):position;
  const onShell=placements=>placements.map(p=>({...p,position:atNewSurface(p.position)}));
  if(id==='ride-carousel'){
   const canopy=find(root,'rotor-carousel');
   if(lightCarouselLining(root))accents++;
   fixtures+=mount(canopy,'carousel canopy',onShell(ring(48,7.035,5.42,.166,.5)),OPAL);
   fixtures+=mount(canopy,'carousel crown ribs',onShell(carouselCrown()),AMBER);
   fixtures+=mount(canopy,'carousel turntable',ring(24,6.89,.32,.069,.1),VIOLET);
   if(canopy)for(const [x,z] of [[-3.4,0],[3.4,0],[0,-3.4],[0,3.4]])
    sources.push(source(canopy,[x,4.2,z],34,11,PARK_NIGHT_LOOK.lantern));
  }else if(id==='ride-pirate'){
   const hull=find(root,'hull-pirate'),frame=find(root,'ride-pirate');
   fixtures+=mount(hull,'pirate portholes',onShell(portLights()),SEA_GLASS);
   fixtures+=mount(hull,'pirate gunwale',onShell([-1,1].flatMap(side=>Array.from({length:12},(_,i)=>{
    const x=(i-5.5)*.60,q=Math.abs(x/4);
    return fixture([x,1.84+.31*q**3,side*(.09+1.30*(1-q*q)**.38)],[0,0,side],.091);
   }))),AMBER);
   fixtures+=mount(hull,'pirate yardarm',[-1.42,-.94,-.47,0,.47,.94,1.42]
    .map(z=>fixture([0,6.21,z],[0,-1,0],.088)),AMBER);
   fixtures+=mount(frame,'pirate trestle',[-1,1].flatMap(sign=>[4.6,8.4].map(y=>
    fixture([sign*4.9*(1-(y-.5)/10.35),y,2.16],[0,0,1],.124))),AMBER);
   if(hull)sources.push(source(hull,[.65,4.45,.3],19,8,'#73bbb6'));
   if(frame)sources.push(source(frame,[0,3.75,3.3],23,9,PARK_NIGHT_LOOK.lantern));
  }else if(id==='ride-ferris'){
   fixtures+=patternFerris(root);
   if(traceFerrisRim(root))accents+=2;
  }else if(id==='ride-coaster'){
   for(const name of ['car-coaster-00-00','car-coaster-00-01']){
    const car=find(root,name);
    fixtures+=mount(car,'coaster headlamps',[-.46,.46].map(x=>fixture([x,.43,-1.07],[0,0,-1],.067)),AMBER);
    fixtures+=mount(car,'coaster tail lamps',[-.46,.46].map(x=>fixture([x,.43,1.11],[0,0,1],.063)),RED);
   }
  }else if(id==='ride-coaster-track-main'){
   const station=find(root,'W1 coaster passenger station');
   fixtures+=mount(station,'coaster platform',[-2.45,2.45].flatMap(x=>[-3.50,3.5]
    .map(z=>fixture([x,8.44,z],[0,-1,0],.17))),AMBER);
  }else if(id==='ride-drop'){
   const tower=find(root,'Park_drop-static');
   if(tower)for(const x of [-2.0,2.0])sources.push(source(tower,atNewSurface([x,5.7,2.4]),39,11,'#c4b7ed'));
  }
  if(accents||fixtures||sources.length){
   installed.add(id);
   sets.push({id,accents,fixtures,pooledSources:sources.length});
  }
  return sources;
 }
 return {
  install,
  update(nightBlend){
   if(blend===nightBlend)return;blend=nightBlend;ferrisNight.value=blend;
   for(const [material,strength] of materials)material.emissiveIntensity=strength*blend;
  },
  stats:()=>sets.map(row=>({...row})),
  dispose(){
   for(const group of assemblies)group.removeFromParent();
   lensShape?.dispose();housingShape?.dispose();
   for(const material of materials.keys())material.dispose();
   for(const {housing} of fixtureStyles.values())housing.dispose();
   assemblies.length=0;sets.length=0;materials.clear();fixtureStyles.clear();installed.clear();
  },
 };
}
