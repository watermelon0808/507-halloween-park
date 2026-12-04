import {Box3, BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3} from 'three';
import {fitCarouselPathMouth} from './main-park-paths-view.js';
import {urnRows} from './playable-street-planting.js';
import {avenueTreeSites} from './avenue-tree-sites.js';

// Street coordinates are measured at the first walkable point on each shop's
// entrance ramp. All six authored buildings already face the promenade.
const sites = [
  ['apothecary', -5.5, -53], ['curios', 5.5, -53],
  ['clockwork', -5.5, -78], ['books', 5.5, -78],
  ['lanterns', -5.5, -103], ['tailor', 5.5, -103],
];

const displayShop = /^(?:West|East)[ _][1-5][ _]+[—-][ _]+Main[ _]Street/i;
const displaySolid = /^v5:entrance:(?:West|East) [1-5]$/;
const outdoorFurnishing = /^(?:w1:common:(?:Carved limestone planter|Promenade bench|Festoon iron mast)|festival:|main-path:(?:rest-|sign-)|w1:street-common:)/i;
// IDs and pivots from the authored park garden placement table. Each of these
// trees grew inside a moving exhibit or in the visitor view of its entrance.
const retiredTrees = {
  'midway-east': [[13,37,-132],[14,41,-142]],
  'avenue-west': [[2,-34,-147],[3,-38,-154],[5,-39,-175],[6,-69,-149]],
  'south-bank': [[0,-64,-191],[1,-69,-207],[4,28,-195],[5,39,-203]],
};
const retiredGardenSolids=new Set(Object.entries(retiredTrees).flatMap(([zone,sites])=>
  sites.flatMap(([i])=>['tree','planter'].map(tag=>'garden-'+tag+'-'+zone+'-'+i))));
const retiredStalls=[[35,-128],[-30,-180],[40,-190]];
const inRetiredStall=(x,z)=>retiredStalls.some(([cx,cz])=>Math.abs(x-cx)<3 && Math.abs(z-cz)<2.25);
// Includes the front stoops so a park bench cannot occupy the shop threshold.
export function inShopLot(x,z) {
  const ax = Math.abs(x);
  return ax >= 5.28 && ax <= 23.8 && (Math.abs(z+53)<9.4 || Math.abs(z+78)<9.4 || Math.abs(z+103)<9.4);
}
function replacesFurnishing(record) {
  const b = record.gameBounds;
  if (!b) return false;
  const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2;
  if(/^w1:common:(Market carved upright|Market real counter|Counter leg)/.test(record.id))return inRetiredStall(x,z);
  return outdoorFurnishing.test(record.id) && inShopLot(x,z);
}

// Long before there were enterable shops, outdoor furniture was baked into
// regional, seasonal and path material batches. Retire only the parts inside
// the six building lots. Existing roads, H2 models and the review branches
// keep their original geometry. This runs once per loaded GLB, before BVHs.
const outdoorPacks = new Set(['common','common-interiors-g','seasonal','festival','main-park-paths','main-park-gardens','landscape','life-common','practicals','corrections']);
const apron = new Box3(new Vector3(-24,4.01,-113),new Vector3(24,27,-43));
const stallArea=new Box3(new Vector3(-33,3.87,-193),new Vector3(43,7.95,-125));
// The mesh in the playable common pack is a material batch. These bounds are
// from the original Blender boxes (18 × 240 m, and six 12 × 19 m aprons).
const oldApronEnds = [-32.5,-51.5,-80.5,-99.5,-128.5,-147.5];
function reshapePromenade(root) {
  const mesh=root.getObjectByName('G_SHELL_common_SHARED_E2_paving_0_0');
  if(!mesh?.geometry.index || mesh.material.name!=='E2_paving')return;
  const geometry=mesh.geometry.clone(), vertices=geometry.attributes.position;
  const stale=new Uint8Array(vertices.count);
  for(let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i), z=vertices.getZ(i), absX=Math.abs(x);
    if(Math.abs(absX-9)<.04 && (Math.abs(z-38)<.04 || Math.abs(z+202)<.04)) {
      // Move the complete bevel without changing its width.
      vertices.setX(i,x-Math.sign(x)*3.5);
    }
    if((Math.abs(absX-8)<.04 || Math.abs(absX-20)<.04) && oldApronEnds.some(end=>Math.abs(z-end)<.04))stale[i]=1;
  }
  const indices=[], original=geometry.index;
  for(let i=0;i<original.count;i+=3) {
    const a=original.getX(i),b=original.getX(i+1),c=original.getX(i+2);
    if(!(stale[a]&&stale[b]&&stale[c]))indices.push(a,b,c);
  }
  vertices.needsUpdate=true;
  geometry.setIndex(indices);
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  mesh.geometry=geometry;
}

