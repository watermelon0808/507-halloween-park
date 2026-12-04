import {getWorldEnvironment} from './environment.js';
import {getWorldSurface, isWorldPoint} from './game-rules.js';
import {isInsideIndoorG} from './indoor-games-g.js';
import {createIndoorCastRouteProbe} from './park-cast.js';

const stationModels = {
  'entry-guide':'turnip-head', 'park-arrival-host':'halloween-mayor', 'moon-fisher':'hector',
  'ride:ferris':'sally', 'ride:carousel':'kitaro', 'ride:pirate':'miguel',
  'ride:coaster':'jack-skellington', 'ride:drop':'dobby',
};

// Keep the original authored service costumes and room assignments available.
// This catalogue is independent of the retired roaming cast and parade slots.
export function selectMainParkServiceCast(world, rooms) {
  const ids = new Set([...Object.values(stationModels), ...rooms.map(room => room.npcCastId)]);
  const assets = new Set((world.assets ?? []).map(asset => asset.id));
  return {characters:(world.paradeCast?.characters ?? []).filter(definition =>
    ids.has(definition.id) && assets.has(definition.assetId) && definition.art?.characterRoot &&
    (definition.locomotion ?? definition.art.locomotion ?? 'land') === 'land')};
}

function servicePosition(anchor, probe, day, night) {
  if (!isWorldPoint(anchor)) return null;
  const foot = getWorldSurface(anchor,day), nightFoot = getWorldSurface(anchor,night);
  if (!foot || !nightFoot || Math.abs(foot.height-nightFoot.height) > .06 || Math.abs(foot.height-anchor.y) > .65) return null;
  const position = {...anchor,y:foot.height};
  return probe.at(position) ? probe.root(position) : null;
}

export function installMainParkStaff(data) {
  const {world, environment, npcs} = data;
  const byId = new Map((world.parkServiceCast?.characters ?? []).map(definition => [definition.id,definition]));
  const day = getWorldEnvironment(environment,'day'), night = getWorldEnvironment(environment,'night');
  for (const npc of npcs) {
    const model = byId.get(stationModels[npc.id]);
    if (!model) continue;
    const probe = createIndoorCastRouteProbe(model,environment);
    const offsets = [{x:0,z:0},...Array.from({length:8},(_,index) => ({x:Math.sin(index*Math.PI/4)*1.25,z:Math.cos(index*Math.PI/4)*1.25}))];
    const position = offsets.map(offset => servicePosition({...npc.position,x:npc.position.x+offset.x,z:npc.position.z+offset.z},probe,day,night)).find(Boolean);
    if (!position) continue;
    Object.assign(npc,{visibleNPC:true,serviceCastId:model.id,displayPosition:position});
  }

  for (const room of world.indoorGamesG?.rooms ?? []) {
    const model = byId.get(room.npcCastId);
    if (!room.available || !model) continue;
    const probe = createIndoorCastRouteProbe(model,environment);
    const candidates = [room.npcSocket,...(room.npcWorkSockets ?? [])];
    const placement = candidates.map(socket => ({socket, position:servicePosition(socket?.position,probe,day,night)})).find(({position}) =>
      position && isInsideIndoorG(room,{position,mode:'walk'},.1));
    if (!placement) continue;
    npcs.push({id:`room-host:${room.id}`,regionId:room.regionId,roomId:room.id,
      name:`${room.name}接待员`,role:'room-host',serviceCastId:model.id,visibleNPC:true,
      position:placement.position,yaw:placement.socket.yaw,interactionRadius:2.4,
      brief:`欢迎来到${room.name}。走近工作台，按 E 查看体验项目。`,
      choices:[{id:'park-info',label:'查看体验说明'}],details:'工作台会显示开始、当前操作和费用。需要离开时，可从店门原路返回。'});
  }
}
