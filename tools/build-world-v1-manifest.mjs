import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ids=['common','sky','ocean','underground','forest','academy','ancient','anime'];
const names={common:'暮光大街与月蚀湖',sky:'坠月天域',ocean:'沉冠海国',underground:'灰烬深城',forest:'噬影密林',academy:'黑月学院',ancient:'灯尽古都',anime:'结界之都'};
const assets=[],regions=[];
function asset(id,file,kind){
 const p=path.join(root,file);if(!fs.existsSync(p))throw new Error('Required authored asset missing: '+file);
 const bytes=fs.readFileSync(p);const entry={id,url:'/'+file,kind,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};assets.push(entry);return entry;
}
for(const id of ids){
 const localized=id==='ancient'&&fs.existsSync(path.join(root,'assets/world-v1/ancient-localized/layout.json'));
 const layoutFile=localized?'assets/world-v1/ancient-localized/layout.json':`assets/production/world-v1/regions/${id}/layout.json`;
 const layout=JSON.parse(fs.readFileSync(path.join(root,layoutFile),'utf8'));
 const art=asset(id,`assets/world-v1/regions/${id}.glb`,'region');
 const {nativeOrigin,gameOrigin,units,nativeToGame,markers,lightMarkers,authoredPaths,sharedTerrainSha256,sharedSurfaceRulesSha256}=layout;
 regions.push({id,name:names[id],nativeOrigin,gameOrigin,units,nativeToGame,markers,lightMarkers,authoredPaths,sharedTerrainSha256,sharedSurfaceRulesSha256,layoutSource:layoutFile,asset:art.url});
}
for(const id of ['base','structures','water'])asset('terrain-'+id,`assets/world-v1/terrain-${id}.glb`,'terrain');
asset('landscape','assets/world-v1/landscape.glb','landscape');
for(const id of ['ferris','carousel','pirate','coaster'])asset('ride-'+id,`assets/world-v1/rides/${id}.glb`,'ride');
asset('vfx','assets/world-v1/vfx.glb','effects');
const document={schemaVersion:1,version:'1.0-dev',status:'authored-draft; integrated visual and gameplay review pending',coordinateContract:'All GLBs already in world game coordinates X,H,-N. Never translate region origins twice.',regions,assets};
const additions=fs.existsSync(path.join(root,'assets/world-v1/seasonal/layout.json'))?['practicals','corrections','seasonal']:['practicals','corrections','festival','icons'];
for(const id of additions)if(fs.existsSync(path.join(root,`assets/world-v1/${id}/layout.json`))){document[id]=JSON.parse(fs.readFileSync(path.join(root,`assets/world-v1/${id}/layout.json`),'utf8'));asset(id,`assets/world-v1/${id}.glb`,id);}
const photoLayout=path.join(root,'assets/world-v1/user-photo/layout.json');
if(fs.existsSync(photoLayout)){
 const layout=JSON.parse(fs.readFileSync(photoLayout,'utf8'));
 document.photoProps={name:'湖畔合照打卡区',center:[-25,layout.groundY,-218],arrival:layout.arrivalGame,
  models:layout.placements.map(m=>({id:m.id,url:'/'+m.runtime,position:m.positionGame,rotationY:m.rotationY,scale:m.uniformScale})),
  colliders:layout.colliders,sourceHashes:layout.sourceHashes,streaming:layout.streaming};
 for(const model of document.photoProps.models)asset(model.id,model.url.replace(/^\//,''),'user-photo');
 document.coordinateContract+=' User-photo GLBs retain source local coordinates and use their explicit placement metadata.';
}
const architectureIds=['arrival-landmarks',...ids.filter(id=>id!=='common').map(id=>'landmark-'+id)];
const architectureLayouts=architectureIds.map(id=>path.join(root,`assets/world-v1/${id}/layout.json`));
const arrivalFile=path.join(root,'assets/world-v1/park-arrivals.json'),scenicArrivals=fs.existsSync(arrivalFile)?JSON.parse(fs.readFileSync(arrivalFile,'utf8')):{};
if(architectureLayouts.some(file=>fs.existsSync(file))){
 if(!architectureLayouts.every(file=>fs.existsSync(file)))throw new Error('The arrival and all seven regional landmark layouts must be ready before registration.');
 const marker=(layout,id,role)=>layout.markers?.find(m=>m.id===id)||layout.markers?.find(m=>m.role===role);
 const point=m=>Array.isArray(m?.game)&&m.game.length===3&&m.game.every(Number.isFinite)?m.game:null;
 for(let i=0;i<architectureIds.length;i++){
  const id=architectureIds[i],layout=JSON.parse(fs.readFileSync(architectureLayouts[i],'utf8'));
  if(layout.id!==id)throw new Error('Architectural layout id differs: '+id);
  const art=asset(id,`assets/world-v1/${id}.glb`,'park-architecture');
  if(layout.runtimeSha256!==art.sha256)throw new Error('Architectural export hash differs: '+id);
  document[id]=layout;
 }
 const entrance=document['arrival-landmarks'],spawn=point(marker(entrance,'grand-arrival-spawn','arrival'));
 if(!spawn)throw new Error('The external arrival spawn is missing.');
 const destinations=[{id:'arrival',name:'入园广场 · 月蚀迎宾城堡',assetId:'arrival-landmarks',position:spawn,regionId:'common',yaw:0},
  {id:'wardrobe',name:'入口换装室',assetId:'arrival-landmarks',position:point(marker(entrance,'wardrobe-npc','npc')),regionId:'common',yaw:1.03},
  {id:'landmark:lake',name:'湖畔天象剧场 · 大型合照',assetId:'arrival-landmarks',position:point(marker(entrance,'lake-observatory-arrival','arrival')),regionId:'common',yaw:-.72}];
 const landmarks=ids.filter(id=>id!=='common').map(regionId=>{
  const assetId='landmark-'+regionId,layout=document[assetId],scenic=scenicArrivals[assetId],arrival=scenic?.position??point(marker(layout,'landmark-arrival','arrival')),host=point(marker(layout,'landmark-host','npc'));
  if(!arrival||!host)throw new Error('Landmark arrival or host marker missing: '+regionId);
  if(!Array.isArray(arrival)||arrival.length!==3||!arrival.every(Number.isFinite))throw new Error('Invalid scenic arrival: '+regionId);
  const yaw=scenic?.yaw??layout.arrivalYaw??marker(layout,'landmark-arrival','arrival')?.yaw??0;
  if(!Number.isFinite(yaw))throw new Error('Landmark arrival heading is invalid: '+regionId);
  const landmark={id:'landmark:'+regionId,regionId,name:layout.name,assetId,position:arrival,host,photo:point(marker(layout,'landmark-photo','photo')),yaw};destinations.push(landmark);return landmark;
 });
 if(destinations.some(d=>!d.position))throw new Error('A park destination has no authored arrival.');
 document.park={components:architectureIds,arrivalSpawn:spawn,destinations,landmarks,
  wardrobe:{position:point(marker(entrance,'wardrobe-npc','npc')),door:point(marker(entrance,'wardrobe-door','entrance')),customizationReady:false},
  entranceGuide:{position:[7,4,40]},originalPhotoModelsPreserved:true,userArtApproved:false};
}
if(fs.existsSync(path.join(root,'assets/world-v1/spirits/layout.json'))){
 const layout=JSON.parse(fs.readFileSync(path.join(root,'assets/world-v1/spirits/layout.json'),'utf8'));
 const art=asset('spirits','assets/world-v1/spirits.glb','ghost-templates');
 if(layout.runtimeSha256!==art.sha256||layout.templates?.length!==8)throw new Error('Spirit templates are incomplete or their export differs.');
 document.spirits=layout;
 document.coordinateContract+=' Spirit templates use local Y-up coordinates and are positioned by absolute-time choreography.';
}
const guestIds=['noface','nyanko','hagrid'];
if(guestIds.some(id=>fs.existsSync(path.join(root,`assets/world-v1/npc-${id}/layout.json`)))){
 const placements=JSON.parse(fs.readFileSync(path.join(root,'assets/world-v1/named-npc-placements.json'),'utf8'));
 const layouts={};for(const id of guestIds){const layout=JSON.parse(fs.readFileSync(path.join(root,`assets/world-v1/npc-${id}/layout.json`),'utf8')),art=asset('npc-'+id,`assets/world-v1/npc-${id}.glb`,'named-character');if(art.sha256!==layout.runtimeSha256)throw Error('Guest export differs: '+id);layouts[id]=layout;}
 document.namedNPCs={components:guestIds.map(id=>'npc-'+id),layouts,characters:placements.characters};
 for(const d of placements.characters){d.arrival={...d.home,x:d.home.x+(d.id==='hagrid'?-1.32:1.32)};d.arrivalYaw=d.id==='hagrid'?-Math.PI/2:Math.PI/2;document.park.destinations.push({id:'npc:'+d.id,name:d.name+' · 嘉宾互动',regionId:d.regionId,assetId:d.assetId,position:[d.arrival.x,d.arrival.y,d.arrival.z],yaw:d.arrivalYaw});}
}
const lifeIds=ids.map(id=>'life-'+id);
if(lifeIds.some(id=>fs.existsSync(path.join(root,`assets/world-v1/${id}/layout.json`)))){
 document.life={components:lifeIds};document.park.destinations.push({id:'activity:duet',name:'湖畔双人共鸣钟',regionId:'common',assetId:'life-common',position:[-55,4,-188.5],yaw:0});for(const id of lifeIds){const layout=JSON.parse(fs.readFileSync(path.join(root,`assets/world-v1/${id}/layout.json`),'utf8')),art=asset(id,`assets/world-v1/${id}.glb`,'lived-in-park');if(art.sha256!==layout.runtimeSha256)throw Error('Park life export differs: '+id);document[id]=layout;}
}
fs.writeFileSync(path.join(root,'assets/world-v1/world.json'),JSON.stringify(document,null,2)+'\n');
console.log(JSON.stringify({regions:regions.length,assets:assets.length,totalBytes:assets.reduce((s,a)=>s+a.bytes,0)}));
