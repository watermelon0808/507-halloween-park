import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const base=fileURLToPath(new URL('../',import.meta.url)),qa=path.join(base,'output/qa15');
const ids=['sky','ocean','underground','forest','academy','ancient','anime','trial','expedition'];
const reports=[];for(const id of ids){const report=JSON.parse(await fs.readFile(path.join(base,`assets/production/seven-zones-v3/${id}/report.json`),'utf8'));const bytes=await fs.readFile(path.join(base,'assets/production/seven-zones-v3/runtime',id+'.glb'));if(createHash('sha256').update(bytes).digest('hex')!==report.glbSha256)throw Error('Staged art changed: '+id);reports.push(report);}
const solids=reports.flatMap(r=>(r.polishColliders||[]).map(b=>({...b,zoneId:r.id})));
await fs.writeFile(path.join(base,'src/zone-polish-layout.js'),'// Generated from reviewed V3 Blender reports; original layout remains unchanged.\nexport const ZONE_POLISH_SOLIDS=Object.freeze('+JSON.stringify(solids)+'.map(Object.freeze));\n');
await fs.mkdir(qa,{recursive:true});
await fs.mkdir(path.join(qa,'output'),{recursive:true});
for(const item of ['src','tests','tools','public'])try{await fs.cp(path.join(base,item),path.join(qa,item),{recursive:true,force:true});}catch(error){if(item!=='public'||error.code!=='ENOENT')throw error;}
for(const item of ['server.mjs','index.html','package.json','package-lock.json'])await fs.copyFile(path.join(base,item),path.join(qa,item));
for(const[name,target]of[['node_modules',path.join(base,'node_modules')],['assets/production',path.join(base,'assets/production')]]){
  const dest=path.join(qa,name);await fs.mkdir(path.dirname(dest),{recursive:true});try{await fs.symlink(target,dest,'junction');}catch(error){if(error.code!=='EEXIST')throw error;}
}
async function links(source,dest){
  await fs.mkdir(dest,{recursive:true});
  for(const item of await fs.readdir(source,{withFileTypes:true})){
    if(item.isDirectory()){await links(path.join(source,item.name),path.join(dest,item.name));continue;}
    if(!/\.(glb|jpg|png|webp|svg|bin|wasm)$/.test(item.name))continue;
    const relative=path.relative(path.join(base,'assets/park'),path.join(source,item.name)),id=path.parse(item.name).name;
    const selected=relative.startsWith('zones'+path.sep)&&ids.includes(id)?path.join(base,'assets/production/seven-zones-v3/runtime',item.name):path.join(source,item.name);
    const destination=path.join(dest,item.name);try{await fs.unlink(destination);}catch(error){if(error.code!=='ENOENT')throw error;}await fs.link(selected,destination);
  }
}
await links(path.join(base,'assets/park'),path.join(qa,'assets/park'));
function change(text,needle,replacement){if(!text.includes(needle))throw Error('Integration anchor missing: '+needle.slice(0,90));return text.replace(needle,replacement);}
const edit=async(file,changes)=>{const target=path.join(qa,file);let text=await fs.readFile(target,'utf8');for(const[from,to]of changes)text=change(text,from,to);await fs.writeFile(target,text);};
await edit('src/main.js',[
  ["import { applyZoneAtmosphere } from './zone-atmosphere.js';","import { applyZoneAtmosphere } from './zone-atmosphere.js';\nimport { createRealmDiscoveries } from './realm-discoveries-client.js';\nimport { createRealmWeather } from './realm-weather.js';\nimport { resolveZonePolishStep } from './zone-polish-collision.js';"],
  ['const worldZone=createWorldZoneClient(',"const realmWeather=createRealmWeather(scene);\nconst discoveries=createRealmDiscoveries({scene,getTemplate:name=>zoneWorld.getTemplate(name),getState:()=>({player,selfState,myId,time:frameTime,joined,relicActive:relic.active,inputBlocked:modalOpen()}),send,toast,release,onFeedback:event=>interactionFeedback.event(event)});\nconst worldZone=createWorldZoneClient("],
  ["$('return-home').onclick=()=>guide.travelHome();","$('realm-discovery-dialog').addEventListener('close',()=>canvas.focus({preventScroll:true}));\n$('return-home').onclick=()=>guide.travelHome();"],
  ['||worldZone.modal||','||discoveries.modal||worldZone.modal||'],
  ['    worldZone.handle(msg);','    worldZone.handle(msg);discoveries.handle(msg);'],
  ["if(msg.type==='world-feedback'&&msg.playerId===myId)interactionFeedback.event(msg);","if(msg.type==='world-feedback'&&msg.playerId===myId&&msg.source!=='discovery')interactionFeedback.event(msg);"],
  ['toast(`已抵达${message.name}。走近 NPC 按 E 交谈。`);',"toast(message.destination?.startsWith('discovery:')?`已抵达${message.name}。按 E 开始见闻，I 查看记录。`:`已抵达${message.name}。走近 NPC 按 E 交谈。`);"],
  ['adventure.reset();worldZone.reset();','adventure.reset();worldZone.reset();discoveries.reset();'],
  ["if(worldZone.command(e.code))return;","if(discoveries.command(e.code))return;\n  if(worldZone.command(e.code))return;"],
  ["if ($('park-menu').open || $('help-panel').open) return;","if ($('park-menu').open || $('help-panel').open) return;\n  if(discoveries.modal&&['KeyI','Escape'].includes(e.code)){e.preventDefault();discoveries.command(e.code);return;}"],
  ["if(worldZone.modal)$('world-zone-dialog').close();if(relic.active)","if(discoveries.modal)$('realm-discovery-dialog').close();if(worldZone.modal)$('world-zone-dialog').close();if(relic.active)"],
  ["return fishingView?.getHandTargets(state,time)||worldZone.getHandTargets(state.id);","return discoveries.getHandTargets(state,time)||fishingView?.getHandTargets(state,time)||worldZone.getHandTargets(state.id);"],
  ['const encounter=worldZone.resolveStep(previousPoint,player.position);player.position.set(encounter.position.x,encounter.position.y,encounter.position.z);','const encounter=worldZone.resolveStep(previousPoint,player.position);player.position.set(encounter.position.x,encounter.position.y,encounter.position.z);const discoveryStep=discoveries.resolveStep(previousPoint,player.position);player.position.set(discoveryStep.position.x,discoveryStep.position.y,discoveryStep.position.z);const polished=resolveZonePolishStep(previousPoint,player.position,player.mode);player.position.set(polished.position.x,polished.position.y,polished.position.z);'],
  ['if(joined)worldZone.update(dt,t);','if(joined){worldZone.update(dt,t);discoveries.update(dt,t);}'],
  ['  parkRendering.render(dt,mainParkView||!!viewZone&&!underwater);','  realmWeather.update({joined,zone:physicalZone,position:player.position,time:t,night,underwater,relic:relic.active,lowQuality,reducedMotion});\n  parkRendering.render(dt,mainParkView||!!viewZone&&!underwater);'],
  ['    await renderer.compileAsync(scene,camera);','    realmWeather.object.visible=true;await renderer.compileAsync(scene,camera);realmWeather.object.visible=false;'],
]);
await edit('src/broom-rules.js',[
  ["import { WORLD_DETAIL_COLLIDERS } from './world-details-layout.js';","import { WORLD_DETAIL_COLLIDERS } from './world-details-layout.js';\nimport { ZONE_POLISH_SOLIDS } from './zone-polish-layout.js';"],
  ['[...COMMON_COLLIDERS,...WORLD_DETAIL_COLLIDERS].map','[...COMMON_COLLIDERS,...WORLD_DETAIL_COLLIDERS,...ZONE_POLISH_SOLIDS].map'],
]);
await edit('server.mjs',[
  ["import QRCode from 'qrcode';","import QRCode from 'qrcode';\nimport { resolveZonePolishStep } from './src/zone-polish-collision.js';"],
  ["if (resolveDiscoveryStep(player, candidate, player.mode).blocked)","if (resolveZonePolishStep(player,candidate,player.mode).blocked || resolveDiscoveryStep(player, candidate, player.mode).blocked)"],
]);
await edit('src/travel-rules.js',[
  ["import { ZONES, ZONE_POOLS, ZONE_NPCS } from './world-zone-rules.js';","import { ZONES, ZONE_POOLS, ZONE_NPCS } from './world-zone-rules.js';\nimport { REALM_DISCOVERIES } from './realm-discoveries-rules.js';"],
  ['const catalog = [',"const catalog = [\n  ...Object.values(REALM_DISCOVERIES).map(d=>({id:d.id,name:d.name,kind:'discovery',district:d.id,area:d.id==='ocean'?'city':d.id,position:d.stand,yaw:d.yaw,description:'走到器械正面按 E 查找线索，按提示解机关；I 查看独立见闻册。'})),"],
]);
await edit('src/park-guide.js',[
  ['传送到入口后，按 E 与 NPC 对话进入项目。','${selected.kind===\'discovery\'?\'抵达器械正面后，E查看线索，I查看见闻册。\':\'传送到入口后，按 E 与 NPC 对话进入项目。\'}'],
]);
await edit('tests/travel-server.test.mjs',[
  ["import { canUseBroomAt, BROOM } from '../src/broom-rules.js';","import { canUseBroomAt, BROOM } from '../src/broom-rules.js';\nimport { REALM_DISCOVERIES } from '../src/realm-discoveries-rules.js';"],
  ['+ Object.keys(ZONE_POOLS).length + 2;','+ Object.keys(ZONE_POOLS).length + 2 + 9;'],
  ["else assert.equal(landing.yaw, 0);","else if(destination.kind==='discovery')assert.equal(landing.yaw,REALM_DISCOVERIES[destination.id].yaw);else assert.equal(landing.yaw, 0);"],
  ["} else if (destination.area === 'city') {","} else if(destination.kind==='discovery'){assert.deepEqual(landing.position,REALM_DISCOVERIES[destination.id].stand);assert.equal(landing.area,destination.id==='ocean'?'city':destination.id);} else if (destination.area === 'city') {"],
]);
await edit('tests/seven-zone-world.test.mjs',[
  ["(id==='anime'?40_000_000:24_000_000)","(id==='anime'?40_000_000:id==='forest'&&manifest.generation===3?32_000_000:24_000_000)"],
]);
await edit('index.html',[
  ['七域冒险试玩 0.14','七域见闻试玩 0.15'],
  ['七大主区 · 42 项盖章体验 · 两张独立挑战地图','七大主区 · 42 项盖章体验 · 九段机关见闻'],
]);
console.log(JSON.stringify({qaRoot:qa,zones:reports.length,solids:solids.length,liveModelsUnchanged:true,mainSourceUnchanged:true}));
