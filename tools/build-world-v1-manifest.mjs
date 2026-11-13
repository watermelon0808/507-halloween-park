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
 const layout=JSON.parse(fs.readFileSync(path.join(root,`assets/production/world-v1/regions/${id}/layout.json`),'utf8'));
 const art=asset(id,`assets/world-v1/regions/${id}.glb`,'region');
 const {nativeOrigin,gameOrigin,units,nativeToGame,markers,lightMarkers,authoredPaths,sharedTerrainSha256,sharedSurfaceRulesSha256}=layout;
 regions.push({id,name:names[id],nativeOrigin,gameOrigin,units,nativeToGame,markers,lightMarkers,authoredPaths,sharedTerrainSha256,sharedSurfaceRulesSha256,layoutSource:`assets/production/world-v1/regions/${id}/layout.json`,asset:art.url});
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
fs.writeFileSync(path.join(root,'assets/world-v1/world.json'),JSON.stringify(document,null,2)+'\n');
console.log(JSON.stringify({regions:regions.length,assets:assets.length,totalBytes:assets.reduce((s,a)=>s+a.bytes,0)}));
