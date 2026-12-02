import {pavingFinish} from '/review/paving-finish.js';
import {fitWestLanding} from './ground-fit.js';

const court=(x,z)=>x>=-20.0001&&x<=20.0001&&z>=33.9999&&z<=64.0001;
const plantingArea=(x,z)=>x>=-37&&x<=36&&z>=34&&z<=83;

function filterInstances(T,mesh,reject){
  const m=new T.Matrix4(),wm=new T.Matrix4(),color=new T.Color(),p=new T.Vector3();
  const old=mesh.count;let kept=0;
  for(let i=0;i<old;i++){
    mesh.getMatrixAt(i,m);wm.multiplyMatrices(mesh.matrixWorld,m);p.setFromMatrixPosition(wm);
    if(reject(p.x,p.z))continue;
    if(kept!==i){mesh.setMatrixAt(kept,m);if(mesh.instanceColor){mesh.getColorAt(i,color);mesh.setColorAt(kept,color);}}
    kept++;
  }
  if(old===kept)return 0;
  mesh.count=kept;mesh.instanceMatrix.needsUpdate=true;
  if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.computeBoundingBox();mesh.computeBoundingSphere();return old-kept;
}

function removeOld(T,scene){
  const removed={fullSetts:0,radialMeshes:0,mortarTriangles:0,legacyBotany:[],treeInstances:0,borderInstances:0,
    boxPlants:0,retainedBoxShellParts:0,atelierSoilTriangles:0};
  scene.updateMatrixWorld(true);
  const drop=[];
  scene.traverse(n=>{
    // Only these two day flower boxes belong to the entrance. The other
    // instances of the same FlowerBox mesh stand along the frozen boulevard.
    if(n.userData.mode==='day'&&/^FlowerBox/.test(n.name)&&
       Math.abs(Math.abs(n.position.x)-7.8)<.001&&Math.abs(n.position.z-51.5)<.001){
      n.traverse(part=>{
        if(!part.isMesh)return;
        if(/oak grain tones|Planter loam|Painted festival bracket/.test(part.material.name)){
          removed.retainedBoxShellParts++;return;
        }
        drop.push(part);removed.boxPlants++;
      });
    }
    // The two atelier window boxes pack their soil and old flowers in a single
    // vertex-coloured primitive. A soil vertex is on the corner of one of the
    // two measured 0.365 × 1.13 m soil cuboids. Keep each face, including sides.
    if(n.isMesh&&n.material?.name==='Atelier leaf'&&
       /Flower trough 42.22, Flower trough 49.68/.test(n.userData.authored_features||'')){
      const g=n.geometry.clone(),p=g.attributes.position,src=g.index.array,soil=[];
      function isSoil(i){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        return Math.abs(Math.abs(x-23.25)-.1825)<.001&&
          Math.abs(Math.abs(y-4.299)-.0125)<.001&&
          [42.22,49.68].some(c=>Math.abs(Math.abs(z-c)-.565)<.001);
      }
      for(let i=0;i<src.length;i+=3){
        if(isSoil(src[i])&&isSoil(src[i+1])&&isSoil(src[i+2]))soil.push(src[i],src[i+1],src[i+2]);
      }
      g.setIndex(soil);n.geometry=g;removed.atelierSoilTriangles=soil.length/3;
    }
    if(n.name.startsWith('V5 | Staggered cut stone, course '))removed.fullSetts+=filterInstances(T,n,court);
    if(n.name==='V5 | Hand-cut bindings and radial setts — entry court'){drop.push(n);removed.radialMeshes++;}
    if(n.name==='V5 | Recessed, continuous mortar beds'){
      const g=n.geometry,pos=g.attributes.position,src=g.index.array,keep=[];
      for(let i=0;i<src.length;i+=3){
        const a=src[i],b=src[i+1],c=src[i+2];
        if([a,b,c].every(k=>court(pos.getX(k),pos.getZ(k)))){removed.mortarTriangles++;continue;}
        keep.push(a,b,c);
      }
      g.setIndex(keep);
    }
    if(n.isInstancedMesh&&n.name.startsWith('Garden trees |'))removed.treeInstances+=filterInstances(T,n,plantingArea);
    if(n.isInstancedMesh&&n.name.startsWith('Herbaceous borders |'))removed.borderInstances+=filterInstances(T,n,plantingArea);
    if(n.name.match(/individually.*sculpted.*flower.*bed/i)&&!n.parent?.name.match(/individually.*sculpted/i)){
      drop.push(n);removed.legacyBotany.push(n.name);
    }
    // court-gardens.glb contains both the BOSS pedestal and the flowerbed.
    // Only these six day materials are flower foliage, discs and petals.
    if(n.isMesh&&n.userData.season==='day'&&['boxwood','coral','foliage','honey','ivory','lilac'].includes(n.material?.name)){
      let root=n;while(root&&!root.userData.assetUrl)root=root.parent;
      if(root?.userData.assetUrl?.endsWith('/court-gardens.glb')){drop.push(n);removed.legacyBotany.push(n.name);}
    }
  });
  for(const n of drop)n.removeFromParent();
  if(removed.boxPlants!==12||removed.retainedBoxShellParts!==6||removed.atelierSoilTriangles!==24)
    throw Error('四只花箱的旧花或保留土面与实测不符：'+JSON.stringify(removed));
  if(!removed.fullSetts||!removed.radialMeshes||!removed.mortarTriangles||removed.legacyBotany.length!==8)
    throw Error('旧入口结构与登记不符：'+JSON.stringify(removed));
  return removed;
}

