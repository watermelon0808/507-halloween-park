import { Matrix4, Raycaster, Vector3 } from 'three';
import { landHeight } from './grounds.js';

const CENTRE_Z = -197;
const SOURCE_RADIUS = 12;
const GARDEN_RADIUS = 15.3;

// Identical sockets serve both seasonal arrangements. The six play tables
// remain at radius 8 m, and the circular promenade runs from 9.5 m to 14 m.
const sockets = Array.from({length:8},(_,i)=>{
  const angle=(i+.5)*Math.PI/4, x=Math.cos(angle), z=Math.sin(angle);
  return {fromX:SOURCE_RADIUS*x,fromZ:CENTRE_Z+SOURCE_RADIUS*z,
    x:GARDEN_RADIUS*x,z:CENTRE_Z+GARDEN_RADIUS*z};
});

export const forumDressingPositions=Object.freeze(sockets.map(s=>Object.freeze([s.x,s.z])));

function groundLevels(scene) {
  const terrain=scene?.getObjectByName('Moon Lake basin and planted park terrain');
  if(terrain) terrain.updateWorldMatrix(true,false);
  const ray=new Raycaster(), down=new Vector3(0,-1,0);
  return sockets.map(({x,z})=>{
    if(terrain){
      ray.set(new Vector3(x,15,z),down);
      const hit=ray.intersectObject(terrain,false)[0];
      if(hit) return hit.point.y;
    }
    return landHeight(x,z);
  });
}

export function setForumDressingClearance(dressing,scene) {
  const matrix=new Matrix4(), worldMatrix=new Matrix4(), inverse=new Matrix4();
  const world=new Vector3(), local=new Vector3(), p=new Vector3();
  const groups=new Map(), dirtied=new Set();
  dressing.updateWorldMatrix(true,true);
  dressing.traverse(mesh=>{
    const kind=mesh.isInstancedMesh && /^(FlowerBox|Brazier)(?:_\d+)?$/.exec(mesh.name);
    if(!kind) return;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);
      worldMatrix.multiplyMatrices(mesh.matrixWorld,matrix);
      world.setFromMatrixPosition(worldMatrix);
      const id=sockets.findIndex(s=>Math.hypot(world.x-s.fromX,world.z-s.fromZ)<.025);
      if(id<0) continue;
      const key=kind[1]+'_'+id;
      let group=groups.get(key);
      if(!group){group={id,bottom:Infinity,members:[]};groups.set(key,group);}
      // Material primitives from a single imported object share a pivot, but
      // a leaf or live flame may be well above the lowest foot of the assembly.
      const positions=mesh.geometry.getAttribute('position');
      for(let v=0;v<positions.count;v++){
        p.fromBufferAttribute(positions,v).applyMatrix4(worldMatrix);
        group.bottom=Math.min(group.bottom,p.y);
      }
      group.members.push([mesh,i]);
    }
  });
  if(!groups.size) return;
  const heights=groundLevels(scene);
  for(const {id,bottom,members} of groups.values()){
    const seat=sockets[id], dy=heights[id]-.004-bottom;
    for(const [mesh,i] of members){
      mesh.getMatrixAt(i,matrix);
      world.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
      world.x+=seat.x-seat.fromX;world.z+=seat.z-seat.fromZ;world.y+=dy;
      local.copy(world).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
      matrix.setPosition(local);mesh.setMatrixAt(i,matrix);
      dirtied.add(mesh);
    }
  }
  for(const mesh of dirtied){
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingBox();mesh.computeBoundingSphere();
  }
}
