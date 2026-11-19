import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

import {createParkRendering} from './park-rendering.js';

const get = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
if (query.has('capture')) document.documentElement.classList.add('capture');

const labels = {idle:'站立呼吸', walk:'行走', run:'跑步', turn:'转向', cast:'抬杖施法', ride:'上帚与骑乘'};
// Presets are normalized to the actor's measured height. The Blender +Y face points to glTF -Z.
const views = {
    front:[0,.505,1.20,.014], threequarter:[-29,.505,1.20,.014], side:[90,.505,1.20,.014],
    back:[180,.505,1.20,.014], portrait:[6,.911,.26,.012], portraitSide:[73,.909,.26,.014],
    portraitQuarter:[37,.911,.265,.015], eyes:[9,.924,.095,.005],
    crown:[35,.969,.160,0], hair:[143,.91,.27,.028], collar:[-13,.765,.31,.024], ride:[64,.50,1.25,.10], grip:[-37,.516,.29,.445], gripReverse:[-85,.511,.22,0], cast:[-61,.67,.78,.08], castGrip:[-72,.789,.165,-.022], castFull:[-55,.505,1.20,.04]
};

async function init() {
    const canvas = document.querySelector('canvas');
    const renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:'high-performance', preserveDrawingBuffer:query.has('capture')});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26,1,.01,80);
    const post = createParkRendering({renderer,scene,camera,profile:{bloomThreshold:1.2,bloomStrength:.28,bloomRadius:.22,antialiasSamples:4}});
    let parkLight=false;
    const controls = new OrbitControls(camera,canvas);
    controls.minDistance = .17;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI*.94;
    const sky = new THREE.HemisphereLight();
    const sun = new THREE.DirectionalLight();
    const fill = new THREE.DirectionalLight();
    const edge = new THREE.DirectionalLight();
    scene.add(sky,sun,sun.target,fill,fill.target,edge,edge.target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera,{left:-1.6,right:1.6,top:1.9,bottom:-1.9,near:.01,far:10});
    sun.shadow.normalBias=.0016;
    sun.shadow.bias=-.00007;
    const room = new RoomEnvironment();
    // A studio softbox appears in curved reflective surfaces via the room probe.
    // The park day/night compositor supplies its own environment.
    const softbox = new THREE.Mesh(
        new THREE.PlaneGeometry(1.05,.68),
        new THREE.MeshBasicMaterial({color:new THREE.Color(40,39.2,37.6),side:THREE.DoubleSide})
    );
    softbox.position.set(-1.25,2.8,-4.5);
    softbox.lookAt(0,0,0);
    room.add(softbox);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const probe = pmrem.fromScene(room,.012);
    room.dispose();
    pmrem.dispose();

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140,140),new THREE.MeshStandardMaterial({color:'#868984',roughness:.96}));
    ground.rotation.x = -Math.PI/2;
    ground.receiveShadow = true;
    scene.add(ground);
    function lighting(mode) {
        const neutral = mode === 'neutral', night = mode === 'night';
        get('lighting').value = mode;
        parkLight=!neutral;
        post.setQuality(neutral);
        // Day/night follow world-v1/scene.js above-ground light and fog endpoints.
        const bg = neutral?'#838782':night?'#192238':'#a8b5bd';
        scene.background = new THREE.Color(bg);
        scene.fog = new THREE.FogExp2(bg,neutral?.10:night?.0026:.0007);
        if(neutral)scene.environment=probe.texture;
        scene.environmentIntensity = neutral?.28:.16;
        ground.material.color.set(neutral?'#8a8d89':night?'#5a5c65':'#8f938d');
        sky.color.set(neutral?'#eceeea':night?'#8c9fca':'#d2e3ed');
        sky.groundColor.set(neutral?'#aaa29b':night?'#6f5142':'#4c4941');
        sky.intensity=neutral?1.36:night?1.02:2.05;
        sun.target.position.set(0,.87,0);
        sun.position.copy(sun.target.position).add(neutral?new THREE.Vector3(2.2,2.7,-2.8):new THREE.Vector3(-180,344,120).normalize().multiplyScalar(4.4));
        sun.color.set(neutral?'#fff3e7':night?'#adbfdf':'#ffe4bf');
        sun.intensity=neutral?2.5:night?.64:3.1;
        fill.position.set(-2.2,2.1,-1.8);fill.color.set('#e3ebff');fill.intensity=neutral?.48:0;
        edge.position.set(-1.6,2.9,1.9);edge.color.set('#f0ece8');edge.intensity=neutral?1.75:0;
    }
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const versions = {'20':'./harry.glb','19':'./previous.glb'};
    const loaded = new Map();
    function readActor(version) {
        if (!loaded.has(version)) loaded.set(version,loader.loadAsync(versions[version]).catch(error=>{
            loaded.delete(version);
            throw error;
        }));
        return loaded.get(version);
    }
    let revision = query.get('version')==='19'?'19':'20';
    const [initialActor,broomAsset] = await Promise.all([readActor(revision),loader.loadAsync('./nimbus.glb')]);
    let actor=initialActor;
    const broom = broomAsset.scene;
    broom.position.set(0,.77,.015);
    broom.visible=false;
    scene.add(broom);
    const wandParts=[];
    const antialiased=renderer.getContext().getContextAttributes()?.antialias;
    function prepareMesh(group) {group.traverse(node=>{
        if (node.isMesh) {
            // Separate deforming hand meshes can move outside bind-pose bounds during cast.
            if(node.isSkinnedMesh) node.frustumCulled=false;
            const materials=[node.material].flat();
            for(const m of materials) {
                if(antialiased && m.alphaTest>0) m.alphaToCoverage=true;
            }
            node.castShadow=!materials.every(m=>m.transmission>0 || (m.transparent && m.opacity<.35));
            node.receiveShadow=true;
        }
        if (node.name.startsWith('Harry19_Wand')) wandParts.push(node);
    });}
    prepareMesh(broom);
    let clips,mixer;
    function mount(nextActor) {
        actor=nextActor;
        wandParts.length=0;
        prepareMesh(actor.scene);
        scene.add(actor.scene);
        clips=new Map(actor.animations.map(clip=>[clip.name.toLowerCase(),clip]));
        mixer=new THREE.AnimationMixer(actor.scene);
        get('clip').replaceChildren(new Option('静止姿态',''));
        for(const [key,clip] of clips) get('clip').add(new Option(labels[key]||clip.name,key));
    }
    let selected='',action=null,playing=false,lastTime=performance.now();
    function selectClip(key) {
        if (action) action.stop();
        action=null;
        selected=key;
        if(key) {
            action=mixer.clipAction(clips.get(key));
            action.setLoop(THREE.LoopRepeat,Infinity).reset().play();
            mixer.update(0);
        } else {
            mixer.stopAllAction();
        }
        for(const node of wandParts)node.visible=key==='cast';
        broom.visible=key==='ride';
        get('clip').value=key;
        get('time').disabled=!action;
        get('play').disabled=!action;
        get('play').textContent=playing?'暂停':'播放';
        sample(0);
    }
    function sample(seconds) {
        if (action) {
            action.time = Math.min(Math.max(seconds,0),Math.max(0,action.getClip().duration-1e-5));
            mixer.update(0);
        }
        updateTime();
    }
    function updateTime() {
        const t=action?.time??0, length=action?.getClip().duration??0;
        get('time').value=length?1000*t/length:0;
        get('readout').textContent=t.toFixed(2)+' / '+length.toFixed(2)+' s';
    }
    mount(initialActor);
    get('revision').value=revision;
    selectClip(clips.has('idle')?'idle':'');
    actor.scene.updateMatrixWorld(true);
    // Fixed metre reference from the verified R19 body. Both revisions get the exact same camera.
    const minY=.0023914442916350607, height=1.592250718031363;
    ground.position.y=minY-.002;
    let loadId=0;
    async function switchVersion(value) {
        if(!versions[value]) throw new Error('未知版本');
        const id=++loadId;
        get('revision').value=value;
        if (value===revision) {get('status').hidden=true;return;}
        const status=get('status');
        status.textContent='正在载入第 '+value+' 稿…';
        status.hidden=false;
        let next;
        try {next=await readActor(value);}
        catch(error) {
            if(id===loadId) {get('revision').value=revision;status.textContent='载入失败。'+error.message;}
            throw error;
        }
        if(id!==loadId) return;
        const clip=selected, t=action?.time??0;
        mixer.stopAllAction();
        scene.remove(actor.scene);
        action=null;
        mount(next);
        revision=value;
        selectClip(clips.has(clip)?clip:'');
        sample(t);render();
        status.hidden=true;
    }
    get('revision').onchange=e=>switchVersion(e.target.value).catch(console.error);
    function frame(key) {
        const [angle,y,span,tilt] = views[key];
        get('angle').value=key;
        const headDepth={portrait:-.076,portraitSide:-.055,portraitQuarter:-.062,eyes:-.119,crown:-.024,hair:-.028};
        const subjectZ=headDepth[key]??(key==='ride' ? -.125 : key.startsWith('grip') ? -.41 : key==='castGrip' ? -.44 : key.startsWith('cast') ? -.25 : 0);
        const subjectX=key==='castGrip'?.117:0;
        controls.target.set(subjectX,minY+height*y,subjectZ);
        const horizFit=(key==='ride' || key.startsWith('cast')) ? .94 : .82;
        const distance=height*span/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov/2)))*(camera.aspect<horizFit? horizFit/camera.aspect : 1);
        const turn=THREE.MathUtils.degToRad(angle);
        const elevation=THREE.MathUtils.degToRad(key==='crown'?61:key==='gripReverse'?63:0);
        const radius=distance*Math.cos(elevation);
        camera.position.set(subjectX+Math.sin(turn)*radius,controls.target.y+distance*Math.sin(elevation)+height*tilt,subjectZ-Math.cos(turn)*radius);
        controls.update();
        render();
    }
    function render() {if(parkLight)post.render(0,true);else renderer.render(scene,camera);}
    function resize() {
        const host=get('view');
        renderer.setSize(host.clientWidth,host.clientHeight,false);
        post.resize(host.clientWidth,host.clientHeight);
        camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);
        camera.updateProjectionMatrix();
        render();
    }
    get('lighting').onchange=e=>{lighting(e.target.value);render();};
    get('angle').onchange=e=>{
        const key=e.target.value;
        const keyClip=key.startsWith('cast')?'cast':key==='ride'||key.startsWith('grip')?'ride':'';
        if(keyClip && selected!==keyClip && clips.has(keyClip)) {
            playing=false;
            selectClip(keyClip);
            sample(clips.get(keyClip).duration*(keyClip==='cast'?.63:.55));
        }
        frame(key);
    };
    get('frame').onclick=()=>frame(get('angle').value);
    get('clip').onchange=e=>{playing=Boolean(e.target.value);selectClip(e.target.value);};
    get('time').oninput=e=>{playing=false;get('play').textContent='播放';sample(Number(e.target.value)/1000*action.getClip().duration);render();};
    get('play').onclick=()=>{playing=!playing;get('play').textContent=playing?'暂停':'播放';};
    controls.addEventListener('change',render);
    lighting('neutral');
    resize();
    new ResizeObserver(resize).observe(get('view'));
    frame('portraitQuarter');
    get('status').hidden=true;
    const frameDiagnostics = () => {
        const mats=new Map(),textures=new Map(),skeletons=new Set(),cutouts=new Map();
        let deformers=0,culledDeformers=0;
        actor.scene.traverse(n=>{
            if(n.skeleton)skeletons.add(n.skeleton);
            if(n.isSkinnedMesh){deformers++;if(n.frustumCulled)culledDeformers++;}
            for(const m of n.material?[n.material].flat():[]) {
                mats.set(m.uuid,m.name);
                if(m.alphaTest>0) cutouts.set(m.uuid,{material:m.name,threshold:m.alphaTest,coverage:m.alphaToCoverage,alphaMap:m.alphaMap?.name??m.map?.name??null});
                for(const v of Object.values(m))if(v?.isTexture)textures.set(v.uuid,{name:v.name,space:v.colorSpace,width:v.source?.data?.width,height:v.source?.data?.height});
            }
        });
        const bounds=new THREE.Box3().setFromObject(actor.scene,true);
        return {revision,three:THREE.REVISION,clips:Object.fromEntries([...clips].map(([k,v])=>[k,{duration:v.duration,tracks:v.tracks.length}])),height:bounds.max.y-bounds.min.y,minY:bounds.min.y,
            materials:[...mats.values()],textures:[...textures.values()],cutouts:[...cutouts.values()],deformers,culledDeformers,joints:[...new Set([...skeletons].flatMap(s=>s.bones.map(b=>b.name)))].length,wandNodes:wandParts.map(n=>n.name),broomSource:'/nimbus.glb',broomPosition:broom.position.toArray(),draw:renderer.info.render};
    };
    function poseSample() {
        actor.scene.updateWorldMatrix(true,true);
        const positions={};
        actor.scene.traverse(node=>{
            if (!/(HAND_SOCKET|GRIP_HELPER|BROOM_SEAT_SOCKET|HARRY_(Foot|Shin|Hand|Head|Pelvis|WandProp))/i.test(node.name)) return;
            positions[node.name]=node.getWorldPosition(new THREE.Vector3()).toArray();
        });
        return {positions,broomVisible:broom.visible,wandVisible:wandParts.some(n=>n.visible)};
    }
    // The capture harness uses the same renderer, lights, controls and action mixer as the user interface.
    window.review={frame,lighting,selectClip,sample,render,poseSample,switchVersion,diagnostics:frameDiagnostics,canvas};
    if(!query.has('capture')){
        renderer.setAnimationLoop(now=>{
            const dt=Math.min((now-lastTime)/1000,.12);lastTime=now;
            if(playing&&action){mixer.update(Math.max(0,dt));updateTime();render();}
        });
    }
}
init().catch(error=>{
    get('status').textContent='预览加载失败。'+error.message;
    console.error(error);
});
