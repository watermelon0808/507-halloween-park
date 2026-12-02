import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const samples = [
  { id:'paving', title:'欧式方石铺装', class:'石材 / Poly Haven', label:'方石铺装', source:'./samples/paving/', note:'5 × 5 m 试片，横向为两个完整纹理周期。', angle:[0.62,0.70,0.80] },
  { id:'stairs', title:'石券台阶', class:'构件 / 实体网格', label:'石质台阶', source:'./samples/paving/stone-stairs-lod1.glb', angle:[0.80,0.62,1.12] },
  { id:'grass', title:'草丛群植', class:'植被 / Poly Haven', label:'立体草丛', source:'./samples/plant/grass-tuft.glb', angle:[.6,.51,.83] },
  { id:'flower', title:'勋章菊', class:'花卉 / Poly Haven', label:'勋章菊', source:'./samples/garden/flower-gazania-1k.glb', angle:[.29,.55,1.12] },
  { id:'lawn', title:'地被与花草', class:'草坪 / 实尺种植试样', label:'花草组合', source:'./samples/lawn/', note:'2 × 2 m 地被 · 68 簇草和 8 组勋章菊，按原尺寸排布。', angle:[.42,.58,.78] },
  { id:'tree', title:'冷杉树苗', class:'乔木 / Poly Haven', label:'冷杉', source:'./samples/tree/tree.glb', angle:[.32,.29,1.03] }
];
const params = new URLSearchParams(location.search);
const sourceTree = {...samples.find(s=>s.id==='tree'), id:'tree-source', title:'冷杉原树',
  source:'./samples/tree/source/tree-b-lod0.glb'};
const isTree = id => id === 'tree' || id === 'tree-source';
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias:true, powerPreference:'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
const lab = document.querySelector('#lab');
lab.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(34,1,.005,300);
const controls = new OrbitControls(camera,renderer.domElement);
controls.maxPolarAngle = Math.PI*.485;
controls.enableDamping = true;
controls.enablePan = false;
const sky = new THREE.HemisphereLight(0xe3edff,0xb4a994,1.40);
const sun = new THREE.DirectionalLight(0xffeed6,2.15);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
scene.add(sky,sun,sun.target);
const backdrop = new THREE.Color(0xe7ede8);
scene.background = backdrop;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400,400),
  new THREE.MeshStandardMaterial({color:0xc6c9bc,roughness:.92}));
ground.rotation.x = -Math.PI/2;
ground.receiveShadow = true;
scene.add(ground);

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
loader.setKTX2Loader(new KTX2Loader().setTranscoderPath('/three/examples/jsm/libs/basis/').detectSupport(renderer));
const objects = new Map();
let active, entry, bounds, focus, radius, sequence = 0, lightMode = 'day';
const sizes = {}, failures = {};
const message = document.querySelector('#status');

