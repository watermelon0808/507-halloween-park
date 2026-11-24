// Authored near/far representations share exactly one visible district.
// Keep topology changes separate from atmosphere and other six regions.
export function removeLegacySkyVisualsH(gltf,id,definition,{sanitize=name=>name}={}){
 const removed=[];
 for(const entry of definition?.hideOldVisualNodes||definition?.hiddenLegacyNodes||[])if(entry.assetId===id)for(const name of entry.nodes){const node=gltf.scene.getObjectByName(sanitize(name));if(node){node.removeFromParent();removed.push(name);}}
 return removed;
}

// Some shared exports still contain the original sky island alongside
// ground bridges, lakes and park decorations. Use their authored identifiers.
const closedSkyNodes={
 'terrain-structures':n=>n.name.startsWith('sky-island-')||n.name==='sky-walkable-floor'||
  n.name.startsWith('W1-visual-v2-batched-')&&n.name.endsWith("'sky-rock')"),
 'terrain-water':n=>n.name==='water-sky-garden',
 seasonal:n=>n.name==='ICON_SKY_ORBIT'||n.userData.w1_region==='sky',
 festival:n=>n.userData.w1_region==='sky',
 icons:n=>n.name==='ICON_SKY_ORBIT',
 practicals:n=>n.name.startsWith('W1_PRACTICAL_sky-observatory-'),
};

export function removeClosedSkyVisuals(gltf,id,removedNames){
 if(!Object.hasOwn(closedSkyNodes,id))return [];
 const matches=closedSkyNodes[id];
 const nodes=[];gltf.scene.traverse(node=>{if(matches(node))nodes.push(node);});
 for(const node of nodes){
  if(removedNames)node.traverse(child=>removedNames.add(child.name));
  node.removeFromParent();
 }
 return nodes.map(node=>node.name);
}

// Only drop bindings for intentionally removed subtrees. Other missing
// authoring references still go through the atmosphere validator.
export function scopedSkyAtmosphere(layout,removedNames,sanitize){
 if(!removedNames.size)return layout;
 const keep=name=>!removedNames.has(sanitize(name));
 return {
  ...layout,
  animations:(layout.animations||[]).filter(def=>keep(def.node)).map(def=>def.wingNodes?{...def,wingNodes:def.wingNodes.filter(wing=>keep(wing.node))}:def),
  dayNodes:(layout.dayNodes||[]).filter(keep),
  nightNodes:(layout.nightNodes||[]).filter(keep),
 };
}

export function updateSkyVisibilityH(packs,definition,position){
 if(!definition)return null;
 const lod=definition.lod,origin=definition.origin||lod?.position||[100,100,-820];if(!lod)return null;
 const distance=Math.hypot(position.x-origin[0],position.y-origin[1],position.z-origin[2]);
 const nearIds=lod.hideNearAssets||definition.nearAssets||[],complete=nearIds.every(id=>packs.has(id));
 const near=complete&&distance<lod.switchDistance,far=packs.get(lod.farAsset);
 for(const id of nearIds){const p=packs.get(id);if(p)p.scene.visible=near;}
 if(far)far.scene.visible=!near;
 for(const id of definition.disableOldAssetIds||definition.disabledAssetIds||[]){const p=packs.get(id);if(p)p.scene.visible=false;}
 return {distance,near,nearReady:complete,farVisible:!!far&&!near};
}
