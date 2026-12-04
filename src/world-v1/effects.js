import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {buildFireworkScore,fireworkDrawWindow,sampleFireworkParticle,fireworkCoreVertex,fireworkCoreFragment,fireworkTrailVertex,fireworkTrailFragment,createFireworkTrails,updateFireworkTrailWindow} from './fireworks.js';
export {buildFireworkScore,fireworkDrawWindow,sampleFireworkParticle} from './fireworks.js';

const TAU = Math.PI * 2;
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const PHASE_NAMES = ['windup', 'active', 'recovery'];
const ELEMENT_KIND = { fire: 0, water: 1, lightning: 2, ice: 3, shadow: 4 };
export const VFX_QUALITY = Object.freeze({
  low: Object.freeze({ fireworks: 10000, stars: 100, trails: 10, actors: 20, particles: 128, shards: 16 }),
  medium: Object.freeze({ fireworks: 20000, stars: 160, trails: 16, actors: 20, particles: 224, shards: 24 }),
  high: Object.freeze({ fireworks: 36000, stars: 240, trails: 24, actors: 24, particles: 320, shards: 32 }),
});
export const ELEMENT_TIMINGS = Object.freeze({
  fire: Object.freeze({ windup: .55, active: 1.5, recovery: .3 }),
  water: Object.freeze({ windup: .75, active: 1.5, recovery: .35 }),
  lightning: Object.freeze({ windup: .9, active: .8, recovery: .4 }),
  ice: Object.freeze({ windup: .8, active: 1.25, recovery: .4 }),
  shadow: Object.freeze({ windup: .9, active: 1.4, recovery: .5 }),
});
const PALETTE = { fire: [1, .23, .025], water: [.08, .58, .9], lightning: [.6, .74, 1], ice: [.32, .8, 1], shadow: [.34, .09, .65] };
const IMPACT_STYLE = {
  fire:      { decalLife:.82, radius:1.32, drag:1.0, gravity:-.85, life:1.15, speedScale:.70 },
  water:     { decalLife:.86, radius:1.62, drag:.95, gravity:8.5, life:.85, speedScale:.90 },
  lightning: { decalLife:.56, radius:1.45, drag:1.5, gravity:3, life:1.21, speedScale:1 },
  ice:       { decalLife:1.08, radius:1.26, drag:1.35, gravity:7.6, life:.64, speedScale:.96 },
  shadow:    { decalLife:.8, radius:1.42, drag:2.6, gravity:-.15, life:.73, speedScale:.55 },
};
export function vfxHash(value) {
  let n = 2166136261;
  for (const c of String(value)) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}
const rand = (seed, i) => {
  let n = Math.imul(seed ^ Math.imul(i + 1, 374761393), 668265263);
  n = Math.imul(n ^ n >>> 13, 1274126177);
  return ((n ^ n >>> 16) >>> 0) / 4294967296;
};

const sparkVertex = `
  attribute vec3 aVelocity; attribute vec4 aTiming; attribute vec3 aShape;
  uniform float uTime,uScale,uMaxSize,uGain; varying vec3 vColor; varying float vAlpha;
  void main(){
    float age=uTime-aTiming.x, life=aTiming.y, t=max(0.,age);
    float travel=(1.-exp(-aTiming.z*t))/aTiming.z;
    vec3 p=position+aVelocity*travel+vec3(t*t*.13,-.5*aTiming.w*t*t,0.);
    vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
    float fade=smoothstep(0.,.055,age)*(1.-smoothstep(life*.48,life,age));
    float flicker=.78+.22*sin(age*19.+position.x*3.+aVelocity.z);
    vAlpha=fade*aShape.y*flicker*uGain; vColor=color;
    if(age<0.||age>=life||mv.z>0.)vAlpha=0.;
    gl_PointSize=clamp(aShape.x*uScale*5./max(1.,-mv.z),3.2,uMaxSize);
  }`;
