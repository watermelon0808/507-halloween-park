import fs from 'node:fs';
import path from 'node:path';

// Mirrors loadWorld() in world-v1-server.mjs without creating a server.
export function manifestEnvironment(world,root=process.cwd()){
 const json=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
 // loadWorld() keeps appearance-only manifest region records deliberately.
 // A missing colliders field reads the complete saved layout; an explicit
 // empty array remains an intentional authoritative override (JS truthiness).
 const regions=['common','sky','forest','underground','ocean','academy','ancient','anime'].map(id=>{
  const inline=Array.isArray(world.regions)?world.regions.find(r=>r.id===id):world.regions?.[id];
  return inline?.colliders?inline:json(`assets/production/world-v1/regions/${id}/layout.json`);
 });
 const ids=[...(world.park?.components||[]),...(world.life?.components||[]),...(world.streets?.components||[]),...(world.adventures?.components||[]),world.academyAdventure?.assetId,world.forestAdventure?.assetId,world.quidditch?.assetId,...Object.values(world.indoorGamesG?.assetIds||{})];
 const architecture=[...new Set(ids.filter(Boolean))].map(id=>world[id]||(id===world.academyAdventure?.assetId?world.academyAdventure.art:id===world.forestAdventure?.assetId?world.forestAdventure.art:null)).filter(Boolean);
 const colliders=[...regions.flatMap(l=>l.colliders||[]),...(json('assets/world-v1/terrain-extra-colliders.json').boxes||[]),...(world.practicals?.colliders||[]),...(world.corrections?.colliders||[])];
 const walkSurfaces=[...regions.flatMap(l=>l.walkSurfaces||[]),...(world.corrections?.walkSurfaces||[])];
 for(const id of world.seasonal?['seasonal']:['festival','icons']){colliders.push(...(world[id]?.colliders||[]));walkSurfaces.push(...(world[id]?.walkSurfaces||[]));}
 colliders.push(...(world.photoProps?.colliders||[]));
 for(const l of architecture){colliders.push(...(l.colliders||[]));walkSurfaces.push(...(l.walkSurfaces||[]));}
 const phases=[world.seasonal,...architecture].filter(Boolean),result={colliders,walkSurfaces,rides:json('assets/world-v1/rides/layout.json').rides||{}};
 for(const field of ['dayColliders','nightColliders','dayWalkSurfaces','nightWalkSurfaces'])result[field]=phases.flatMap(l=>l[field]||[]);
 return result;
}
