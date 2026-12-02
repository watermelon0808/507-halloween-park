// Loaded after the common 001 review hooks. Both variants use the same world-space cameras.
shots.ringDetail=[[5.8,17.6,41.8],[0,18.8,29.45],47];
shots.capital=[[-12.7,14.4,40.9],[-8.35,15.65,29.45],45];
shots.roofDetail=[[-9.7,21.7,47],[-17.7,21.2,25.7],47];
if(shots[params.get('view')]) setShot(params.get('view'));
// Carry the chosen reference framing and season across the two review models.
for (const link of document.querySelectorAll('nav a[href^="?variant="]')) {
  link.addEventListener('click', () => {
    const url = new URL(link.href);
    url.searchParams.set('view', select.value);
    url.searchParams.set('time', isNight ? 'night' : 'day');
    link.href = url.href;
  });
}
const gateDayProbe = {applied:false};
const gateBuilt = build.then(()=>{
  if(params.get('variant')==='before')return;
  const matches=new Set(),omit=[];
  scene.traverse(n=>{
    if(!n.isMesh) return;
    for(const m of [].concat(n.material)) {
      if(m.name==='R1 | chased sun-brass · daytime eclipse bezel' || m.userData.r1_day_probe===true) {
        matches.add(m); omit.push(n);
      }
    }
  });
  if(!matches.size)throw new Error('R1 daytime ring material is absent');
  const x=0, y=18.60, z=30.25;
  const phase=isNight?'night':'day';
  setTime('day');draw(0);
  const visible=omit.map(n=>n.visible);
  omit.forEach(n=>n.visible=false);
  const target=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});
  const cube=new THREE.CubeCamera(.35,2600,target);
  cube.position.set(x,y,z);cube.updateMatrixWorld();cube.update(renderer,scene);
  const generator=new THREE.PMREMGenerator(renderer);
  const pmrem=generator.fromCubemap(target.texture);
  for(const m of matches){m.envMap=pmrem.texture;m.envMapIntensity=.82;m.needsUpdate=true;}
  omit.forEach((n,i)=>n.visible=visible[i]);
  target.dispose();generator.dispose();
  setTime(phase);draw(0);
  Object.assign(gateDayProbe,{applied:true,cubeSize:128,origin:[x,y,z],material:[...matches].map(m=>m.name)});
});
window.r1Review={
  ready:gateBuilt,
  snapshot:async(view,phase)=>{
    await gateBuilt;const meta=await gateReview.still(view,phase);
    const gate=scene.getObjectByName('507-ART-001 · 月蚀双塔门楼');
    const seasonal=[], lights=[];
    gate.traverse(n=>{
      if(n.userData.season || n.userData.mode) seasonal.push([n.name,n.userData.season||n.userData.mode,n.visible]);
      if(n.isMesh) for(const m of [].concat(n.material)) if(m.userData.night_glow && !lights.some(row=>row[0]===m.name)) lights.push([m.name,m.emissiveIntensity]);
    });
    return {...meta,seasonal,lights,dayProbe:gateDayProbe};
  }
};
