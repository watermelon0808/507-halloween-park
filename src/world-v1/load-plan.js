// These models are still loaded in the main park, after the gate is usable.
const mainParkBackground = new Set(['seasonal','ride-carousel','life-common','spirits','ambient-spirits-f']);

// First entry keeps the actual entrance, operating scenery and skyline.
// Remote activities are loaded when a visitor chooses or reaches that region.
export function bootstrapAssetIds(world,{includeBackground=false}={}){
 const ids=['terrain-base','terrain-structures','terrain-water','common','ride-carousel','landscape',...(world.seasonal?['practicals','corrections','seasonal']:['practicals','corrections','festival','icons']),...(world.life?.components?.includes('life-common')?['life-common']:[]),...(world.streets?.components?.includes('street-common')?['street-common']:[]),...(world.spirits?['spirits']:[]),...(world.park?.components?.includes('arrival-landmarks')?['arrival-landmarks']:[]),...(world['ambient-spirits-f']?['ambient-spirits-f']:[]),...(world.distantLandmarks||[]).map(d=>d.assetId),...(world.skyWorld?.bootstrapAssets||[])];
 if(world.mainParkPaths?.assetId)ids.push(world.mainParkPaths.assetId);
 const known=new Set(world.assets.map(a=>a.id));return[...new Set(ids)].filter(id=>known.has(id)&&(includeBackground||world.parkScope?.id!=='main'||!mainParkBackground.has(id)));
}
export function mainParkBackgroundAssetIds(world){
 if(world.parkScope?.id!=='main')return [];
 const active = new Set(bootstrapAssetIds(world,{includeBackground:true}));
 return [...mainParkBackground].filter(id=>active.has(id));
}
export function arrivalAssetIds(world,region,extra=[]){
 const known=new Set(world.assets.map(a=>a.id));
 return[...new Set([region,...extra,...(world.life?.components||[]).filter(id=>id==='life-'+region),...(world.streets?.components||[]).filter(id=>id==='street-'+region),...(world.park?.landmarks||[]).filter(l=>l.regionId===region).map(l=>l.assetId),...(region==='sky'?world.skyWorld?.nearAssets||[]:[])])].filter(id=>known.has(id));
}
export function shouldStreamRegion(region,distance,currentRegion,position){
 if(region===currentRegion)return true;
 // Surface visitors cannot see either enclosed subterranean district.
 // Their complete near scene starts while descending, or during map arrival.
 if((region==='ocean'||region==='underground')&&position.y> -3)return false;
 return distance<420;
}
export function entranceStaff(npcs,spawn=[0,4,68]){
 const p=Array.isArray(spawn)?{x:spawn[0],y:spawn[1],z:spawn[2]}:spawn;
 return npcs.filter(n=>n.regionId==='common'&&n.visibleNPC!==false&&n.role!=='named-character').sort((a,b)=>Math.hypot(a.position.x-p.x,a.position.y-p.y,a.position.z-p.z)-Math.hypot(b.position.x-p.x,b.position.y-p.y,b.position.z-p.z)||a.id.localeCompare(b.id)).slice(0,1);
}
