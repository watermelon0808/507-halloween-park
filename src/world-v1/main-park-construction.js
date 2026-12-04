import {Mesh,Vector3} from 'three';
import {freezeAuthoredMatrices} from './authored-transforms.js';
import {createMainParkHighland} from './main-park-highland.js';
import {createMainParkSkyDragon} from './main-park-sky-dragon.js';

export async function createMainParkConstruction({world,scene,loader,renderer,compile,prepareCameraMaterials,cameraRaycasts,lights,occluders,parkStone}) {
  const asset=id=>world.assets.find(asset=>asset.id===id);
  const dragonAsset=!world.constructionPreview&&!world.constructionDressing&&world.skyDragon&&asset(world.skyDragon.assetId);
  const moduleRequests=[];
  if(world.constructionEntrance)moduleRequests.push(import('./main-park-construction-entrance.js').then(module=>({
    controller:module.createMainParkConstructionEntrance({scene,loader,entrance:world.constructionEntrance}),
    hide:(root,id)=>module.hideLegacyConstructionEntrance(root,id,world.constructionEntrance.gameEntrance),
  })));
  if(world.constructionDressing)moduleRequests.push(import('./main-park-construction-dressing.js').then(module=>({
    controller:module.createMainParkConstructionDressing({scene,loader,flightPreview:world.constructionFlightRing}),
    hide:module.hideLegacyConstructionDressing,
  })));
  const seasonalPacks=await Promise.all(moduleRequests);
  const highland=createMainParkHighland({scene,loader,renderer,lights,rideDefs:world.rides,access:world.highlandExhibits?.access});
  const runtimeRoots=[];
  const data={};
  const inFlight=new Map();
  let state,skyDragon,disposed=false;

  // A landmark practical on the gate's west tower measured 78 cd at 9.3 m, eighteen
  // metres from the visitor's approach: it washed the jamb stone into a white bloom
  // (traced by removing lights one at a time - saturated share 0.151 -> 0.001 once
  // this one was gone). Cap practicals inside the entrance towers so they texture the
  // stone instead of flooding it.
  const ENTRANCE_LIGHT_CAP = 40;
  function entranceCandela(position, candela) {
    const insideTowerBand = Math.abs(position.x) > 8 && Math.abs(position.x) < 30 &&
      position.z > 14 && position.z < 40 && position.y > 6.5;
    return insideTowerBand ? Math.min(ENTRANCE_LIGHT_CAP, candela) : candela;
  }

  function registerLight(marker){
    if(!Array.isArray(marker.position))return;
    const position=new Vector3(...marker.position);
    lights.push({id:marker.id??'',position,color:marker.color??'#ffb46a',
      range:marker.range??14,intensity:entranceCandela(position,marker.candela??80),day:marker.dayCandela??0,
      mode:marker.mode??'night',landmark:!!marker.landmark});
  }

  async function prepare(root,{registerOcclusion=false,paving=false,gateRoot=null}={}){
    if(!root)return;
    root.updateMatrixWorld(true);
    const cameraMeshes=[];
    root.traverse(node=>{
      if(!node.isMesh)return;
      if(!node.geometry.boundingSphere)node.geometry.computeBoundingSphere();
      if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
      if(registerOcclusion&&node.userData.runtime_camera_occluder===true){occluders.push(node);cameraMeshes.push(node);}
      for(const material of [node.material].flat()){
        for(const value of Object.values(material))if(value?.isTexture)value.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);
        if(paving)parkStone.install(material);
      }
    });
    if(cameraMeshes.length)await prepareCameraMaterials(cameraMeshes,{assetId:'main-park-construction'});
    if(gateRoot){
      freezeAuthoredMatrices(gateRoot);
      const gateMeshes=[];
      gateRoot.traverse(node=>{if(node.isMesh&&node.userData.runtime_camera_occluder===true)gateMeshes.push(node);});
      await cameraRaycasts.prepare(gateMeshes,{assetId:world.constructionEntrance.gate.asset.id});
      if(!gateMeshes.length||gateMeshes.some(mesh=>mesh.raycast===Mesh.prototype.raycast)){
        throw new Error('V03 月蚀门楼相机碰撞索引未就绪');
      }
    }
    await compile(root);
  }

  async function loadGeometry(id,name,{paving=false}={}){
    const record=asset(id);
    if(!record)return;
    const {scene:root}=await loader.loadAsync(record.url);
    root.name=name;
    runtimeRoots.push(root);
    if(disposed){release(root);return;}
    root.traverse(node=>{if(node.isMesh){node.castShadow=false;node.receiveShadow=true;}});
    scene.add(root);
    await prepare(root,{paving});
    data[id]=true;
  }

  function loadNearby(id,work){
    if(data[id]||inFlight.has(id)||disposed)return;
    const task=work().catch(error=>{
      data[id]='error';
      console.warn('主园区模型加载失败',id,error);
    }).finally(()=>inFlight.delete(id));
    inFlight.set(id,task);
  }

  return {
    hideLegacy(root,id){for(const {hide} of seasonalPacks)hide(root,id,world.constructionEntrance?.gameEntrance);},
    async load(){
      await Promise.all(seasonalPacks.map(async ({controller})=>{
        const result=await controller.load();
        for(const marker of (result?.layout??controller.layout)?.lightMarkers??[])registerLight(marker);
        await prepare(result?.root??controller.root,{registerOcclusion:true,gateRoot:result?.gateRoot});
        controller.update(state??{time:0,nightBlend:0,reducedMotion:false});
      }));
      for(const marker of world['construction-routes']?.lightMarkers??[])registerLight(marker);
    },
    update(frame){
      state=frame;
      for(const {controller} of seasonalPacks)controller.update(frame);
      if(dragonAsset)loadNearby(dragonAsset.id,async()=>{
        const {scene:root}=await loader.loadAsync(dragonAsset.url);
        if(disposed){release(root);return;}
        try{
          const controller=createMainParkSkyDragon(root,world.skyDragon);
          controller.update(state);
          await prepare(root);
          if(disposed){release(root);return;}
          scene.add(root);
          runtimeRoots.push(root);
          skyDragon=controller;
          data[dragonAsset.id]=true;
        }catch(error){release(root);throw error;}
      });
      skyDragon?.update(frame);
      const z=frame.camera.position.z;
      if(z<32)loadNearby('construction-ground',()=>loadGeometry('construction-ground','MainParkConstructionGround',{paving:true}));
      if(z<-48)loadNearby('construction-routes',()=>loadGeometry('construction-routes','MainParkConstructionRoutes'));
      const highlandAsset=asset('construction-highland');
      if((!world.constructionPreview||z<-65)&&highlandAsset)loadNearby('construction-highland',async()=>{
        await highland.load(highlandAsset);
        await prepare(highland.root);
        data['construction-highland']=true;
      });
      highland.update(frame);
    },
    stats(){return {ready:true,loaded:{...data},details:seasonalPacks.map(({controller})=>controller.stats?.()),dragon:skyDragon?.stats()};},
    dispose(){disposed=true;for(const {controller} of seasonalPacks)controller.dispose();highland.dispose();for(const root of runtimeRoots)release(root);},
  };
}

function release(root){
  root.removeFromParent();
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(node=>{
    if(!node.isMesh)return;
    geometries.add(node.geometry);
    for(const material of [node.material].flat()){
      materials.add(material);
      for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
    }
  });
  for(const geometry of geometries)geometry.dispose();
  for(const material of materials)material.dispose();
  for(const texture of textures)texture.dispose();
}
