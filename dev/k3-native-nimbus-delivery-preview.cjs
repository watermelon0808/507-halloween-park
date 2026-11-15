async (page) => {
  const errors = [], responses = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.url().endsWith('.glb')) responses.push({url: response.url(), status: response.status()}); });
  // Isolate the real glTF rendering check from the large game and its HUD.
  // This is a studio material comparison, not a gameplay/performance claim.
  await page.unroute('**/src/world-v1/client.js');
  await page.route('**/src/world-v1/client.js', route => route.fulfill({status: 200, contentType: 'text/javascript', body: ''}));
  // Use the actual private world-v1 document/Three origin. Its immutable asset
  // list intentionally does not contain the new drafts: proxy only these two
  // comparison assets from the separate loopback source host, without editing
  // the frozen build or loosening the old 0.17 server's CSP.
  await page.route('**/assets/park/player-harry-nimbus-k/**', async route => {
    const response = await route.fetch({url: route.request().url().replace('127.0.0.1:8797','127.0.0.1:8798')});
    await route.fulfill({response});
  });
  await page.setViewportSize({width: 1280, height: 800});
  await page.goto('http://127.0.0.1:8797/public/world-v1.html', {waitUntil: 'domcontentloaded'});
  await page.setContent('<!doctype html><html><head><style>html,body{margin:0;background:#141820}canvas{display:block}</style><script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script></head><body></body></html>');
  const ready = await page.evaluate(async () => {
    const THREE = await import('three');
    const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
    const {MeshoptDecoder} = await import('three/addons/libs/meshopt_decoder.module.js');
    const {RoomEnvironment} = await import('three/addons/environments/RoomEnvironment.js');
    const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
    renderer.setPixelRatio(1); renderer.setSize(1280,800);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.append(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#202630');
    const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(room, .04); scene.environment = environment.texture;
    room.dispose(); pmrem.dispose();
    const key = new THREE.DirectionalLight(0xffe2bc, 2.6); key.position.set(-2,3,-2); scene.add(key);
    const fill = new THREE.DirectionalLight(0xb4cfff, 1.2); fill.position.set(2,1,2); scene.add(fill);
    const camera = new THREE.PerspectiveCamera(36,1280/800,.01,20);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const paths = [
      '/assets/park/player-harry-nimbus-k/nimbus05-browser-source-01/nimbus-2000-flight-candidate.glb',
      '/assets/park/player-harry-nimbus-k/nimbus05-lossless-02/nimbus-2000-flight-candidate.glb'];
    const models = await Promise.all(paths.map(path => loader.loadAsync(path)));
    const materials = models.map(gltf => {
      const result=[];
      gltf.scene.traverse(object=> { if(object.isMesh) {
        object.frustumCulled=false;
        for(const material of [object.material].flat()) {
          for(const name of ['map','normalMap','roughnessMap','metalnessMap']) {
            const t=material[name]; if(!t?.image?.width) throw Error('Undecoded PBR image '+object.name+' '+name);
            t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
          }
          result.push({part:object.name,material:material.name,baseColorSpace:material.map.colorSpace,normalColorSpace:material.normalMap.colorSpace,baseSize:[material.map.image.width,material.map.image.height]});
        }
      }});
      return result;
    });
    models.forEach(gltf=>{scene.add(gltf.scene); gltf.scene.visible=false;});
    await renderer.compileAsync(scene,camera);
    const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
    window.propReview={
      draw(index,night=false,close=false){
        models.forEach((gltf,i)=>gltf.scene.visible=i===index);
        scene.background.set(night?'#101724':'#343b47');
        scene.environmentIntensity=night?.42:.9;
        key.intensity=night?1.7:2.6;fill.intensity=night?1:1.2;
        key.color.set(night?0xe8b980:0xffe2bc);
        camera.position.set(...(close?[.30,.22,-.63]:[1.5,.7,-.75]));
        camera.lookAt(...(close?[0,0,-.64]:[0,0,-.13]));
        renderer.render(scene,camera);
        const pixels=new Uint8Array(1280*800*4);
        gl.readPixels(0,0,1280,800,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return pixels;
      },
      compare(night,close){
        const source=this.draw(0,night,close), target=this.draw(1,night,close);
        let changed=0,max=0,sum=0;
        for(let i=0;i<source.length;i++){const difference=Math.abs(source[i]-target[i]);if(difference)changed++;max=Math.max(max,difference);sum+=difference;}
        return {night,close,channels:source.length,changedChannels:changed,maxChannelDifference:max,meanAbsoluteDifference:sum/source.length,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
      },
      dispose(){models.forEach(g=>g.scene.traverse(o=>{if(o.isMesh){o.geometry.dispose(); for(const m of [o.material].flat()){for(const t of Object.values(m))if(t?.isTexture)t.dispose();m.dispose();}}}));environment.dispose();renderer.dispose();document.body.replaceChildren();}
    };
    return {materials,renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),scope:'isolated studio, original exported GLB vs lossless delivery; no game-player or public switch'};
  });
  const comparisons=[];
  for(const night of [false,true])for(const close of [false,true])comparisons.push(await page.evaluate(({night,close})=>window.propReview.compare(night,close),{night,close}));
  const prefix='output/nimbus05-native-delivery-'+Date.now();
  await page.evaluate(()=>window.propReview.draw(1,false,false));await page.screenshot({path:prefix+'-day.png'});
  await page.evaluate(()=>window.propReview.draw(1,true,false));await page.screenshot({path:prefix+'-night.png'});
  await page.evaluate(()=>window.propReview.draw(1,false,true));await page.screenshot({path:prefix+'-wood-close.png'});
  await page.evaluate(()=>window.propReview.dispose());await page.unroute('**/src/world-v1/client.js');
  await page.unroute('**/assets/park/player-harry-nimbus-k/**');
  await page.goto('about:blank');
  return {ready,comparisons,responses,errors,screenshots:[prefix+'-day.png',prefix+'-night.png',prefix+'-wood-close.png'],noFrameRateClaim:true,noAvatarOrGripAcceptance:true};
}
