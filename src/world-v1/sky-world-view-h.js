// Authored near/far representations share exactly one visible district.
// Keep topology changes separate from atmosphere and other six regions.
export function removeLegacySkyVisualsH(gltf,id,definition,{sanitize=name=>name}={}){
 const removed=[];
 for(const entry of definition?.hideOldVisualNodes||definition?.hiddenLegacyNodes||[])if(entry.assetId===id)for(const name of entry.nodes){const node=gltf.scene.getObjectByName(sanitize(name));if(node){node.removeFromParent();removed.push(name);}}
 return removed;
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