function fillUrnSoil(root) {
  // Recover the actual 24-sided lip profile from one Blender-authored urn.
  // The soil uses its existing triangulated cap, inside the limestone rim.
  const source=root.getObjectByName('G_SHELL_common_SHARED_E2_trim_0_0')?.geometry;
  if(!source?.index)return;
  const pos=source.attributes.position,ix=source.index,vertices=[];
  const inCap=i=>Math.abs(pos.getY(i)-5.16)<.006 && Math.hypot(pos.getX(i)-12.6,pos.getZ(i)+7.9)<.655;
  for(let k=0;k<ix.count;k+=3){
    const a=ix.getX(k),b=ix.getX(k+1),c=ix.getX(k+2);
    if(inCap(a)&&inCap(b)&&inCap(c))for(const i of [a,b,c])vertices.push((pos.getX(i)-12.6)*.88,0,(pos.getZ(i)+7.9)*.88);
  }
  if(!vertices.length)return;
  const cap=new BufferGeometry();cap.setAttribute('position',new Float32BufferAttribute(vertices,3));cap.computeVertexNormals();
  const soil=new MeshStandardMaterial({color:0x403029,roughness:.99});
  soil.name='Garden soil in limestone urns';
  const mesh=new InstancedMesh(cap,soil,urnRows.length*2),m=new Matrix4();let j=0;
  for(const side of [-1,1])for(const z of urnRows)mesh.setMatrixAt(j++,m.makeTranslation(12.6*side,5.164,z));
  mesh.name='Soil inside limestone urn rims';mesh.receiveShadow=true;mesh.userData.runtime_cast_shadow=false;
  mesh.computeBoundingSphere();root.add(mesh);
}
function clearStreetFurnishings(root,id) {
  const world = new Matrix4(), local = new Matrix4(), point = new Vector3(), bounds = new Box3(), tint = new Color();
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.name.startsWith('frontage-')) return;
    const g = mesh.geometry;
    if (!g?.attributes.position) return;
    if (!g.boundingBox) g.computeBoundingBox();
    if (mesh.isInstancedMesh) {
      const count = mesh.count;
      let to = 0;
      for (let i=0; i<count; i++) {
        mesh.getMatrixAt(i,local);
        world.multiplyMatrices(mesh.matrixWorld,local);
        g.boundingBox.getCenter(point).applyMatrix4(world);
        if ((inShopLot(point.x,point.z) && point.y>4 && point.y<27) ||
          (id==='common' && point.y>3.87 && point.y<7.95 && inRetiredStall(point.x,point.z))) continue;
        if (to!==i) {
          mesh.setMatrixAt(to,local);
          if(mesh.instanceColor){mesh.getColorAt(i,tint);mesh.setColorAt(to,tint);}
        }
        to++;
      }
      if (to<count) {
        mesh.count=to; mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        mesh.computeBoundingBox();mesh.computeBoundingSphere();
      }
      return;
    }
    bounds.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (!g.index || (!bounds.intersectsBox(apron) && !(id==='common'&&bounds.intersectsBox(stallArea))))return;
    const vertices=g.attributes.position, idx=g.index, marked=new Uint8Array(vertices.count);
    let markedCount=0;
    for(let i=0;i<vertices.count;i++){
      point.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld);
      const oldUrnLeaf=mesh.material?.name==='E2_leaf_green' && point.y>4.99 && point.y<5.71 &&
        Math.abs(Math.abs(point.x)-12.6)<.60 && urnRows.some(z=>Math.abs(z-point.z)<.60);
      const stall=id==='common' && point.y>3.87 && point.y<7.95 && inRetiredStall(point.x,point.z);
      if(stall || oldUrnLeaf || (point.y>4.025 && point.y<27 && inShopLot(point.x,point.z))){marked[i]=1;markedCount++;}
    }
    if(!markedCount)return;
    const indices=[],geom=new BufferGeometry();
    const groups=g.groups.length?g.groups:[{start:0,count:idx.count,materialIndex:0}];
    for(const group of groups){
      const start=indices.length;
      for(let i=group.start,end=Math.min(idx.count,i+group.count);i<end;i+=3){
        const a=idx.getX(i),b=idx.getX(i+1),c=idx.getX(i+2);
        if(!(marked[a]&&marked[b]&&marked[c]))indices.push(a,b,c);
      }
      if(g.groups.length)geom.addGroup(start,indices.length-start,group.materialIndex);
    }
    if(indices.length===idx.count)return;
    for(const [name,attribute] of Object.entries(g.attributes))geom.setAttribute(name,attribute);
    geom.setIndex(indices); geom.name=g.name; geom.boundingBox=g.boundingBox.clone();
    geom.computeBoundingSphere(); mesh.geometry=geom;
  });
}

