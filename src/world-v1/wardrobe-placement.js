// The shop is part of the same authored arrival model as the castle and the lake.
// Transform only its own meshes, solid walls, floors and service markers.
export const WARDROBE_SCALE = [.75,.85,.85];
export const WARDROBE_OFFSET = [23,.6,21.5];
const game = p => p.map((n,i)=>n*WARDROBE_SCALE[i]+WARDROBE_OFFSET[i]);
const native = ([x,n,h]) => {const [east,y,z]=game([x,h,-n]);return [east,-z,y];};
const oldInterior = {minX:-52.4,maxX:-35.6,minZ:23.6,maxZ:36.6,minY:3.8,maxY:6.4};
const newBounds = b => {
  const [minX,minY,minZ]=game([b.minX,b.minY,b.minZ]),[maxX,maxY,maxZ]=game([b.maxX,b.maxY,b.maxZ]);
  return {minX,minY,minZ,maxX,maxY,maxZ};
};
export const MAIN_WARDROBE = {
  bounds:newBounds(oldInterior),position:game([-41,4.025,32]),door:game([-39,4.025,37]),
  landing:game([-39,4.025,34]),portal:[-6.25,4.02,54.6],
};
export const LEGACY_WARDROBE_BOUNDS = oldInterior;

export function siteMainWardrobe(world) {
  const layout=world['arrival-landmarks'];
  if(!layout||!world.park?.wardrobe)return;
  const isShop=s=>/^(?:w1:arrival-landmarks:)?(?:Wardrobe|Atelier) /.test(s.id);
  const colliders=layout.colliders.map(c=>{
    if(!isShop(c))return c;
    const b=newBounds(c.gameBounds);
    return {...c,gameBounds:b,nativeBounds:{minX:b.minX,maxX:b.maxX,minN:-b.maxZ,maxN:-b.minZ,minH:b.minY,maxH:b.maxY}};
  });
  const fixture=(id,minX,maxX,minY,maxY,minZ,maxZ)=>({id:'w1:wardrobe-entrance:'+id,gameBounds:{minX,maxX,minY,maxY,minZ,maxZ}});
  colliders.push(fixture('direction post',-2.52,-2.18,4,6.68,54.47,54.75),
    fixture('direction sign',-3.5,-1.20,6.52,7.28,54.66,54.8),
    fixture('mirror',-9.53,-7.87,4.4,6.9,41.43,41.63));
  const walkSurfaces=layout.walkSurfaces.map(s=>isShop(s)?{...s,nativeVertices:s.nativeVertices.map(native),gameVertices:s.gameVertices.map(game)}:s);
  const lightMarkers=layout.lightMarkers.map(m=>m.id.startsWith('arrival-atelier-')?{...m,native:native(m.native),game:game(m.game)}:m);
  const markers=layout.markers.map(m=>{
    if(!m.id.startsWith('wardrobe-'))return m;
    const p=m.id==='wardrobe-npc'?MAIN_WARDROBE.position:MAIN_WARDROBE.door;
    return {...m,native:[p[0],-p[2],p[1]],game:p};
  });
  const authoredPaths=layout.authoredPaths.map(p=>p.id==='wardrobe-public-door'?{...p,nativePoints:p.nativePoints.map(native),
    clearWidth:p.clearWidth*WARDROBE_SCALE[0],clearHeight:p.clearHeight*WARDROBE_SCALE[1]}:p);
  const landmarks=layout.landmarks.map(l=>{
    if(l.id!=='wardrobe')return l;
    const b=l.nativeBounds,[XMin,NMin,HMin]=native([b.XMin,b.NMin,b.HMin]),[XMax,NMax,HMax]=native([b.XMax,b.NMax,b.HMax]);
    return {...l,nativeBounds:{XMin,XMax,NMin,NMax,HMin,HMax}};
  });
  const toNative=([x,y,z])=>[x,-z,y];
  world['arrival-landmarks']={...layout,colliders,walkSurfaces,lightMarkers,markers,authoredPaths,landmarks,
    wardrobe:{center:[-10,-47,4],width:13.5,depth:11.9,doorCenter:toNative(MAIN_WARDROBE.door),
      npcFront:toNative(MAIN_WARDROBE.position),functionality:'开放试衣'}};
  world.park.wardrobe={...world.park.wardrobe,...MAIN_WARDROBE,customizationReady:true};
  const stop=world.park.destinations?.find(d=>d.id==='wardrobe');
  if(stop)Object.assign(stop,{name:'月影换装室',position:MAIN_WARDROBE.landing,yaw:.72,brief:'入园广场左前方第一家店。进敞开的拱门，靠近月影裁缝按 E 试穿。'});
}