async function surface(source,repeat) {
    const maps = await Promise.all(['basecolor.jpg','normal_gl.jpg','roughness.jpg'].map(name =>
      new THREE.TextureLoader().loadAsync(source+name)));
    for (const map of maps) {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(repeat,repeat);
      map.anisotropy = Math.min(8,renderer.capabilities.getMaxAnisotropy());
    }
    maps[0].colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map:maps[0],normalMap:maps[1],roughnessMap:maps[2],roughness:1 });
}
async function build(sample) {
  const root = new THREE.Group();
  if (sample.id === 'lawn') {
    const [turf,grass,flowers] = await Promise.all([
      surface(sample.source,1),loader.loadAsync(samples.find(s=>s.id==='grass').source),
      loader.loadAsync(samples.find(s=>s.id==='flower').source)
    ]);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(2,2),turf);
    bed.rotation.x = -Math.PI/2;
    bed.position.y = .035;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2,.034,2),new THREE.MeshStandardMaterial({color:0x564a36}));
    base.position.y=.017;
    root.add(bed,base);
    grass.scene.updateMatrixWorld(true);
    const tuft = grass.scene.getObjectByProperty('isMesh',true);
    const blades = new THREE.InstancedMesh(tuft.geometry,tuft.material,68);
    const tr = new THREE.Object3D(), m = new THREE.Matrix4();
    for (let i=0;i<68;i++) {
      const t = i*2.399963, r = .91*Math.sqrt((i+.5)/68);
      tr.position.set(r*Math.cos(t),.036,r*Math.sin(t));
      tr.rotation.y=t; tr.updateMatrix();
      blades.setMatrixAt(i,m.copy(tr.matrix).multiply(tuft.matrixWorld));
    }
    root.add(blades);
    flowers.scene.updateMatrixWorld(true);
    let i=0;
    flowers.scene.traverse(node=>{
      if(!node.isMesh)return;
      const flower=new THREE.Mesh(node.geometry,node.material);
      node.matrixWorld.decompose(flower.position,flower.quaternion,flower.scale);
      const b=new THREE.Box3().setFromObject(flower,true), c=b.getCenter(new THREE.Vector3());
      const t=i*2.399963, r=.25+.055*i++;
      flower.position.add(new THREE.Vector3(r*Math.cos(t)-c.x,.036-b.min.y,r*Math.sin(t)-c.z));
      root.add(flower);
    });
  } else if (sample.id === 'paving') {
    const material = await surface(sample.source,2);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(5,5),material);
    top.rotation.x = -Math.PI/2;
    top.position.y = .10;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(5,.099,5),new THREE.MeshStandardMaterial({color:0x6b6961}));
    slab.position.y = .0495;
    root.add(top,slab);
  } else {
    const asset = (await loader.loadAsync(sample.source)).scene;
    asset.updateMatrixWorld(true);
    if (sample.id === 'grass') {
      const source = asset.getObjectByProperty('isMesh',true);
      const count = 7;
      const inst = new THREE.InstancedMesh(source.geometry,source.material,count*count);
      const tr = new THREE.Object3D(), m = new THREE.Matrix4();
      for (let i=0;i<inst.count;i++) {
        const jitter = (v) => Math.sin(v*12.9898+1.1)*.019;
        tr.position.set(((i%count)-3)*.148+jitter(i),0,(Math.floor(i/count)-3)*.148+jitter(i+7));
        tr.rotation.y = i*2.39996;
        tr.updateMatrix();
        inst.setMatrixAt(i,m.copy(tr.matrix).multiply(source.matrixWorld));
      }
      root.add(inst);
    } else { root.add(asset); }
  }
  root.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
  const box = new THREE.Box3().setFromObject(root,true);
  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x,-box.min.y+.0005,-center.z);
  // Both versions use the source trunk base. The lowest dead twigs extend into the soil.
  if (isTree(sample.id)) root.position.set(-.09004,-.00361,-.04212);
  root.visible = false;
  scene.add(root);
  return root;
}

function applyLight(mode) {
  lightMode = mode;
  document.querySelector('#day').setAttribute('aria-pressed',mode==='day');
  document.querySelector('#rake').setAttribute('aria-pressed',mode==='rake');
  const rake = mode === 'rake';
  sky.intensity = rake ? 1.05 : 1.40;
  sun.color.set(rake ? 0xffdbad : 0xffeed6);
  sun.intensity = rake ? 2.6 : 2.15;
  sun.position.set(-2.8*radius,(rake ? 1.25 : 4.1)*radius,2.3*radius);
  sun.target.position.copy(focus);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -1.6*radius;
  sc.right = sc.top = 1.6*radius;
  sc.near = .02; sc.far = radius*12;
  sc.updateProjectionMatrix();
  sun.shadow.normalBias = radius*.0009;
  sun.shadow.bias = -.00010;
}
function resetView() {
  const dir = new THREE.Vector3(...entry.angle).normalize();
  const scale = entry.id==='stairs' || isTree(entry.id) ? 3.82 : 3.08;
  const distance = radius * (camera.aspect < 1.3 ? Math.max(scale,3.42)/camera.aspect : scale);
  camera.position.copy(focus).addScaledVector(dir,distance);
  controls.target.copy(focus);
  controls.minDistance = radius*.28;
  controls.maxDistance = radius*5.2;
  controls.update();
}
async function select(id) {
  const ticket = ++sequence;
  const sample = id===sourceTree.id ? sourceTree : samples.find(x=>x.id===id) || samples[0];
  message.textContent = '正在加载三维资源…';
  try {
    if (!objects.has(sample.id)) objects.set(sample.id,build(sample));
    const model = await objects.get(sample.id);
    if (sequence!==ticket) return;
    if (active) active.visible = false;
    entry = sample;
    active = model; active.visible = true;
    bounds = new THREE.Box3().setFromObject(active,true);
    focus = bounds.getCenter(new THREE.Vector3());
    const dims = bounds.getSize(new THREE.Vector3());
    sizes[sample.id] = dims.toArray();
    radius = Math.max(.1,dims.length()*.5);
    if(isTree(sample.id)) {focus.set(0,3.78,0); radius=4.86;}
    const swap=document.querySelector('#treeVersion');
    swap.hidden=!isTree(sample.id);
    swap.textContent=sample.id===sourceTree.id ? '查看中景版' : '对照原树';
    scene.fog = new THREE.Fog(backdrop,radius*3.7,radius*7.5);
    camera.near=radius*.003; camera.far=radius*18; camera.updateProjectionMatrix();
    document.querySelector('#classification').textContent=entry.class;
    document.querySelector('#name').textContent=entry.title;
    document.querySelector('#dimensions').textContent=entry.note ||
      (entry.id==='grass' ? '49 簇实例 · ' : '') + '宽 '+dims.x.toFixed(2)+' m　高 '+dims.y.toFixed(2)+' m　深 '+dims.z.toFixed(2)+' m';
    document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===(isTree(sample.id)?'tree':sample.id)));
    resetView(); applyLight(lightMode);
    await renderer.compileAsync(scene,camera);
    if(ticket===sequence) message.textContent='';
  } catch(error) {
    failures[sample.id]=String(error);
    if(ticket===sequence) message.textContent='加载失败 · '+sample.label;
    throw error;
  }
}