function fitGardenBatches(root,offsets) {
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const [zone,part]=mesh.name.split('__');
    if(zone.startsWith('frontage-')){
      const offset=offsets['shop-'+zone.slice(9)+'-h2'];
      if(offset){mesh.position.x+=offset.x;mesh.position.z+=offset.z;}
      return;
    }
    const retired=retiredTrees[zone]??[];
    const replacements=part==='bark'||part==='leaf' ? avenueTreeSites[zone]??[] : [];
    if((!retired.length&&!replacements.length)||!['bark','leaf','canopy','stone'].includes(part))return;
    const g=mesh.geometry,attr=g.attributes.position,ix=g.index;
    if(!ix)return;
    const keep=[];
    for(let i=0;i<ix.count;i+=3){
      const a=ix.getX(i),b=ix.getX(i+1),c=ix.getX(i+2);
      const x=(attr.getX(a)+attr.getX(b)+attr.getX(c))/3,z=(attr.getZ(a)+attr.getZ(b)+attr.getZ(c))/3;
      if(retired.some(([,cx,cz])=>(cx-x)**2+(cz-z)**2<5.5**2))continue;
      const y=(attr.getY(a)+attr.getY(b)+attr.getY(c))/3;
      if(replacements.some(([,cx,cz,elevation])=>(cx-x)**2+(cz-z)**2<5.5**2 &&
        (part==='bark'||y>elevation+1)))continue;
      keep.push(a,b,c);
    }
    if(keep.length===ix.count)return;
    const meshData=new BufferGeometry();
    for(const [name,field] of Object.entries(g.attributes))meshData.setAttribute(name,field);
    meshData.setIndex(keep);meshData.computeBoundingSphere();meshData.computeBoundingBox();mesh.geometry=meshData;
  });
}
export function stripDisplayShops(root) {
  const old = [];
  root.traverse(node => {
    if (displayShop.test(node.name) && !displayShop.test(node.parent?.name ?? '')) old.push(node);
    if (/^Street[ _]overhead[ _]sweeps[ _](Both|Day|Night)$/i.test(node.name)) node.position.z += 64;
  });
  for (const node of old) node.removeFromParent();
}

