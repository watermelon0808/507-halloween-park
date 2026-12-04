import {WARDROBE_OFFSET,WARDROBE_SCALE} from './wardrobe-placement.js';

// Bounds measured on the original editable Blender objects, before material batching.
// All three vertices must belong to the sign so adjacent window frames stay intact.
const obsoleteSigns=[
  {owner:'wardrobe',materials:['E2_wood_dark','E2_bronze','E2_ivory'],min:[-51.102,9.648,37.618],max:[-38.898,10.552,37.847]},
  {owner:'wardrobe',materials:['E2_wood_dark','E2_bronze','E2_ivory'],min:[-41.052,5.598,37.918],max:[-36.948,6.402,38.148]},
  {owner:'wardrobe',materials:['E2_trim'],min:[-53.602,4.318,37.198],max:[-34.398,4.582,37.602]},
  {owner:'forecourt',materials:['E2_wood_dark','E2_bronze','E2_ivory'],min:[-33.952,5.878,53.088],max:[-30.048,6.382,53.317]},
];
function removeSignFaces(mesh,part) {
  const geometry=mesh.geometry,position=geometry.getAttribute('position'),index=geometry.index;
  if(!index||!position)return;
  if(!geometry.boundingBox)geometry.computeBoundingBox();
  const bounds=geometry.boundingBox;
  const cuts=obsoleteSigns.filter(b=>b.owner===part&&b.materials.includes(mesh.material?.name)&&
    bounds.max.x>=b.min[0]&&bounds.min.x<=b.max[0]&&bounds.max.y>=b.min[1]&&bounds.min.y<=b.max[1]&&bounds.max.z>=b.min[2]&&bounds.min.z<=b.max[2]);
  if(!cuts.length)return;
  const inside=(i,b)=>position.getX(i)>=b.min[0]&&position.getX(i)<=b.max[0]&&
    position.getY(i)>=b.min[1]&&position.getY(i)<=b.max[1]&&position.getZ(i)>=b.min[2]&&position.getZ(i)<=b.max[2];
  const kept=[];
  for(let j=0;j<index.count;j+=3){
    const a=index.getX(j),b=index.getX(j+1),c=index.getX(j+2);
    if(!cuts.some(box=>inside(a,box)&&inside(b,box)&&inside(c,box)))kept.push(a,b,c);
  }
  if(kept.length!==index.count)geometry.setIndex(kept);
}
export function placeEntranceWardrobe(root,assetId,world) {
  if(assetId!=='arrival-landmarks'||!world.park?.wardrobe?.portal)return;
  const empty=[];
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const part=mesh.userData.arrivalGroup?.replace('arrival-','');
    if(part!=='wardrobe'&&part!=='forecourt')return;
    removeSignFaces(mesh,part);
    if(mesh.geometry.index?.count===0){empty.push(mesh);return;}
    if(part==='wardrobe'){
      mesh.position.fromArray(WARDROBE_OFFSET);
      mesh.scale.fromArray(WARDROBE_SCALE);
    }
  });
  for(const mesh of empty)mesh.removeFromParent();
}