for (const sample of samples) {
  const button = document.createElement('button');
  button.dataset.id = sample.id; button.textContent = sample.label;
  button.onclick = () => select(sample.id);
  document.querySelector('nav').append(button);
}
document.querySelector('#reset').onclick=resetView;
document.querySelector('#treeVersion').onclick=()=>select(entry.id==='tree' ? 'tree-source' : 'tree');
document.querySelector('#day').onclick=()=>applyLight('day');
document.querySelector('#rake').onclick=()=>applyLight('rake');
function resize() {
  const w=lab.clientWidth,h=lab.clientHeight;
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
addEventListener('resize',resize); resize();
const gl = renderer.getContext();
const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
let gpuRun = null;
function measureGpu() {
  if (!timer) return Promise.resolve({available:false});
  return new Promise(resolve=>{gpuRun={pending:[],samples:[],frames:0,submitted:0,resolve};});
}
renderer.setAnimationLoop(()=>{
  controls.update();
  renderer.info.reset();
  let query;
  if(gpuRun && gpuRun.submitted<60) {
    query=gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
    gpuRun.submitted++;
  }
  renderer.render(scene,camera);
  if(!gpuRun) return;
  if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);gpuRun.pending.push(query);}
  const run=gpuRun, disjoint=gl.getParameter(timer.GPU_DISJOINT_EXT);
  while(!disjoint && run.pending.length && gl.getQueryParameter(run.pending[0],gl.QUERY_RESULT_AVAILABLE)) {
    const q=run.pending.shift();
    run.samples.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
    gl.deleteQuery(q);
  }
  if(disjoint || ++run.frames>360 || run.samples.length===60) {
    for(const q of run.pending) gl.deleteQuery(q);
    run.samples.sort((a,b)=>a-b);
    const complete=!disjoint && run.samples.length===60;
    gpuRun=null;
    run.resolve(complete ? {available:true,frames:60,p50_ms:run.samples[30],p95_ms:run.samples[57]}
      : {available:false,reason:disjoint?'GPU_DISJOINT':'query_timeout'});
  }
});
async function measure(n=240) {
  const durations=[], rotations=controls.getAzimuthalAngle();
  const offset=camera.position.clone().sub(controls.target);
  const axis=new THREE.Vector3(0,1,0);
  let previous;
  await new Promise(done=>{
    function frame(stamp){
      if(previous!==undefined) durations.push(stamp-previous);
      previous=stamp;
      camera.position.copy(offset).applyAxisAngle(axis,Math.sin(durations.length/n*Math.PI*2)*.34).add(controls.target);
      controls.update();
      if(durations.length<n) requestAnimationFrame(frame); else done();
    }
    requestAnimationFrame(frame);
  });
  camera.position.copy(offset).add(controls.target);controls.update();
  const stats = readStats();
  durations.sort((a,b)=>a-b);
  return {...stats,frames:n,p50_ms:durations[Math.floor(n*.50)],p95_ms:durations[Math.floor(n*.95)],
    max_ms:durations[n-1],mean_fps:1000*n/durations.reduce((a,b)=>a+b,0),startingAzimuth:rotations};
}
function readStats() {
  const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info');
  return {sample:entry?.id,mode:lightMode,dimensions:sizes[entry?.id],calls:renderer.info.render.calls,
    triangles:renderer.info.render.triangles,texturesResident:renderer.info.memory.textures,
    pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight],gpu:debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),failures};
}
window.labReview={select,measure,measureGpu,applyLight,resetView,readStats,ready:select(params.get('asset'))};
