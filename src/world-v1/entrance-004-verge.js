import * as T from 'three';
import {plantGardens} from './entrance-004-gardens.js';
import {plantTrees} from './entrance-004-trees.js';
import {getGroundSurface} from '/src/world-v1/terrain-rules.js';
import {pavingFinish} from './entrance-004-finishes.js';
import {fitLand} from './entrance-004-step.js';
import {finishGateCourt} from './main-park-gate-bed.js';

// Cut a section from the actual, decoded A stones. This carries every original
// texture coordinate and vertex colour into the axial extension.
function approach(paving){
  function cut(poly,axis,line,sign){
    const kept=[];
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],da=sign*(a[axis]-line),db=sign*(b[axis]-line);
      if(da>=0)kept.push(a);
      if(da*db<0){const t=da/(da-db);kept.push(a.map((v,j)=>v+(b[j]-v)*t));}
    }
    return kept;
  }
  const root=new T.Group();root.name='002-A | paved approach';
  paving.traverse(n=>{
    if(!n.isMesh||!['Pave_Field','Pave_Transition','Pave_Trim','Pave_Joint'].includes(n.material.name))return;
    const g=n.geometry,attrs=['position',...Object.keys(g.attributes).filter(k=>k!=='position')].map(k=>[k,g.getAttribute(k)]),
      p=g.attributes.position,i=g.index,verts=[],indices=[];
    for(let j=0;j<i.count;j+=3){
      const a=i.getX(j),b=i.getX(j+1),c=i.getX(j+2),
          ax=p.getX(a),bx=p.getX(b),cx=p.getX(c),az=p.getZ(a),bz=p.getZ(b),cz=p.getZ(c);
      if(Math.max(ax,bx,cx)<-6||Math.min(ax,bx,cx)>6||Math.max(az,bz,cz)<58||Math.min(az,bz,cz)>62)continue;
      let poly=[a,b,c].map(v=>attrs.flatMap(([,at])=>Array.from({length:at.itemSize},(_,k)=>at.getComponent(v,k))));
      for(const [ax,line,side] of [[0,-6,1],[0,6,-1],[2,58,1],[2,62,-1]])poly=cut(poly,ax,line,side);
      const base=verts.length;verts.push(...poly);
      for(let k=1;k<poly.length-1;k++)indices.push(base,base+k,base+k+1);
    }
    if(!indices.length)return;
    const copy=new T.BufferGeometry();let offset=0;
    for(const [key,at] of attrs){
      copy.setAttribute(key,new T.Float32BufferAttribute(verts.flatMap(v=>v.slice(offset,offset+at.itemSize)),at.itemSize));offset+=at.itemSize;
    }
    copy.setIndex(indices);copy.computeBoundingSphere();
    for(const dz of [6,10,14,18]){
      const seg=new T.Mesh(copy,n.material);seg.name='Arrival '+n.material.name;seg.position.z=dz;seg.receiveShadow=true;root.add(seg);
    }
  });return root;
}

export function createEntranceVerge(options){
  const {scene,loader}=options,updates=[],phaseDay=[],wet={value:0};
  let group,status='pending',diagnostics={},reason,disposed=false;
  const ctx={THREE:T,camera:null,scene:null,worldScene:scene,load:async url=>(await loader.loadAsync(url)).scene,
    groundY:(x,z)=>getGroundSurface({x,y:8,z},{layer:'ground'}).height,registerUpdate:fn=>updates.push(fn)};

  async function build(parent){
    status='loading';const stage=new T.Group();ctx.scene=stage;stage.name='507 R1 A 003 entrance garden';
    const [paving,supports]=await Promise.all([ctx.load('/assets/world-v1/entrance-004/granite-a.glb'),ctx.load('/assets/world-v1/entrance-004/supports.glb')]);
    if(disposed)return;
    const mats=new Map();
    paving.traverse(n=>{if(n.isMesh){n.receiveShadow=true;for(const m of [].concat(n.material))mats.set(m.name,m);}});
    for(const m of mats.values())pavingFinish(m,wet,4);
    paving.name='002-A | full granite court';stage.add(paving,approach(paving));
    supports.userData.assetUrl='/court-gardens.glb';supports.name='003 planting supports';stage.add(supports);
    for(const n of supports.children){if(n.userData.sourceGroup==='approach'){ n.traverse(m=>{if(m.isMesh)m.material=mats.get(n.userData.pavingMaterial);});}else phaseDay.push(n);}
    supports.traverse(n=>{if(n.isMesh)n.receiveShadow=n.castShadow=true;});
    const planters=parent.children.filter(n=>/^Planter_(Both|Day|Night)$/.test(n.name));
    if(planters.length!==3)throw Error('旧花坛组数量不符 '+planters.map(n=>n.name));
    finishGateCourt(paving,planters.find(part=>part.name==='Planter_Both'));
    const oldFlowers=[];for(const part of planters)part.traverse(n=>{if(/individually.*sculpted.*flower.*bed/i.test(n.name)&&!/individually.*sculpted/i.test(n.parent?.name??''))oldFlowers.push(n);});
    if(oldFlowers.length!==2)throw Error('旧昼夜花缺组 '+oldFlowers.length);
    for(const n of oldFlowers)n.removeFromParent();
    for(const p of planters){p.position.z+=4;p.updateMatrix();p.updateMatrixWorld(true);}
    parent.add(stage);group=stage;
    const terrain=scene.getObjectByName('authored:terrain-base');
    const cutFaces=terrain ? fitLand(terrain) : 0;
    status='planting';
    const [trees,garden]=await Promise.all([plantTrees(ctx),plantGardens(ctx)]);
    garden.traverse(n=>{
      if(n.isInstancedMesh && /\/atelier-box[01]\/day\//.test(n.name))n.position.set(-1.85,.025,0);
    });
    if(disposed)return;
    stage.add(trees,garden);
    diagnostics={trees:trees.children.length,specimens:garden.userData.specimens,lawnCaps:garden.userData.authoredLawnCaps,
      retiredFlowers:oldFlowers.length,repositionedPlanters:planters.length,landingCutFaces:cutFaces,pavingMaterials:[...mats.keys()]};
    status='ready';
  }
  return {update(frame,parent){
    ctx.camera=frame.camera;
    if(status==='pending')void build(parent).catch(e=>{reason=String(e.message||e);status='failed';console.error('入口园林载入失败',e);});
    if(status!=='ready' && status!=='planting')return;
    const night=frame.nightBlend>=.48;wet.value=frame.nightBlend;
    for(const n of phaseDay)n.visible=!night;
    for(const run of updates)run(frame.reducedMotion?0:frame.time,night);
  },stats(){return {status,...diagnostics,reason};},
    dispose(){disposed=true;group?.removeFromParent();updates.length=0;}};
}
