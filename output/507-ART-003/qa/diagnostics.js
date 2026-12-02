// Appended to the local candidate map module. Diagnostic targets are discarded after readback.
window.botanicalQA = (() => {
  const isPlant = n => n.userData.art003Role === 'vegetation';
  function roots() {
    const found=[];
    scene.traverse(n=>{ if(isPlant(n)) found.push(n); });
    return found.filter(n=>{ for(let p=n.parent;p;p=p.parent) if(isPlant(p)) return false; return true; });
  }
  function meshList(visibleOnly) {
    const result=[];
    const add=n=>{if(n.isMesh) result.push(n);};
    for(const root of roots()) {
      if(visibleOnly){
        let live=true;for(let p=root;p;p=p.parent)live=live&&p.visible;
        if(live)root.traverseVisible(add);
      }else root.traverse(add);
    }
    return result;
  }
  function inventory() {
    const materials=new Set(),textures=new Map(),buffers=new Set(),geometry=new Set();
    let geometryBytes=0,instanceBytes=0;
    for(const mesh of meshList(false)){
      geometry.add(mesh.geometry);for(const m of [].concat(mesh.material))materials.add(m);
      if(mesh.isInstancedMesh) instanceBytes+=(mesh.instanceMatrix?.array.byteLength||0)+(mesh.instanceColor?.array.byteLength||0);
    }
    for(const geo of geometry) for(const a of [geo.index,...Object.values(geo.attributes)]) {
      const ar=a?.array??a?.data?.array;if(ar&&!buffers.has(ar)){buffers.add(ar);geometryBytes+=ar.byteLength;}
    }
    for(const m of materials)for(const prop of Object.values(m)){
      if(!prop?.isTexture)continue;
      const source=prop.source.uuid+':'+prop.colorSpace+':'+prop.type+':'+prop.format;
      if(textures.has(source))continue;
      const im=prop.image||{},w=im.width??0,h=im.height??0;
      let bytes=0;
      if(prop.isCompressedTexture)bytes=prop.mipmaps.reduce((s,v)=>s+(v.data?.byteLength||0),0);
      else {
        const channels=prop.format===THREE.RedFormat?1:prop.format===THREE.RGFormat?2:4;
        const unit=prop.type===THREE.FloatType?4:prop.type===THREE.HalfFloatType?2:1;
        let x=w,y=h;while(x&&y){bytes+=x*y*channels*unit;if(!prop.generateMipmaps||(x===1&&y===1))break;x=Math.max(1,x>>1);y=Math.max(1,y>>1);}
      }
      textures.set(source,{name:prop.name,width:w,height:h,bytes,mipmaps:prop.generateMipmaps});
    }
    const visible=meshList(true),on=visible.filter(m=>!m.isInstancedMesh||m.count>0);
    return {roots:roots().map(n=>n.name),materials:materials.size,liveMeshes:on.length,
      allocatedGeometries:geometry.size,instancedBatches:on.filter(n=>n.isInstancedMesh).length,
      visibleInstances:on.reduce((s,n)=>s+(n.isInstancedMesh?n.count:1),0),shadowCasterBatches:on.filter(n=>n.castShadow).length,
      textureEstimateBytes:[...textures.values()].reduce((s,t)=>s+t.bytes,0),geometryBytes,instanceBytes,
      textures:[...textures.values()],rendererMemory:{...renderer.info.memory}};
  }
  function layerCounts(){
    const w=480,h=270,clipScene=new THREE.Scene(),temps=new Map();
    const target=new THREE.WebGLRenderTarget(w,h,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false,stencilBuffer:false});
    const oldColor=renderer.getClearColor(new THREE.Color()),oldAlpha=renderer.getClearAlpha(),oldTarget=renderer.getRenderTarget();
    const saveAuto=renderer.autoClear;
    try{
      scene.updateMatrixWorld(true);
      const off=new THREE.MeshBasicMaterial({visible:false});
      for(const m of meshList(true)){
        if(m.isInstancedMesh&&m.count===0)continue;
        const mats=[].concat(m.material);
        if(mats.every(x=>!x.alphaTest&&!x.transparent&&!x.alphaMap))continue;
        const copies=mats.map(src=>{
          if(!src.alphaTest&&!src.transparent&&!src.alphaMap)return off;
          if(temps.has(src))return temps.get(src);
          const scratch=new THREE.MeshBasicMaterial({map:src.map,alphaMap:src.alphaMap,alphaTest:src.alphaTest||.01,
            side:src.side,transparent:true,forceSinglePass:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false,
            blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor});
          scratch.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <alphatest_fragment>',
            'float coverage=step(alphaTest,diffuseColor.a);').replace('#include <opaque_fragment>',
            'gl_FragColor=vec4(8.0/255.0,coverage*8.0/255.0,0.0,1.0);');};
          temps.set(src,scratch);return scratch;
        });
        const proxy=m.clone(false);
        proxy.material=Array.isArray(m.material)?copies:copies[0];proxy.castShadow=false;proxy.receiveShadow=false;
        proxy.matrixAutoUpdate=false;proxy.matrix.copy(m.matrixWorld);
        if(m.isInstancedMesh){proxy.instanceMatrix=m.instanceMatrix;proxy.instanceColor=null;proxy.count=m.count;}
        clipScene.add(proxy);
      }
      renderer.autoClear=true;renderer.setRenderTarget(target);renderer.setClearColor(0,0);renderer.render(clipScene,camera);
      const rgba=new Uint8Array(w*h*4);renderer.readRenderTargetPixels(target,0,0,w,h,rgba);
      let cards=0,kept=0,pixels=0,nonzero=0,over4=0,saturated=0;
      for(let i=0;i<rgba.length;i+=4){const c=Math.round(rgba[i]/8),k=Math.round(rgba[i+1]/8);
        cards+=c;kept+=k;if(c>0)pixels++;if(k>0)nonzero++;if(k>=4)over4++;if(c>=32)saturated++;}
      off.dispose();
      return {pixels:w*h,cardCoveredPixels:pixels,keptCoveredPixels:nonzero,cardFragments:cards,maskPassedFragments:kept,
        rejectedFraction:cards?(cards-kept)/cards:0,meanKeptLayersOnFoliagePixels:nonzero?kept/nonzero:0,
        foliagePixelsWithFourLayersOrMore:over4,saturatedPixels:saturated,
        method:'480x270 isolated visible masked meshes; no occlusion by opaque scene, clipping before bending; card / accepted fragments, saturates at 32. Camera-matched diagnostic proxy, not hardware fragment counter.'};
    }finally{renderer.setRenderTarget(oldTarget);renderer.autoClear=saveAuto;renderer.setClearColor(oldColor,oldAlpha);
      for(const m of temps.values())m.dispose();target.dispose();draw(0);}
  }
  async function shadowCost(){
    renderer.setAnimationLoop(null);
    const gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if(!ext)return {supported:false};
    const vegetation=meshList(true),original=vegetation.map(m=>m.castShadow);
    const priorUpdate=renderer.shadowMap.autoUpdate;
    async function pass(enabled){
      const pending=[],durations=[],submissions=[];let disjoint=false;
      vegetation.forEach((m,i)=>m.castShadow=enabled&&original[i]);
      for(let i=0;i<30;i++) {
        await new Promise(requestAnimationFrame);renderer.shadowMap.needsUpdate=true;
        const q=i<5?null:gl.createQuery();if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
        draw(0);
        if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(q);submissions.push(renderer.info.render.calls);}
      }
      for(let i=0;pending.length&&i<50;i++){
        await new Promise(requestAnimationFrame);
        if(gl.getParameter(ext.GPU_DISJOINT_EXT))disjoint=true;
        while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
          const q=pending.shift();durations.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(q);
        }
      }
      for(const q of pending)gl.deleteQuery(q);
      const s=durations.sort((a,b)=>a-b);return {samples:s.length,disjoint,gpuMedianMs:!disjoint?s[Math.floor(s.length*.5)]:null,gpuP95Ms:!disjoint?s[Math.floor(s.length*.95)]:null,calls:submissions[0]};
    }
    try {
      renderer.shadowMap.autoUpdate=false;
      const onA=await pass(true),off=await pass(false),onB=await pass(true);
      return {supported:true,castingBatches:original.filter(Boolean).length,onA,off,onB,
        note:'Forced shadow-map refresh at fixed camera. Includes composer draw and scene shadows. Normal gameplay caches or refreshes shadows separately.'};
    }finally{vegetation.forEach((m,i)=>m.castShadow=original[i]);renderer.shadowMap.autoUpdate=priorUpdate;renderer.shadowMap.needsUpdate=true;draw(0);}
  }
  function corridor(){
    scene.updateMatrixWorld(true);
    const meshes=meshList(true),ray=new THREE.Raycaster(),point=new THREE.Vector3(),dir=new THREE.Vector3();
    const portal=new THREE.Vector3(0,8.0,29.2),sight=[];
    for(const origin of [[0,5.714,64],[-7.9,5.714,62],[7.9,5.714,62]]){
      point.fromArray(origin);dir.copy(portal).sub(point);ray.far=dir.length();ray.set(point,dir.normalize());
      const h=ray.intersectObjects(meshes,false)[0];sight.push({origin,blockedBy:h?.object.name||null});
    }
    const blocked=[];let probes=0;
    ray.far=.36;
    for(let t=0;t<=44;t++)for(const relativeHeight of [.75,1.65]){
      path.getPointAt(t/44,point);point.y=4.064+relativeHeight;
      for(const side of [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]]){
        probes++;ray.set(point,dir.fromArray(side));const h=ray.intersectObjects(meshes,false)[0];
        if(h)blocked.push({at:point.toArray(),name:h.object.name,side,distance:h.distance});
      }
    }
    return {sightToPortal:sight,routeLengthM:path.getLength(),horizontalProbes:probes,blocked,
      note:'Bounds are camera-route probes against visible new planting. Does not simulate a character collider.'};
  }
  return {inventory,layerCounts,shadowCost,corridor};
})();