export async function assembleEntrance(ctx){
  const {THREE:T,scene,renderer}=ctx;
  const removed=removeOld(T,scene);
  const terrain=scene.getObjectByName('Moon Lake basin and planted park terrain');
  const down=new T.Vector3(0,-1,0), origin=new T.Vector3(),ray=new T.Raycaster();
  function groundY(x,z){origin.set(x,30,z);ray.set(origin,down);const hit=ray.intersectObject(terrain,false)[0];if(!hit)throw Error('入口地形缺失');return hit.point.y;}
  const [paving,trees,gardens]=await Promise.all([ctx.load('/review/granite.glb'),
    import('/art003/trees/entry.js'),import('/art003/gardens/entry.js')]);
  paving.updateMatrixWorld(true);
  ray.set(origin.set(-19.72,5,49.23),down);
  const step=paving.getObjectByName('Court_Step'),hit=step&&ray.intersectObject(step,false)[0];
  if(!hit||Math.abs(hit.point.y-3.824)>.02)throw Error('A 铺装首级踏步不在批准范围内');
  const landingFaces=fitWestLanding(T,terrain,hit.point.y-.002);
  const wet={value:0},mats=new Set();
  paving.traverse(n=>{if(!n.isMesh)return;n.castShadow=n.receiveShadow=true;[].concat(n.material).forEach(m=>mats.add(m));});
  mats.forEach(pavingFinish(wet,Math.min(8,renderer.capabilities.getMaxAnisotropy())));
  ctx.registerUpdate((_,night)=>{wet.value=Number(night);});
  paving.name='003 · 入口暖灰花岗岩';paving.userData.art003Role='paving';scene.add(paving);
  // The original basalt foot is R5.87 at ground, with a R6 overhanging
  // cap. Retain its original silhouette; the R6 paving conforms to its lip.
  const plantCtx={...ctx,groundY};
  const roots=await Promise.all([trees.plantTrees(plantCtx),gardens.plantGardens(plantCtx)]);
  for(const root of roots){
    if(!root?.isObject3D)throw Error('植栽模块未返回三维根节点');
    root.userData.art003Role='vegetation';if(!root.parent)scene.add(root);
  }
  scene.updateMatrixWorld(true);
  renderer.shadowMap.needsUpdate=true;
  return scene.userData.art003={removed,landingFaces};
}
