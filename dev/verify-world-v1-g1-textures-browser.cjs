async page=>{
 const errors=[],shaderErrors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')shaderErrors.push(m.text());});
 const result=await page.evaluate(async()=>{
  const api=await fetch('/api/world').then(r=>r.json()),stage=worldV1Review.stage,ids=api.world.templateAssetIds;await Promise.all(ids.map(id=>stage.load(id)));
  const textures=new Set(),images=new Set(),byPack=[];let materials=0;
  for(const id of ids){const local=new Set();stage.packs.get(id).scene.traverse(n=>{if(!n.isMesh)return;for(const m of[n.material].flat()){materials++;for(const t of Object.values(m))if(t?.isTexture){textures.add(t);local.add(t);images.add(t.image);}}});byPack.push({id,textures:local.size});}
  return{build:api.world.build,ids,uniqueTextures:textures.size,uniqueImages:images.size,byPack,materialReferences:materials,stats:worldV1Review.stats().textures};
 });await page.waitForTimeout(600);return{...result,errors,shaderErrors,scope:'Actual frozen G1 browser GLTF loading and texture references across all8 template packs;not a VRAM/FPS measurement.'};
}