const sparkFragment = `
  varying vec3 vColor; varying float vAlpha;
  void main(){ vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p);if(r>1.||vAlpha<.002)discard;
    float core=exp(-r*5.),halo=pow(1.-r,2.);
    gl_FragColor=vec4(vColor*(1.2+core*1.8),vAlpha*(core*.9+halo*.3));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const particleVertex = `
  attribute vec3 aRandom; uniform float uAge,uActiveAge,uPhase,uWeight,uRange,uScale,uKind,uSeed;
  varying vec3 vColor; varying float vAlpha;
  void main(){
    float q=fract(aRandom.x+uSeed+uActiveAge*(uKind==0.?1.1:.82));
    float a=aRandom.y*6.283185+uSeed*19.7+uAge*(uKind==4.?-3.:4.);
    float front=min(1.,max(0.,uActiveAge)*24./uRange);
    float radius=.04+q*(uKind==0.?.85:uKind==4.?1.1:.28);
    vec3 p=vec3(cos(a)*radius,sin(a)*radius,q*uRange*front);
    if(uKind==0.)p.y+=q*q*.8;
    if(uKind==1.)p.y-=q*q*.7;
    if(uKind==4.){p.x*=.6+.4*sin(q*18.-uAge*9.);p.y*=.6+.4*cos(q*17.-uAge*7.);}
    if(uPhase<.5){
      float t=fract(aRandom.x+uAge*.95);
      if(uKind==0.){
        radius=(.06+.12*aRandom.z)*(1.-.72*t);
        p=vec3(cos(a)*radius,sin(a)*radius+.20*t,.16+.08*t);
      }else if(uKind==1.){
        float curl=aRandom.y*6.283185+t*3.6;
        radius=.045+.15*(1.-t);
        p=vec3(cos(curl)*radius,sin(curl)*radius,-.06+.38*t);
      }else if(uKind==3.){
        float facet=floor(aRandom.y*6.)*1.047198;
        radius=.045+.19*(1.-t);
        p=vec3(cos(facet)*radius,sin(facet)*radius,.13+.18*t);
      }else if(uKind==4.){
        float vortex=aRandom.y*6.283185-t*4.;
        radius=.035+.21*(1.-t)*(1.-t);
        p=vec3(cos(vortex)*radius,sin(vortex)*radius,.12+.10*t);
      }else{
      float turn=fract(aRandom.x+uAge*1.25),coil=aRandom.y*6.283185+turn*2.9;
      radius=mix(.32,.035,turn)*mix(1.,.38,uWeight);
      p=vec3(cos(coil)*radius,sin(coil)*radius,.13+turn*.11);
      }
    }
    vAlpha=uWeight*(.3+.6*(1.-q));
    vColor=uKind==0.?mix(vec3(1.,.07,.005),vec3(1.,.65,.12),1.-q):uKind==1.?vec3(.08,.55,.86):uKind==2.?vec3(.65,.77,1.):uKind==3.?vec3(.3,.75,1.):vec3(.3,.06,.58);
    vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
    float size=uKind==2.?.045:uKind==4.?.12:.085;
    gl_PointSize=clamp(size*uScale/max(.2,-mv.z),1.,uKind==4.?8.:6.);
  }`;
const volumeVertex = `
  varying vec2 vUv;varying vec3 vLocal; uniform float uAge,uKind;
  void main(){vUv=uv;vec3 p=position;float q=position.z;
    p.xy+=vec2(sin(q*19.-uAge*14.),cos(q*15.-uAge*11.))*q*.09;
    if(uKind==1.)p.y-=q*q*.45;vLocal=p;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const volumeFragment = `
  varying vec2 vUv;varying vec3 vLocal; uniform float uAge,uKind,uWeight;
  float noise(vec2 p){return sin(p.x*2.7+sin(p.y*1.7))*sin(p.y*2.3+sin(p.x*1.9))*.5+.5;}
  void main(){float q=vLocal.z;float n=noise(vec2(vUv.x*19.,q*16.-uAge*6.));
    float edge=smoothstep(0.,.025,q)*(1.-smoothstep(.7,1.,q));
    float ribbon=pow(.5+.5*sin(vUv.x*37.+q*39.-uAge*15.),5.);
    vec3 c=uKind==0.?mix(vec3(1.,.035,.003),vec3(1.,.25,.03),n):uKind==1.?mix(vec3(.015,.16,.32),vec3(.22,.65,.8),ribbon):mix(vec3(.012,.004,.03),vec3(.2,.015,.32),ribbon*.5);
    float a=edge*uWeight*(uKind==0.?smoothstep(.35,.78,n)*.42:uKind==1.?.12+ribbon*.2:.19+ribbon*.19);
    if(a<.012)discard;gl_FragColor=vec4(c,a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
const instanceVertex = `
  attribute vec3 aRandom; uniform float uAge,uRange,uWeight,uKind,uSeed;
  varying float vLight;
  vec3 bolt(float q,float branch){
    float f=floor(uAge*23.);float e=sin(q*3.14159);
    return vec3(sin(q*83.+f*9.+branch*7.)*e*.32+branch*q*.4,cos(q*71.+f*6.+branch)*e*.23+branch*q*.22,q*uRange);
  }
  void main(){vec3 p;
    if(uKind<2.5){
      float branch=floor(aRandom.x/32.);float j=mod(aRandom.x,32.);float q0=j/32.,q1=(j+1.)/32.;
      if(branch>0.){q0=.2+q0*.55;q1=.2+q1*.55;}
      vec3 a=bolt(q0,branch),b=bolt(q1,branch),d=normalize(b-a);
      vec3 right=normalize(cross(d,vec3(0.,1.,0.))),up=cross(right,d);
      p=a+right*position.x*(branch>0.?.018:.045)+up*position.y*(branch>0.?.018:.045)+(b-a)*position.z;
      vLight=branch>0.?.35:.85;
    }else{
      float q=fract(aRandom.y+uSeed+uAge*.65);float a=aRandom.z*6.283185+uSeed*19.7+uAge*1.8;
      p=position*vec3(.12,.12,.48)+vec3(cos(a)*q*.7,sin(a)*q*.7,q*uRange);
      vLight=.6+.4*aRandom.y;
    }
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const instanceFragment = `
  uniform float uKind,uWeight;varying float vLight;
  void main(){gl_FragColor=vec4(uKind<2.5?vec3(.46,.64,1.)*vLight:vec3(.16,.55,.8)*vLight,uWeight*.72);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function shader(vertexShader, fragmentShader, uniforms, additive = true) {
  return new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, vertexColors: true,
    transparent: true, depthWrite: false, depthTest: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.FrontSide, toneMapped: true });
}
function particleGeometry(count, seed) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(count * 3);
  for (let i = 0; i < a.length; i++) a[i] = rand(seed, i);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aRandom', new THREE.BufferAttribute(a, 3));
  return g;
}
function instancedGeometry(source, count, seed, bolts = false) {
  const g = new THREE.InstancedBufferGeometry();g.index = source.index;
  for (const name of Object.keys(source.attributes)) g.setAttribute(name, source.attributes[name]);
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) data.set([bolts ? i : rand(seed, i * 3), rand(seed, i * 3 + 1), rand(seed, i * 3 + 2)], i * 3);
  g.setAttribute('aRandom', new THREE.InstancedBufferAttribute(data, 3));g.instanceCount = count;
  return g;
}

/** All times are absolute seconds, in the same clock domain as actor actions. */
export function createWorldEffects(scene, { quality = 'high', reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false, seed = 'world-v1', maxLights = 0 } = {}) {
  if (!scene?.add) throw new TypeError('A Three.js scene or group is required');
  quality = Object.hasOwn(VFX_QUALITY, quality) ? quality : 'medium';
  const q = VFX_QUALITY[quality], root = new THREE.Group();root.name = 'WORLD_V1_EFFECTS';scene.add(root);
  const slots = [], impacts = [], activeSlots = [], activeImpacts = [], launchers = [], seen = new Map(), art = {}, owned = new Set();
  const forward = new THREE.Vector3(0, 0, 1), aimVector = new THREE.Vector3();
  let disposed = false, clock = -Infinity, promise, score, show, scale = 700, prewarmed = false, profiling = false;
  const cpu = { frames: 0, last: 0, total: 0, max: 0, scoreBuild: 0 };
  const fireworkWindow = { start: 0, count: 0 };
  const remember = (id, endAt) => { seen.set(String(id), endAt);if (seen.size > 256) seen.delete(seen.keys().next().value); };
  const own = value => { owned.add(value);return value; };
  const fwGeometry = own(new THREE.BufferGeometry());
  for (const [name, size] of [['position', 3], ['aVelocity', 3], ['color', 3], ['aTiming', 4], ['aShape', 3]])
    fwGeometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(q.fireworks * size), size).setUsage(THREE.DynamicDrawUsage));
  const fwBuffers = { position: fwGeometry.attributes.position.array, velocity: fwGeometry.attributes.aVelocity.array, color: fwGeometry.attributes.color.array, timing: fwGeometry.attributes.aTiming.array, shape: fwGeometry.attributes.aShape.array };
  fwGeometry.setDrawRange(0, 0);
  const fwMaterial = own(shader(fireworkCoreVertex, fireworkCoreFragment, {uTime:{value:0},uScale:{value:700},uGain:{value:reducedMotion?.55:1.15}}));
  const fw = new THREE.Points(fwGeometry, fwMaterial);fw.name='fireworks-3d-ballistics';fw.frustumCulled=false;fw.visible=false;root.add(fw);
  const trailGeometry=own(createFireworkTrails(q.fireworks)),trailMaterial=own(shader(fireworkTrailVertex,fireworkTrailFragment,{uTime:{value:0},uScale:{value:700},uGain:{value:reducedMotion?.5:1.1},uViewport:{value:new THREE.Vector2(1440,900)}}));trailMaterial.side=THREE.DoubleSide;
  const fireworkTrails=new THREE.Mesh(trailGeometry,trailMaterial);fireworkTrails.name='fireworks-continuous-silken-trails';fireworkTrails.frustumCulled=false;fireworkTrails.visible=false;root.add(fireworkTrails);

  const sharedParticles=own(particleGeometry(q.particles,vfxHash(seed)));
  function uniforms() { return {uAge:{value:0},uActiveAge:{value:0},uPhase:{value:0},uWeight:{value:0},uRange:{value:18},uScale:{value:700},uKind:{value:0},uSeed:{value:0}}; }
  function makeSlot(index) {
    const group = new THREE.Group();group.name='world-element-'+index;group.visible=false;root.add(group);
    const u=uniforms(), pg=sharedParticles;
    const pm=own(shader(particleVertex,sparkFragment,u)), points=new THREE.Points(pg,pm);points.frustumCulled=false;group.add(points);
    const vm=own(shader(volumeVertex,volumeFragment,u)), dark=own(shader(volumeVertex,volumeFragment,u,false));
    const im=own(shader(instanceVertex,instanceFragment,u));
    const beam=new THREE.Mesh(own(new THREE.BufferGeometry()),vm), instance=new THREE.Mesh(own(new THREE.BufferGeometry()),im);
    beam.visible=instance.visible=false;beam.frustumCulled=instance.frustumCulled=false;group.add(beam,instance);
    const ringMat=own(new THREE.MeshBasicMaterial({color:0xdda04a,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:true}));
    const ring=new THREE.Mesh(own(new THREE.BufferGeometry()),ringMat);ring.name='spell-charge-rune';ring.visible=false;group.add(ring);
    const slot={group,u,points,beam,instance,ring,vm,dark,active:false,activeIndex:-1,direction:new THREE.Vector3(0,0,-1),oriented:false,origin:new THREE.Vector3(),aimOutput:new THREE.Vector3(),hit:new THREE.Vector3(),hasHit:false,kind:0,seq:-1,index};
    slots.push(slot);return slot;
  }
  // Preallocate all actor buffers; no per-frame or per-cast geometry construction.
  for(let i=0;i<q.actors;i++)makeSlot(i);

  function activate(list, slot) { if(slot.activeIndex<0){slot.activeIndex=list.length;list.push(slot);}slot.active=true; }
  function release(list, slot) {
    const index=slot.activeIndex;if(index<0)return;
    const last=list.pop();if(last!==slot){list[index]=last;last.activeIndex=index;}
    slot.activeIndex=-1;slot.active=false;
  }
  function bindSlotArt(slot) {
    slot.hasVolume=slot.kind===0||slot.kind===1||slot.kind===4;
    slot.beam.material=slot.kind===4?slot.dark:slot.vm;
    if(art.fire)slot.beam.geometry=slot.kind===1?art.water:art.fire;
    if(slot.boltGeometry)slot.instance.geometry=slot.kind===3?slot.iceGeometry:slot.boltGeometry;
    if(art.rune)slot.ring.geometry=art.rune;
  }

  function orient(slot, direction) {
    if(!finite(direction))return false;
    const max=Math.max(Math.abs(direction.x),Math.abs(direction.y),Math.abs(direction.z));if(max<1e-10)return false;
    aimVector.set(direction.x/max,direction.y/max,direction.z/max).normalize();const delta=slot.direction.distanceToSquared(aimVector);if(delta>1e-8)slot.hasHit=false;
    if(!slot.oriented||delta>1e-16){slot.direction.copy(aimVector);slot.group.quaternion.setFromUnitVectors(forward,aimVector);slot.oriented=true;}return true;
  }
  function cast(e) {
    if(disposed||!e||!Object.hasOwn(ELEMENT_TIMINGS,e.element)||!String(e.id??'')||!finite(e.position)||!finite(e.direction))return false;
    if(e.range!==undefined&&!Number.isFinite(e.range))return false;
    const times=['startAt','effectAt','recoverAt','endAt'];if(!times.every(k=>Number.isFinite(e[k]))||!(e.startAt<e.effectAt&&e.effectAt<e.recoverAt&&e.recoverAt<e.endAt)||e.endAt<=clock)return false;
    const id=String(e.actionId??e.id);if(seen.has('cast:'+id))return false;
    if(Math.hypot(e.direction.x,e.direction.y,e.direction.z)<1e-10)return false;
    const slot=slots.find(s=>!s.active||s.endAt<=clock);if(!slot)return false;
    activate(activeSlots,slot);slot.id=id;slot.actorId=e.actorId;slot.element=e.element;slot.projectileDriven=!!e.projectileDriven;
    for(const k of times)slot[k]=e[k];slot.range=clamp(e.range??(e.element==='lightning'?28:20),2,60);slot.seq=-1;
    slot.getOrigin=typeof e.getOrigin==='function'?e.getOrigin:null;slot.getDirection=typeof e.getDirection==='function'?e.getDirection:null;
    slot.group.position.copy(e.position);orient(slot,e.direction);slot.group.userData.actionId=id;slot.hasHit=false;
    slot.kind=ELEMENT_KIND[e.element];slot.u.uKind.value=slot.kind;bindSlotArt(slot);
    slot.u.uSeed.value=(vfxHash(id)&65535)/65536;
    slot.ring.material.color.fromArray(PALETTE[e.element]);remember('cast:'+id,e.endAt);return true;
  }
  function aim(e) {
    const slot=slots.find(s=>s.active&&s.id===String(e?.actionId)&&s.endAt>clock);if(!slot)return false;
    if(e.seq!==undefined&&(!Number.isSafeInteger(e.seq)||e.seq<=slot.seq))return false;
    if(!orient(slot,e.direction))return false;
    if(finite(e.position))slot.group.position.copy(e.position);if(e.seq!==undefined)slot.seq=e.seq;slot.hasHit=false;return true;
  }
  function getCastOrigin(actionId,out) {
    const slot=activeSlots.find(s=>s.id===actionId);
    return slot?.getOrigin?slot.getOrigin(out):null;
  }
  function fireworks(e) {
    if(disposed||!e||!String(e.id??'')||!Number.isFinite(e.startAt)||!finite(e.position)||seen.has('show:'+e.id))return false;
    const started=performance.now();score=buildFireworkScore({seed:e.seed??e.id,duration:e.duration,span:e.span,quality,continuous:e.continuous===true},fwBuffers);cpu.scoreBuild=performance.now()-started;show={id:String(e.id),startAt:e.startAt};
    const names={position:'position',velocity:'aVelocity',color:'color',timing:'aTiming',shape:'aShape'};
    for(const [key,name]of Object.entries(names)){const a=fwGeometry.attributes[name];a.clearUpdateRanges();a.addUpdateRange(0,score.count*a.itemSize);a.needsUpdate=true;}
    fwGeometry.setDrawRange(0,0);fw.position.copy(e.position);fireworkTrails.position.copy(e.position);trailGeometry.userData.windowStart=-1;trailGeometry.instanceCount=0;remember('show:'+e.id,e.startAt+score.duration+8);return true;
  }
  // A bounded impact pool also uses the ballistic GPU shader. It is only fed
  // confirmed hit events; no fabricated hit at the tip of a cosmetic stream.
  const contactGeometry=own(new THREE.PlaneGeometry(2,2));
  const contactFragment=`
    uniform float uTime,uSeed,uGain,uKind;varying vec2 vGround;
    void main(){
      float r=length(vGround),a=atan(vGround.y,vGround.x+.00001);
      float life=1.-smoothstep(.03,.56,uTime);
      float grain=sin(13.*r+uSeed+a)*.7+sin(36.*r+a*2.)*.26;
      float vein=pow(max(0.,cos(7.*a+uSeed+grain)),14.);
      float edge=(1.-smoothstep(.45,.98,r))*smoothstep(0.,.09,r);
      float spread=smoothstep(r-.08,r+.08,.23+uTime*4.);
      vec3 color=vec3(.15,.32,.76)*exp(-r*r*6.)+
        vec3(.44,.62,1.18)*vein*edge*spread+vec3(.62,.84,1.)*exp(-r*r*150.);
      if(uKind==0.){
        life=1.-smoothstep(.08,.82,uTime);
        float ash=.55+.35*sin(a*4.+grain)+.1*sin(a*11.);
        color=mix(vec3(.60,.045,.004),vec3(1.64,.58,.035),exp(-r*3.))
          *ash*(1.-smoothstep(.18,.87,r))*exp(-uTime*.9);
      }else if(uKind==1.){
        life=1.-smoothstep(.12,.86,uTime);
        float wave=r-(uTime*1.30+.06);
        float ripple2=wave+.18;
        float ripples=exp(-wave*wave*400.)+.45*exp(-ripple2*ripple2*520.);
        color=vec3(.16,.63,.92)*ripples*(.82+.18*sin(a*6.+grain))+vec3(.01,.14,.22)*exp(-r*r*5.);
      }else if(uKind==3.){
        life=1.-smoothstep(.19,1.08,uTime);
        float facet=pow(.5+.5*cos(6.*a+uSeed*.2),15.);
        float needles=facet+pow(.5+.5*cos(12.*a+uSeed*.4+11.*r),20.)*.50;
        color=(vec3(.035,.18,.27)*exp(-r*r*4.)+vec3(.48,.90,1.1)*needles)
          *smoothstep(r-.09,r+.09,min(.93,.10+uTime*3.5));
      }else if(uKind==4.){
        life=1.-smoothstep(.12,.80,uTime);
        float radius=max(.08,.80-uTime*.76),fold=.5+.5*cos(3.*a+r*19.+uTime*3.);
        float rim=r-radius;
        color=vec3(.45,.055,.72)*(exp(-rim*rim*130.)+.52*fold*exp(-r*r*4.));
      }
      gl_FragColor=vec4(color,life*life*uGain*(1.-smoothstep(.74,1.,r)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;
  for(let i=0;i<12;i++){
    const g=own(new THREE.BufferGeometry()),count=128;
    for(const[name,size]of[['position',3],['aVelocity',3],['color',3],['aTiming',4],['aShape',3]])g.setAttribute(name,new THREE.BufferAttribute(new Float32Array(count*size),size).setUsage(THREE.DynamicDrawUsage));
    for(let j=0;j<count;j++)g.attributes.aShape.setXYZ(j,.075,.55,0);
    g.attributes.aShape.setUsage(THREE.StaticDrawUsage);g.setDrawRange(0,count);
    const m=own(shader(sparkVertex,sparkFragment,{uTime:{value:0},uScale:{value:700},uMaxSize:{value:7},uGain:{value:reducedMotion?.35:.65}}));
    const p=new THREE.Points(g,m);p.frustumCulled=false;p.visible=false;root.add(p);
    const surface=own(new THREE.ShaderMaterial({
      uniforms:{uTime:m.uniforms.uTime,uSeed:{value:0},uGain:{value:reducedMotion?.28:.66},uKind:{value:0}},
      vertexShader:'varying vec2 vGround;void main(){vGround=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:contactFragment,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
      blending:THREE.AdditiveBlending
    }));
    const contact=new THREE.Mesh(contactGeometry,surface);contact.name='lightning-contact-spill';contact.visible=false;p.add(contact);
    impacts.push({g,m,p,contact,hasContact:false,active:false,activeIndex:-1});
  }
  function impact(e) {
    if(disposed||!e||!String(e.id??'')||!finite(e.position)||!Number.isFinite(e.startAt)||!Object.hasOwn(PALETTE,e.element)||seen.has('hit:'+e.id))return false;
    const s=impacts.find(x=>!x.active||x.startAt+1.4<=clock);if(!s)return false;
    activate(activeImpacts,s);s.startAt=e.startAt;s.p.position.copy(e.position);const h=vfxHash(e.id),c=PALETTE[e.element];
    const normal=finite(e.normal)&&Math.hypot(e.normal.x,e.normal.y,e.normal.z)>1e-8?aimVector.copy(e.normal).normalize():null;
    s.hasContact=!!normal&&!e.targetId;
    const kind=ELEMENT_KIND[e.element];
    s.contact.name=e.element+'-contact-spill';
    const style=IMPACT_STYLE[e.element];s.contactLife=style.decalLife;
    s.contact.material.uniforms.uKind.value=kind;
    s.contact.visible=false;
    if(s.hasContact){
      s.contact.quaternion.setFromUnitVectors(forward,normal);s.contact.position.copy(normal).multiplyScalar(.022);
      if(finite(e.contact))s.contact.position.add(e.contact).sub(e.position);
      s.contact.scale.setScalar(style.radius);s.contact.material.uniforms.uSeed.value=rand(h,3)*TAU;
    }
    const recolor=s.element!==e.element;s.element=e.element;
    const {drag,gravity,life,speedScale}=style;
    for(let i=0;i<128;i++){
      const yy=rand(h,i*3)*2-1,a=rand(h,i*3+1)*TAU,rr=Math.sqrt(1-yy*yy),speed=(2+rand(h,i*3+2)*6)*speedScale;
      let vx=Math.cos(a)*rr*speed,vy=yy*speed,vz=Math.sin(a)*rr*speed;
      if(normal){const dot=vx*normal.x+vy*normal.y+vz*normal.z;if(dot<0){vx-=2*dot*normal.x;vy-=2*dot*normal.y;vz-=2*dot*normal.z;}}
      // Shadow motes fold back towards the contact point from an outer shell.
      const originRadius=kind===4?.22+.68*rand(h,i+33):0;
      s.g.attributes.position.setXYZ(i,vx/speed*originRadius,vy/speed*originRadius,vz/speed*originRadius);
      s.g.attributes.aVelocity.setXYZ(i,kind===4?-vx:vx,kind===4?-vy:vy,kind===4?-vz:vz);
      if(recolor)s.g.attributes.color.setXYZ(i,c[0],c[1],c[2]);s.g.attributes.aTiming.setXYZW(i,0,life*(.78+.22*rand(h,i)),drag,gravity);
    }
    s.g.attributes.position.needsUpdate=s.g.attributes.aVelocity.needsUpdate=s.g.attributes.aTiming.needsUpdate=true;if(recolor)s.g.attributes.color.needsUpdate=true;
    const castSlot=slots.find(x=>x.active&&x.id===String(e.actionId));if(castSlot){castSlot.hit.copy(e.position);castSlot.hasHit=true;castSlot.hitAt=e.startAt;}
    remember('hit:'+e.id,e.startAt+1.4);return true;
  }
  function update(time,context) {
    if(disposed||!Number.isFinite(time))return;const started=profiling?performance.now():0;clock=time;
    const camera=context?.camera,viewportHeight=context?.viewportHeight??(globalThis.innerHeight||900);
    if(camera?.isPerspectiveCamera)scale=viewportHeight/(2*Math.tan(camera.fov*Math.PI/360));
    fw.visible=context?.night!==false&&!!show&&time>=show.startAt&&time<show.startAt+score.duration+6;
    if(show){const elapsed=time-show.startAt;fireworkDrawWindow(score,elapsed,fireworkWindow);fwGeometry.setDrawRange(fireworkWindow.start,fireworkWindow.count);fw.visible&&=fireworkWindow.count>0;fwMaterial.uniforms.uTime.value=elapsed;fwMaterial.uniforms.uScale.value=scale;updateFireworkTrailWindow(trailGeometry,score,fireworkWindow);trailMaterial.uniforms.uTime.value=elapsed;trailMaterial.uniforms.uScale.value=scale;trailMaterial.uniforms.uViewport.value.set(context?.viewportWidth??globalThis.innerWidth??1440,viewportHeight);}fireworkTrails.visible=fw.visible;
    for(let i=0;i<activeSlots.length;){
      const s=activeSlots[i];if(time>=s.endAt){s.group.visible=false;s.getOrigin=s.getDirection=null;release(activeSlots,s);continue;}i++;
      const visible=time>=s.startAt;s.group.visible=visible;if(!visible)continue;
      const p=s.getOrigin?.(s.origin);if(finite(p))s.group.position.copy(p);const d=s.getDirection?.(s.aimOutput);if(d)orient(s,d);
      const phase=time<s.effectAt?0:time<s.recoverAt?1:2;
      const progress=phase===0?clamp((time-s.startAt)/(s.effectAt-s.startAt)):1;
      const hasHit=s.hasHit&&time>=s.hitAt;
      const fade=phase===2?1-clamp((time-s.recoverAt)/(s.endAt-s.recoverAt)):phase===0?progress:hasHit?1:Math.min(1,(time-s.effectAt)*12);
      const u=s.u;u.uAge.value=time-s.startAt;u.uActiveAge.value=Math.max(0,time-s.effectAt);u.uPhase.value=phase;u.uWeight.value=fade*(reducedMotion?.6:1);u.uScale.value=scale;
      const length=hasHit?Math.max(.02,Math.min(s.range,s.group.position.distanceTo(s.hit))):s.range;u.uRange.value=length;
      const front=hasHit?1:clamp((time-s.effectAt)*24/length);s.beam.scale.set(s.element==='fire'?.7:s.element==='shadow'?.85:.22,s.element==='fire'?.7:s.element==='shadow'?.85:.22,Math.max(.001,length*front));
      s.beam.visible=!s.projectileDriven&&phase>0&&!!art.fire&&s.hasVolume;
      s.instance.visible=!s.projectileDriven&&phase>0&&!!art.bolt&&!s.hasVolume;
      s.points.visible=!s.projectileDriven||phase===0;
      u.uRange.value=length*Math.max(.001,front);
      // A projectile leaves the hand once. Its palm rune releases with it,
      // rather than remaining a large opaque-looking hoop for the whole flight.
      const releaseAge=Math.max(0,time-s.effectAt),runeOpacity=s.projectileDriven?(phase===0?progress*.65:phase===1?.65*Math.exp(-releaseAge/.085):0):fade*(phase===0?.65:.23);
      s.ring.visible=!!art.rune&&runeOpacity>.005;s.ring.position.z=s.projectileDriven?.28:0;
      s.ring.scale.setScalar(s.projectileDriven?(phase===0?.06+progress*.07:.13+.08*clamp(releaseAge/.22)):(phase===0?.16+progress*.26:.42+Math.sin(u.uAge.value*5)*.02));s.ring.rotation.z=u.uAge.value*(s.element==='shadow'?-1:1);s.ring.material.opacity=runeOpacity;
      s.group.userData.phase=PHASE_NAMES[phase];
    }
    for(let i=0;i<activeImpacts.length;){const s=activeImpacts[i],age=time-s.startAt;if(age>=1.4){s.p.visible=false;release(activeImpacts,s);continue;}i++;s.p.visible=age>=0;s.contact.visible=s.hasContact&&age>=0&&age<s.contactLife;if(s.p.visible){s.m.uniforms.uTime.value=age;s.m.uniforms.uScale.value=scale;}}
    if(profiling){cpu.last=performance.now()-started;cpu.total+=cpu.last;cpu.max=Math.max(cpu.max,cpu.last);cpu.frames++;}
  }
  function cancelActor(actorId,actionId) { if(actionId!==undefined)remember('cast:'+actionId,Infinity);for(let i=activeSlots.length-1;i>=0;i--){const s=activeSlots[i];if((actorId!==undefined&&s.actorId===actorId)||(actionId!==undefined&&s.id===String(actionId))){s.group.visible=false;s.getOrigin=s.getDirection=null;release(activeSlots,s);}} }
  function reset(){for(const s of slots){s.active=false;s.activeIndex=-1;s.group.visible=false;s.getOrigin=s.getDirection=null;s.hasHit=false;}for(const s of impacts){s.active=false;s.activeIndex=-1;s.p.visible=false;}activeSlots.length=activeImpacts.length=0;show=null;score=null;fw.visible=fireworkTrails.visible=false;trailGeometry.instanceCount=0;fwGeometry.setDrawRange(0,0);seen.clear();clock=-Infinity;}
  async function loadArt(url=new URL('../../assets/world-v1/vfx.glb',import.meta.url).href){
    if(disposed)throw new Error('Effects disposed');if(promise)return promise;
    promise=new GLTFLoader().loadAsync(url).then(gltf=>{
      if(disposed){gltf.scene.traverse(o=>{o.geometry?.dispose();for(const m of[o.material].flat())if(m){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose();}});throw new Error('Effects disposed during art load');}
      for(const[key,name]of Object.entries({fire:'VFX_FIRE_VOLUME',water:'VFX_WATER_VOLUME',bolt:'VFX_BOLT_SEGMENT',ice:'VFX_ICE_SHARD',rune:'VFX_RUNE_RING'})){
        const node=gltf.scene.getObjectByName(name);if(!node?.isMesh||!node.geometry?.attributes.uv)throw new Error('Missing Blender VFX template: '+name);
        art[key]=own(node.geometry.clone());
      }
      art.rack=gltf.scene.getObjectByName('VFX_LAUNCH_RACK');if(!art.rack)throw new Error('Missing Blender launch rack');
      gltf.scene.traverse(o=>{if(o.isMesh){own(o.geometry);for(const m of[o.material].flat()){own(m);for(const v of Object.values(m))if(v?.isTexture)own(v);}}});
      const bolts=own(instancedGeometry(art.bolt,96,vfxHash(seed),true)),ice=own(instancedGeometry(art.ice,q.shards,vfxHash(seed)));
      for(const s of slots){
        s.boltGeometry=bolts;s.iceGeometry=ice;
        for(const mesh of [s.beam,s.instance,s.ring]){owned.delete(mesh.geometry);mesh.geometry.dispose();}bindSlotArt(s);
      }
      root.userData.blenderArtLoaded=true;return {source:'assets/production/world-v1/vfx/editable.blend',templates:Object.keys(art),visualApproved:false};
    }).catch(e=>{promise=null;throw e;});return promise;
  }
  function placeLauncher(position,yaw=0){if(!art.rack||!finite(position))return null;let model=launchers.find(rack=>!rack.parent);if(!model){model=art.rack.clone(true);launchers.push(model);}model.position.copy(position);model.rotation.y=yaw;root.add(model);return model;}
  function getLaunchSites(){return score?score.launchSites.map(p=>({x:fw.position.x+p[0],y:fw.position.y+p[1],z:fw.position.z+p[2]})):[];}
  function getFireworkCues(){return score&&show?score.shells.map((s,i)=>({id:show.id+':'+i,at:show.startAt+s.burstAt,position:{x:fw.position.x+s.center[0],y:fw.position.y+s.center[1],z:fw.position.z+s.center[2]},finale:s.finale,type:s.type})):[];}
  async function prewarm(renderer,camera){
    if(!renderer?.compileAsync||disposed)return;
    // compileAsync yields while the game's animation loop can still render.
    // Detached shallow clones share the real templates/materials without ever
    // exposing every pooled cast at once in the live scene during loading.
    const warm=new THREE.Group();
    const add=o=>{if(o.isMesh||o.isPoints){const copy=o.clone(false);copy.visible=true;warm.add(copy);}};
    root.traverse(add);art.rack?.traverse(add);
    if(art.fire)warm.add(new THREE.Mesh(art.fire,slots[0].dark));
    try{await renderer.compileAsync(warm,camera,scene);prewarmed=true;}finally{warm.clear();}
  }
  function setProfiling(value){profiling=!!value;cpu.frames=0;cpu.last=cpu.total=cpu.max=0;}
  function setReducedMotion(value){
    reducedMotion=!!value;
    fwMaterial.uniforms.uGain.value=reducedMotion?.55:1.15;trailMaterial.uniforms.uGain.value=reducedMotion?.5:1.1;
    for(const s of impacts){s.contact.material.uniforms.uGain.value=reducedMotion?.28:.66;s.m.uniforms.uGain.value=reducedMotion?.35:.65;}
  }
  function getStats(){let casts=0,hits=0;for(const s of activeSlots)if(s.group.visible)casts++;for(const s of activeImpacts)if(s.p.visible)hits++;return {quality,actorCapacity:q.actors,particleCapacity:q.actors*q.particles,fireworkCapacity:q.fireworks,fireworkParticles:score?.count||0,fireworkScoreParticles:score?.count||0,visibleFireworkParticles:fw.visible?fwGeometry.drawRange.count:0,fireworkDrawStart:fwGeometry.drawRange.start,shells:score?.shells.length||0,activeCasts:casts,activeImpacts:hits,queuedCasts:activeSlots.length,queuedImpacts:activeImpacts.length,drawCallCeiling:q.actors*4+26+launchers.length*3,dynamicLights:0,requestedLightLimit:maxLights,reducedMotion,blenderArtLoaded:!!art.fire,prewarmed,profilingEnabled:profiling,updateCpuMs:cpu.last,updateCpuMeanMs:cpu.frames?cpu.total/cpu.frames:0,updateCpuMaxMs:cpu.max,profiledUpdates:cpu.frames,fireworkScoreBuildCpuMs:cpu.scoreBuild};}
  function dispose(){if(disposed)return;reset();disposed=true;root.removeFromParent();for(const x of owned)x.dispose?.();root.clear();seen.clear();}
  return {root,cast,aim,impact,fireworks,cancelActor,reset,update,loadArt,placeLauncher,getLaunchSites,getFireworkCues,getCastOrigin,prewarm,setProfiling,setReducedMotion,getStats,dispose};
}
export const createWorldV1Effects = createWorldEffects;
