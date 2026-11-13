import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TAU = Math.PI * 2;
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const finite = p => p && ['x', 'y', 'z'].every(k => Number.isFinite(p[k]));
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

// All trajectories are sampled from show time. Joining late and dropped frames
// never replay launches or integrate a different Euler trajectory.
export function buildFireworkScore({ seed = 'twilight-v1', duration = 38, span = 230, quality = 'high' } = {}) {
  const q = Object.hasOwn(VFX_QUALITY, quality) ? VFX_QUALITY[quality] : VFX_QUALITY.medium;
  duration = clamp(Number.isFinite(duration) ? duration : 38, 12, 120);
  span = clamp(Number.isFinite(span) ? span : 230, 150, 300);
  const data = {
    position: new Float32Array(q.fireworks * 3), velocity: new Float32Array(q.fireworks * 3),
    color: new Float32Array(q.fireworks * 3), timing: new Float32Array(q.fireworks * 4),
    shape: new Float32Array(q.fireworks * 3), count: 0, duration, span, seed: vfxHash(seed), shells: [],
    launchSites: Array.from({length:5},(_,i)=>[(i/4-.5)*span*.56,0,Math.sin(i*2)*span*.035]),
  };
  function add(p, v, c, birth, life, drag, gravity, size, brightness, kind) {
    if (data.count >= q.fireworks) return;
    const i = data.count++, n = i * 3, t = i * 4;
    data.position.set(p, n); data.velocity.set(v, n); data.color.set(c, n);
    data.timing.set([birth, life, drag, gravity], t);
    data.shape.set([size, brightness, kind], n);
  }
  const shellCount = Math.min(28, Math.max(5, Math.floor((duration - 8) / 2.2)));
  const colors = [[1, .5, .1], [.35, .65, 1], [1, .14, .19], [.3, 1, .62], [.8, .3, 1]];
  for (let s = 0; s < shellCount; s++) {
    const h = data.seed ^ Math.imul(s + 1, 4099), r = i => rand(h, i);
    const finale = shellCount >= 8 && s >= shellCount - 4;
    const launchAt = finale ? duration - 10 + (s - shellCount + 4) * .55 : .3 + s * (duration - 11) / Math.max(1, shellCount - (shellCount >= 8 ? 4 : 1));
    const flight = 2.1 + r(0) * .65, height = span * (.36 + r(1) * .18);
    const ground = data.launchSites[s % 5];
    const drift = [(r(4) - .5) * 5, 0, (r(5) - .5) * 5];
    const launchVelocity = (height + 4.9 * flight * flight) / flight;
    const center = [ground[0] + drift[0] * flight, height + 1.25, ground[2] + drift[2] * flight];
    const burstAt = launchAt + flight, willow = s % 3 === 1, multi = s % 3 === 2;
    data.shells.push({ launchAt, burstAt, center, ground, type: willow ? 'willow' : multi ? 'double-break' : 'spherical-shell' });
    // An actual rising comet and a lingering, descending launch trail.
    for (let k = 0; k < Math.ceil(flight * 36); k++) {
      const age = Math.min(flight, k / 36), y = launchVelocity * age - 4.9 * age * age;
      const p = [ground[0] + drift[0] * age, y + 1.25, ground[2] + drift[2] * age];
      add(p, [(r(k + 30) - .5) * .8, -.9, (r(k + 130) - .5) * .8], [1, .53, .12], launchAt + age, .65, .8, 2.8, .16, .6, 1);
      if (k % 3 === 0) add(p, [0, 0, 0], [1, .83, .48], launchAt + age, .13, .05, 0, .29, .85, 1);
    }
    const c = willow ? [1, .62, .2] : colors[s % colors.length];
    const tailCount = willow ? q.trails : (quality === 'low' ? 3 : 5);
    const stars = Math.min(q.stars, Math.max(24, Math.floor((q.fireworks / shellCount - 180) / (tailCount + .25 + (multi ? 2.1 : 0)))));
    const life = willow ? 5.9 : 3.4 + r(7) * .9;
    const drag = willow ? .36 : .65, radius = span * (willow ? .22 : .19);
    const speed = radius * drag / (1 - Math.exp(-drag * 2.3));
    for (let j = 0; j < stars; j++) {
      const yy = 1 - 2 * (j + .5) / stars, rr = Math.sqrt(1 - yy * yy), a = j * 2.399963 + r(9) * TAU;
      const v = [Math.cos(a) * rr * speed, yy * speed, Math.sin(a) * rr * speed];
      const starLife = life * (.76 + r(j + 300) * .24);
      for (let tail = 0; tail < tailCount; tail++) {
        add(center, v, c, burstAt + tail * (willow ? .035 : .055), starLife, drag,
          willow ? 4.1 : 4.8, (tail ? .17 : .28) * (willow ? 1 : .85), (tail ? .32 : .85) / (1 + tail * .18), 0);
      }
      // Long-lived gold embers separate from the bright first shell.
      if (j % 4 === 0) add(center, v.map(n => n * .7), [1, .38, .045], burstAt + .55, 5.2, .72, 4.8, .12, .28, 2);
    }
    if (multi) {
      for (let b = 0; b < 7; b++) {
        const a = b / 7 * TAU, delay = .9 + r(b + 15) * .45;
        const p = [center[0] + Math.cos(a) * radius * .48, center[1] + Math.sin(a) * radius * .35, center[2] + Math.sin(a * 2) * radius * .3];
        for (let j = 0; j < Math.floor(stars * .3); j++) {
          const yy = 1 - 2 * (j + .5) / Math.floor(stars * .3), rr = Math.sqrt(1 - yy * yy), angle = j * 2.399963;
          add(p, [Math.cos(angle) * rr * 16, yy * 16, Math.sin(angle) * rr * 16], colors[(s + b + 1) % colors.length], burstAt + delay, 2.7, .8, 5.3, .19, .65, 0);
        }
      }
    }
  }
  return data;
}
export function sampleFireworkParticle(score, i, elapsed, out = {}) {
  const n = i * 3, t = i * 4, age = elapsed - score.timing[t], life = score.timing[t + 1];
  const drag = score.timing[t + 2], travel = (1 - Math.exp(-drag * Math.max(0, age))) / drag;
  out.x = score.position[n] + score.velocity[n] * travel + .13 * Math.max(0, age) ** 2;
  out.y = score.position[n + 1] + score.velocity[n + 1] * travel - .5 * score.timing[t + 3] * Math.max(0, age) ** 2;
  out.z = score.position[n + 2] + score.velocity[n + 2] * travel;
  out.visible = age >= 0 && age < life;
  return out;
}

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
    if(uPhase<.5){radius=.12+(.6-aRandom.z*.4)*uWeight;p=vec3(cos(a)*radius,sin(a)*radius,.15+aRandom.z*.2);}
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
  const slots = [], impacts = [], launchers = [], seen = new Map(), art = {}, owned = new Set();
  const forward = new THREE.Vector3(0, 0, 1), aimVector = new THREE.Vector3();
  let disposed = false, clock = -Infinity, promise, score, show, scale = 700;
  const remember = (id, endAt) => { seen.set(String(id), endAt);if (seen.size > 256) seen.delete(seen.keys().next().value); };
  const own = value => { owned.add(value);return value; };
  const fwGeometry = own(new THREE.BufferGeometry());
  for (const [name, size] of [['position', 3], ['aVelocity', 3], ['color', 3], ['aTiming', 4], ['aShape', 3]])
    fwGeometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(q.fireworks * size), size).setUsage(THREE.DynamicDrawUsage));
  const fwMaterial = own(shader(sparkVertex, sparkFragment, {uTime:{value:0},uScale:{value:700},uMaxSize:{value:6},uGain:{value:reducedMotion?.5:.85}}));
  const fw = new THREE.Points(fwGeometry, fwMaterial);fw.name='fireworks-3d-ballistics';fw.frustumCulled=false;fw.visible=false;root.add(fw);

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
    const ring=new THREE.Mesh(own(new THREE.BufferGeometry()),ringMat);ring.visible=false;group.add(ring);
    const slot={group,u,points,beam,instance,ring,vm,dark,active:false,direction:new THREE.Vector3(0,0,-1),seq:-1,index};
    slots.push(slot);return slot;
  }
  // Preallocate all actor buffers; no per-frame or per-cast geometry construction.
  for(let i=0;i<q.actors;i++)makeSlot(i);

  function orient(slot, direction) {
    if(!finite(direction))return false;
    const max=Math.max(Math.abs(direction.x),Math.abs(direction.y),Math.abs(direction.z));if(max<1e-10)return false;
    aimVector.set(direction.x/max,direction.y/max,direction.z/max).normalize();if(slot.direction.distanceToSquared(aimVector)>1e-8)slot.hit=null;slot.direction.copy(aimVector);
    slot.group.quaternion.setFromUnitVectors(forward,aimVector);return true;
  }
  function cast(e) {
    if(disposed||!e||!Object.hasOwn(ELEMENT_TIMINGS,e.element)||!String(e.id??'')||!finite(e.position)||!finite(e.direction))return false;
    if(e.range!==undefined&&!Number.isFinite(e.range))return false;
    const times=['startAt','effectAt','recoverAt','endAt'];if(!times.every(k=>Number.isFinite(e[k]))||!(e.startAt<e.effectAt&&e.effectAt<e.recoverAt&&e.recoverAt<e.endAt)||e.endAt<=clock)return false;
    const id=String(e.actionId??e.id);if(seen.has('cast:'+id))return false;
    if(Math.hypot(e.direction.x,e.direction.y,e.direction.z)<1e-10)return false;
    const slot=slots.find(s=>!s.active||s.endAt<=clock);if(!slot)return false;
    slot.active=true;slot.id=id;slot.actorId=e.actorId;slot.element=e.element;
    for(const k of times)slot[k]=e[k];slot.range=clamp(e.range??(e.element==='lightning'?28:20),2,60);slot.seq=-1;
    slot.getOrigin=typeof e.getOrigin==='function'?e.getOrigin:null;slot.getDirection=typeof e.getDirection==='function'?e.getDirection:null;
    slot.group.position.copy(e.position);orient(slot,e.direction);slot.group.userData.actionId=id;slot.hit=null;
    const kind=Object.keys(PALETTE).indexOf(e.element);slot.u.uKind.value=kind;
    slot.u.uSeed.value=(vfxHash(id)&65535)/65536;
    slot.beam.material=e.element==='shadow'?slot.dark:slot.vm;
    slot.ring.material.color.fromArray(PALETTE[e.element]);remember('cast:'+id,e.endAt);return true;
  }
  function aim(e) {
    const slot=slots.find(s=>s.active&&s.id===String(e?.actionId)&&s.endAt>clock);if(!slot)return false;
    if(e.seq!==undefined&&(!Number.isSafeInteger(e.seq)||e.seq<=slot.seq))return false;
    if(!orient(slot,e.direction))return false;
    if(finite(e.position))slot.group.position.copy(e.position);if(e.seq!==undefined)slot.seq=e.seq;slot.hit=null;return true;
  }
  function fireworks(e) {
    if(disposed||!e||!String(e.id??'')||!Number.isFinite(e.startAt)||!finite(e.position)||seen.has('show:'+e.id))return false;
    score=buildFireworkScore({seed:e.seed??e.id,duration:e.duration,span:e.span,quality});show={id:String(e.id),startAt:e.startAt};
    const names={position:'position',velocity:'aVelocity',color:'color',timing:'aTiming',shape:'aShape'};
    for(const [key,name]of Object.entries(names)){fwGeometry.attributes[name].array.set(score[key]);fwGeometry.attributes[name].needsUpdate=true;}
    fwGeometry.setDrawRange(0,score.count);fw.position.copy(e.position);remember('show:'+e.id,e.startAt+score.duration+8);return true;
  }
  // A bounded impact pool also uses the ballistic GPU shader. It is only fed
  // confirmed hit events; no fabricated hit at the tip of a cosmetic stream.
  for(let i=0;i<12;i++){
    const g=own(new THREE.BufferGeometry()),count=128;
    for(const[name,size]of[['position',3],['aVelocity',3],['color',3],['aTiming',4],['aShape',3]])g.setAttribute(name,new THREE.BufferAttribute(new Float32Array(count*size),size).setUsage(THREE.DynamicDrawUsage));
    const m=own(shader(sparkVertex,sparkFragment,{uTime:{value:0},uScale:{value:700},uMaxSize:{value:7},uGain:{value:.65}}));
    const p=new THREE.Points(g,m);p.frustumCulled=false;p.visible=false;root.add(p);impacts.push({g,m,p,active:false});
  }
  function impact(e) {
    if(disposed||!e||!String(e.id??'')||!finite(e.position)||!Number.isFinite(e.startAt)||!Object.hasOwn(PALETTE,e.element)||seen.has('hit:'+e.id))return false;
    const s=impacts.find(x=>!x.active||x.startAt+1.4<=clock);if(!s)return false;
    s.active=true;s.startAt=e.startAt;s.p.position.copy(e.position);const h=vfxHash(e.id),c=PALETTE[e.element];
    const normal=finite(e.normal)&&Math.hypot(e.normal.x,e.normal.y,e.normal.z)>1e-8?aimVector.copy(e.normal).normalize():null;
    for(let i=0;i<128;i++){
      const yy=rand(h,i*3)*2-1,a=rand(h,i*3+1)*TAU,rr=Math.sqrt(1-yy*yy),speed=2+rand(h,i*3+2)*6;
      let vx=Math.cos(a)*rr*speed,vy=yy*speed,vz=Math.sin(a)*rr*speed;
      if(normal){const dot=vx*normal.x+vy*normal.y+vz*normal.z;if(dot<0){vx-=2*dot*normal.x;vy-=2*dot*normal.y;vz-=2*dot*normal.z;}}
      s.g.attributes.position.setXYZ(i,0,0,0);s.g.attributes.aVelocity.setXYZ(i,vx,vy,vz);
      s.g.attributes.color.setXYZ(i,...c);s.g.attributes.aTiming.setXYZW(i,0,1.1+rand(h,i)*.3,1.5,3);
      s.g.attributes.aShape.setXYZ(i,.075,.55,0);
    }
    for(const a of Object.values(s.g.attributes))a.needsUpdate=true;
    const castSlot=slots.find(x=>x.active&&x.id===String(e.actionId));if(castSlot){castSlot.hit=new THREE.Vector3().copy(e.position);castSlot.hitAt=e.startAt;}
    remember('hit:'+e.id,e.startAt+1.4);return true;
  }
  function update(time,{camera,viewportHeight=globalThis.innerHeight||900}={}) {
    if(disposed||!Number.isFinite(time))return;clock=time;
    if(camera?.isPerspectiveCamera)scale=viewportHeight/(2*Math.tan(camera.fov*Math.PI/360));
    fw.visible=!!show&&time>=show.startAt&&time<show.startAt+score.duration+6;
    if(show){fwMaterial.uniforms.uTime.value=time-show.startAt;fwMaterial.uniforms.uScale.value=scale;}
    for(const s of slots){
      const visible=s.active&&time>=s.startAt&&time<s.endAt;s.group.visible=visible;if(!visible)continue;
      const p=s.getOrigin?.();if(finite(p))s.group.position.copy(p);const d=s.getDirection?.();if(d)orient(s,d);
      const phase=time<s.effectAt?0:time<s.recoverAt?1:2;
      const progress=phase===0?clamp((time-s.startAt)/(s.effectAt-s.startAt)):1;
      const hasHit=!!s.hit&&time>=s.hitAt;
      const fade=phase===2?1-clamp((time-s.recoverAt)/(s.endAt-s.recoverAt)):phase===0?progress:hasHit?1:Math.min(1,(time-s.effectAt)*12);
      const u=s.u;u.uAge.value=time-s.startAt;u.uActiveAge.value=Math.max(0,time-s.effectAt);u.uPhase.value=phase;u.uWeight.value=fade*(reducedMotion?.6:1);u.uScale.value=scale;
      const length=hasHit?Math.max(.02,Math.min(s.range,s.group.position.distanceTo(s.hit))):s.range;u.uRange.value=length;
      const front=hasHit?1:clamp((time-s.effectAt)*24/length);s.beam.scale.set(s.element==='fire'?.7:s.element==='shadow'?.85:.22,s.element==='fire'?.7:s.element==='shadow'?.85:.22,Math.max(.001,length*front));
      s.beam.visible=phase>0&&!!art.fire&&['fire','water','shadow'].includes(s.element);s.beam.geometry=s.element==='water'?art.water||s.beam.geometry:art.fire||s.beam.geometry;
      s.instance.visible=phase>0&&!!art.bolt&&['lightning','ice'].includes(s.element);s.instance.geometry=s.element==='ice'?s.iceGeometry||s.instance.geometry:s.boltGeometry||s.instance.geometry;
      u.uRange.value=length*Math.max(.001,front);
      s.ring.visible=!!art.rune&&fade>.005;s.ring.scale.setScalar((phase===0?.16+progress*.26:.42+Math.sin(u.uAge.value*5)*.02));s.ring.rotation.z=u.uAge.value*(s.element==='shadow'?-1:1);s.ring.material.opacity=fade*(phase===0?.65:.23);
      s.group.userData.phase=['windup','active','recovery'][phase];
    }
    for(const s of impacts){const age=time-s.startAt;s.p.visible=s.active&&age>=0&&age<1.4;if(s.p.visible){s.m.uniforms.uTime.value=age;s.m.uniforms.uScale.value=scale;}}
  }
  function cancelActor(actorId,actionId) { if(actionId!==undefined)remember('cast:'+actionId,Infinity);for(const s of slots)if((actorId!==undefined&&s.actorId===actorId)||(actionId!==undefined&&s.id===String(actionId))){s.active=false;s.group.visible=false;s.getOrigin=s.getDirection=null;} }
  function reset(){for(const s of slots){s.active=false;s.group.visible=false;s.getOrigin=s.getDirection=null;}for(const s of impacts){s.active=false;s.p.visible=false;}show=null;score=null;fw.visible=false;seen.clear();clock=-Infinity;}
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
        s.beam.geometry.dispose();s.instance.geometry.dispose();s.ring.geometry.dispose();s.ring.geometry=art.rune;
      }
      root.userData.blenderArtLoaded=true;return {source:'assets/production/world-v1/vfx/editable.blend',templates:Object.keys(art),visualApproved:false};
    }).catch(e=>{promise=null;throw e;});return promise;
  }
  function placeLauncher(position,yaw=0){if(!art.rack||!finite(position))return null;const model=art.rack.clone(true);model.position.copy(position);model.rotation.y=yaw;root.add(model);launchers.push(model);return model;}
  function getLaunchSites(){return score?score.launchSites.map(p=>({x:fw.position.x+p[0],y:fw.position.y+p[1],z:fw.position.z+p[2]})):[];}
  async function prewarm(renderer,camera){
    if(!renderer?.compileAsync||disposed)return;
    const saved=[];root.traverse(o=>{saved.push([o,o.visible]);o.visible=true;});
    try{await renderer.compileAsync(root,camera,scene);}finally{for(const[o,visible]of saved)o.visible=visible;}
  }
  function getStats(){return {quality,actorCapacity:q.actors,particleCapacity:q.actors*q.particles,fireworkCapacity:q.fireworks,fireworkParticles:score?.count||0,shells:score?.shells.length||0,activeCasts:slots.filter(s=>s.group.visible).length,activeImpacts:impacts.filter(s=>s.p.visible).length,drawCallCeiling:q.actors*4+13+launchers.length*3,dynamicLights:0,requestedLightLimit:maxLights,reducedMotion,blenderArtLoaded:!!art.fire};}
  function dispose(){if(disposed)return;disposed=true;root.removeFromParent();for(const x of owned)x.dispose?.();root.clear();seen.clear();}
  return {root,cast,aim,impact,fireworks,cancelActor,reset,update,loadArt,placeLauncher,getLaunchSites,prewarm,getStats,dispose};
}
export const createWorldV1Effects = createWorldEffects;