// Blender records native coordinates as (X, north, height) while the game
// uses (X, height, -north). Leave sizes, local offsets and poses untouched.
function translate(value, offset, space = '') {
  if (Array.isArray(value)) {
    if (value.length === 3 && value.every(Number.isFinite)) {
      if (space === 'native') return [value[0] + offset.x, value[1] - offset.z, value[2]];
      if (space === 'game') return [value[0] + offset.x, value[1], value[2] + offset.z];
      return value;
    }
    return value.map(item => translate(item, offset, space));
  }
  if (!value || typeof value !== 'object') return value;
  if (Number.isFinite(value.x) && Number.isFinite(value.z) && Number.isFinite(value.y))
    return {...value, x: value.x + offset.x, z: value.z + offset.z};
  if (Number.isFinite(value.minX) && Number.isFinite(value.maxX)) {
    const b = {...value, minX: value.minX + offset.x, maxX: value.maxX + offset.x};
    if ('minN' in b) { b.minN -= offset.z; b.maxN -= offset.z; }
    if ('minZ' in b) { b.minZ += offset.z; b.maxZ += offset.z; }
    return b;
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    let coordinates = space;
    if (/Native$|^native$|^nativeVertices$|^stairsRoutes$|^operationRoutes$/.test(key)) coordinates = 'native';
    if (/^(?:game|gameVertices|position)$/.test(key)) coordinates = 'game';
    return [key, translate(item, offset, coordinates)];
  }));
}

export function sitePlayableMainStreet(data) {
  const {world, environment} = data;
  if (world.playableMainStreet) return data;
  const offsets = {}, movedRooms = new Map(), solids = new Map(), floors = new Map();
  for (const [shop, entryX, centerZ] of sites) {
    const id = 'shop-' + shop + '-h2';
    const source = world[id];
    if (!source?.room) continue;
    const offset = {x: entryX - source.room.entry.x, z: centerZ - source.room.room.z};
    offsets[id] = offset;
    const moved = {...source};
    for (const key of ['room', 'rooms', 'lightMarkers', 'colliders', 'walkSurfaces', 'actualSourceGameBounds']) {
      if (source[key]) moved[key] = translate(source[key], offset);
    }
    world[id] = moved;
    movedRooms.set(source.room.id, {room: moved.room, offset});
    for (const hit of moved.colliders) solids.set(hit.id, hit);
    for (const floor of moved.walkSurfaces) floors.set(floor.id, floor);
  }
  world.playableMainStreet = {width: 11, offsets};
  const rooms = world.indoorGamesG;
  if (rooms) rooms.rooms = rooms.rooms.map(room => movedRooms.get(room.id)?.room ?? room);
  const moveResident = resident => {
    const placement = movedRooms.get(resident.roomId);
    return placement ? {...resident, route: translate(resident.route, placement.offset)} : resident;
  };
  world.indoorResidents = (world.indoorResidents ?? []).map(moveResident);
  world.indoorDestinations = (world.indoorDestinations ?? []).map(stop => {
    const offset = offsets[stop.assetId];
    return offset ? translate(stop, offset) : stop;
  });
  for (const [key, moved] of [
    ['colliders', solids], ['dayColliders', solids], ['nightColliders', solids],
    ['walkSurfaces', floors], ['dayWalkSurfaces', floors], ['nightWalkSurfaces', floors],
  ]) {
    environment[key] = (environment[key] ?? []).filter(item => item.id!=='Recessed shop approach' && !retiredGardenSolids.has(item.id) && !displaySolid.test(item.id) && !replacesFurnishing(item)).map(item => {
      if(item.id==='Entry promenade'){
        const fitted={...item};
        for(const field of ['gameVertices','nativeVertices'])if(item[field])
          fitted[field]=item[field].map(([x,a,b])=>[Math.sign(x)*5.5,a,b]);
        return fitted;
      }
      if (/^v5:entrance:street string post /.test(item.id)) return translate(item,{x:0,z:64});
      return moved.get(item.id) ?? item;
    });
  }
  data.worldColliders = environment.colliders;
  data.walkSurfaces = environment.walkSurfaces;
  return data;
}

export function placePlayableShop(root, id, world) {
  if (world?.playableMainStreet && id === 'main-park-paths') fitCarouselPathMouth(root);
  if(world?.playableMainStreet && id==='common'){reshapePromenade(root);fillUrnSoil(root);}
  if(world?.playableMainStreet && id==='main-park-gardens')fitGardenBatches(root,world.playableMainStreet.offsets);
  if(world?.playableMainStreet && outdoorPacks.has(id))clearStreetFurnishings(root,id);
  const offset = world?.playableMainStreet?.offsets?.[id];
  if (!offset) return;
  root.position.x = offset.x;
  root.position.z = offset.z;
  root.updateMatrixWorld(true);
}
