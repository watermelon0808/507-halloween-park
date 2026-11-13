import { writeFileSync, mkdirSync } from 'node:fs';
import * as THREE from 'three';
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const paths={
  raft:[[0,.36,12],[10,1.1,9],[14,4.4,1],[10,5.3,-8],[0,2.65,-12],[-9,1.05,-8],[-13,.38,0],[-9,.34,9]],
  ghostcar:[[0,.45,9],[8,.45,5],[8.5,.45,-5],[0,.45,-8],[-8.5,.45,-5],[-8,.45,5]],
  glider:[[0,6,10],[11,12,5],[10,20,-6],[0,23,-10],[-11,15,-6],[-10,8,5]],
};
const result={note:'Only existing motion centerlines; no procedural scene mesh exported.',paths:{}};
for(const[id,points]of Object.entries(paths)){
  const path=new THREE.CatmullRomCurve3(points.map(p=>V(...p)),true,'centripetal');
  result.paths[id]=Array.from({length:240},(_,i)=>path.getPointAt(i/240).toArray());
}
const dir=new URL('../assets/production/expanded-rides-v1/',import.meta.url);mkdirSync(dir,{recursive:true});
writeFileSync(new URL('path-contract.json',dir),JSON.stringify(result));
