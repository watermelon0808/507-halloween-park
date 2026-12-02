// Runs in the v5 map module after the shared camera and R1 lighting hooks.
shots.foliage=[[-20.45,7.01,57.6],[-22.67,7.10,54.2],45];
shots.grass=[[-17.5,5.35,59],[-22.0,4.38,58],42];
shots.flowers=[[2.6,5.28,55.8],[1.7,4.77,53.5],45];
shots.bed=[[0,5.814,64.5],[0,6.82,40],39];
shots.steps=[[-22.1,5.22,51.8],[-19.4,3.99,49.6],37];
shots.sideGarden=[[-25,5.5886,61.7],[-4,13.65,33],23];
if(!select.querySelector('option[value="sideGarden"]'))select.add(new Option('园侧眼高','sideGarden'));
if(!select.querySelector('option[value="bed"]'))select.add(new Option('花坛全貌','bed'));
if(shots[params.get('view')])setShot(params.get('view'));

function entranceChecks(){
  if(params.get('variant')==='before')return {mode:'reference'};
  scene.updateMatrixWorld(true);
  const gate=scene.getObjectByName('507-ART-001 · 月蚀双塔门楼');
  const landscape=scene.getObjectByName('Moon Lake basin and planted park terrain');
  const paving=scene.getObjectByName('003 · 入口暖灰花岗岩');
  const root=scene.getObjectByName('V5 | Gate court, promenade and lunar forum');
  const radials=scene.getObjectByName('V5 | Hand-cut bindings and radial setts — entry court');
  const ray=new THREE.Raycaster(),v=new THREE.Vector3(),down=new THREE.Vector3(0,-1,0);
  const plants=[],street=[],newStone=[],gateMeshes=[];
  scene.traverse(n=>{if(n.userData.art003Role==='vegetation')plants.push(n);});
  root.traverseVisible(n=>{if(n.isMesh)street.push(n);});
  paving.traverseVisible(n=>{if(n.isMesh)newStone.push(n);});
  gate.traverseVisible(n=>{if(n.isMesh)gateMeshes.push(n);});
  const height=(x,z,meshes)=>{
    v.set(x,10,z);ray.set(v,down);ray.far=10;
    const hit=ray.intersectObjects(meshes,false)[0];
    return hit?{y:Math.round(hit.point.y*10000)/10000,surface:hit.object.name}:null;
  };
  const pairs=[];
  for(const z of [34,64])for(const x of [-3.7,-1.31,1.31,3.7]){
    const inside=height(x,z===34?z+.05:z-.05,newStone),outside=height(x,z===34?z-.05:z+.05,street);
    pairs.push({x,z,inside,outside,delta:inside&&outside?+(inside.y-outside.y).toFixed(4):null});
  }
  const west=[-22.41,-20.06,-20.01,-19.72,-19.32,-18.86].map(x=>({x,z:49.23,
    paving:height(x,49.23,newStone),soil:height(x,49.23,[landscape])}));
  const oldCover=[];
  // A small grid of deliberately off-joint sample positions complements
  // construction-source removal of the entire old rectangular mortar patch.
  for(let x=-18.2;x<20;x+=4.13)for(let z=35.1;z<64;z+=3.19){
    const hit=height(x,z,street);if(hit)oldCover.push([x,z,hit]);
  }
  const gates=[];
  for(const x of [-6.99,-6.5,-5,-3,-1,0,1,3,5,6.5,6.99])for(const h of [.02,1.65,2.15]){
    ray.set(v.set(x,4.064+h,34),new THREE.Vector3(0,0,-1));ray.far=14;
    if(ray.intersectObjects(gateMeshes,false)[0])gates.push([x,h]);
  }
  const hole=[];
  for(const [x,z] of [[0,49],[5.6,49],[-5.6,49],[0,43.4],[0,54.6]]){
    if(height(x,z,newStone))hole.push([x,z]);
  }
  return {mode:'composite',phase:isNight?'night':'day',removed:scene.userData.art003?.removed,landingFaces:scene.userData.art003?.landingFaces,
    oldEntryRadialExists:!!radials,remainingOldCourtHits:oldCover,welds:pairs,westStair:west,gateObstructions:gates,gateRays:33,numberOfPlantRoots:plants.length,
    newStoneInsideFlowerbed:hole,shadow:paving.children.filter(n=>n.receiveShadow).length,
    seasonalStatus:stats().visibleWrongSeason};
}

window.art003={
  ready:gateBuilt,snapshot:(id,phase)=>window.r1Review.snapshot(id,phase),
  entranceChecks
};
