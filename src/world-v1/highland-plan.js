import {FESTIVAL_RIDES} from '../festival-rules.js';

export function registerHighlandExhibits(world, colliders, surfaces, layout, access) {
  if (!layout?.asset || !layout.centers) throw Error('高地设施布局缺失');
  const {centers} = layout;
  world.mainParkAssets ??= [];
  for (const asset of [layout.asset,access?.asset].filter(Boolean)) {
    if (!world.mainParkAssets.includes(asset.id)) world.mainParkAssets.push(asset.id);
    world.assets = [...world.assets.filter(row => row.id !== asset.id), asset];
  }
  world.highlandExhibits = {centers,access:access && {...access.asset,lightMarkers:access.lightMarkers}};
  for (const [id, position] of Object.entries(centers)) {
    const destination = 'exhibit:' + id;
    if (world.park.destinations.some(stop => stop.id === destination)) continue;
    world.park.destinations.push({id:destination,name:FESTIVAL_RIDES[id].name+' · 观赏',regionId:'common',
      position:[position[0],position[1]+.028,position[2]+18], yaw:0, brief:'免费观赏 · 沿观景步道到栏杆外看机械演出。'});
  }
  colliders.push(...(access?.colliders ?? []));
  surfaces.push(...(access?.walkSurfaces ?? []));
}
