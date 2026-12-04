import * as THREE from 'three';

const MAX_STRIKES = 24;
const SEGMENTS_PER_STRIKE = 32 + 4 * (8 + 4);
const MAX_SEGMENTS = MAX_STRIKES * SEGMENTS_PER_STRIKE;

// The diameter of a hardware line is fixed on most WebGL implementations.
// Expand each channel into a camera-facing ribbon; near-plane clipping keeps a
// first-person caster's palm from stretching a triangle over the whole screen.
const vertexShader = `
  attribute vec3 aStart, aEnd;
  attribute vec4 aChannel;
  uniform vec2 uViewport;
  uniform float uTime;
  varying float vAcross, vEnergy, vBranch;
  #include <fog_pars_vertex>
  void main() {
    vec3 a=(modelViewMatrix*vec4(aStart,1.)).xyz, b=(modelViewMatrix*vec4(aEnd,1.)).xyz;
    float nearZ=-projectionMatrix[3][2]/(projectionMatrix[2][2]-1.);
    if(max(-a.z,-b.z)<-nearZ){gl_Position=vec4(2.,2.,2.,1.);return;}
    if(a.z>nearZ) a=mix(a,b,(nearZ-a.z)/(b.z-a.z));
    if(b.z>nearZ) b=mix(b,a,(nearZ-b.z)/(a.z-b.z));
    vec4 ca=projectionMatrix*vec4(a,1.), cb=projectionMatrix*vec4(b,1.);
    vec2 delta=(cb.xy/cb.w-ca.xy/ca.w)*uViewport;
    vec2 along=delta/max(length(delta),0.0001), side=vec2(-along.y,along.x);
    vec4 mvPosition=vec4(mix(a,b,position.y),1.);
    gl_Position=projectionMatrix*mvPosition;
    float halfWidth=clamp(aChannel.x*projectionMatrix[1][1]*uViewport.y/(2.*gl_Position.w),1.8,22.);
    gl_Position.xy+=(side*position.x*halfWidth+along*(position.y-.5)*min(halfWidth*.33,length(delta)*.08))*2.*gl_Position.w/uViewport;
    float age=clamp((uTime-aChannel.z)*aChannel.w,0.,1.);
    vAcross=position.x;
    float pulse=1.-smoothstep(0.,.19,age);
    float returnStroke=smoothstep(.20,.29,age)*(1.-smoothstep(.29,.53,age));
    vEnergy=(max(pulse,returnStroke*.49)+.36*(1.-smoothstep(.1,1.,age)))*aChannel.y;
    vBranch=1.-aChannel.y;
    #include <fog_vertex>
  }`;
const fragmentShader = `
  uniform float uGain;
  varying float vAcross, vEnergy, vBranch;
  #include <fog_pars_fragment>
  void main(){
    float d=abs(vAcross), aa=max(fwidth(d),.028);
    float core=1.-smoothstep(.11-aa*.45,.2+aa*.45,d);
    float halo=exp(-d*d*9.);
    vec3 color=mix(vec3(.12,.38,1.65),vec3(.32,.23,1.10),vBranch)*halo+
      vec3(1.65,2.10,2.55)*core;
    gl_FragColor=vec4(color,vEnergy*uGain*(1.-smoothstep(.70,1.,d)));
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function strikePath(flash, socket) {
  let seed=2166136261;
  for(const c of flash.id)seed=Math.imul(seed^c.charCodeAt(0),16777619);
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const start=new THREE.Vector3().copy(flash.origin),end=new THREE.Vector3().copy(flash.position);
  const span=start.distanceTo(end);
  if(span<.015)return [];
  const axis=end.clone().sub(start).normalize();
  const side=new THREE.Vector3().crossVectors(axis,Math.abs(axis.y)<.9?new THREE.Vector3(0,1,0):new THREE.Vector3(1,0,0)).normalize();
  const up=new THREE.Vector3().crossVectors(axis,side);
  const segments=[];
  function channel(from,to,steps,roughness,width,power,taper) {
    const points=new Array(steps+1);
    points[0]=from;points[steps]=to;
    for(let stride=steps;stride>=2;stride/=2){
      for(let i=0;i<steps;i+=stride){
        const displacement=roughness*(stride/steps)**.75;
        points[i+stride/2]=points[i].clone().lerp(points[i+stride],.5)
          .addScaledVector(side,(random()-.5)*displacement).addScaledVector(up,(random()-.5)*displacement);
      }
    }
    for(let i=0;i<steps;i++)segments.push({a:points[i],b:points[i+1],width:width*(1-taper*i/steps),power});
    return points;
  }
  // Keep the trunk on the confirmed ray and let just its first metre meet the
  // visible palm. Chain arcs always start at the struck target.
  const girth=THREE.MathUtils.clamp(span*.021,.05,.24);
  const trunk=channel(start,end,32,Math.min(2.2,span*.095),girth,1,.25);
  if(socket && socket.distanceTo(start)<3 && socket.distanceTo(end)<span+1.5){
    const offset=socket.clone().sub(start);
    for(let i=0;i<32;i++)trunk[i].addScaledVector(offset,Math.max(0,1-i*span/32/1.5));
  }
  const bend=Math.min(2.7,span*.15);
  for(let j=0;j<4;j++){
    const at=4+6*j+Math.floor(random()*3),reach=3+Math.floor(random()*3),angle=(j+random()*.7)*2.40;
    const lateral=side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));
    const tip=trunk[at+reach].clone().addScaledVector(lateral,bend*(.55+random()*.45));
    const fork=channel(trunk[at],tip,8,bend*.48,girth*.65,.63,.68);
    const spur=fork[6].clone().addScaledVector(lateral,bend*.18).addScaledVector(up,bend*(random()-.5)*.65);
    channel(fork[3],spur,4,bend*.17,girth*.40,.34,.66);
  }
  if(flash.normal&&flash.contact){
    const normal=new THREE.Vector3().copy(flash.normal).normalize(),offset=normal.dot(flash.contact);
    for(const segment of segments)for(const p of [segment.a,segment.b]){
      if(p===start||p===end)continue;
      const penetration=offset-normal.dot(p);
      if(penetration>0)p.addScaledVector(normal,penetration);
    }
  }
  return segments;
}

export function createLightningView({getCastOrigin,reducedMotion=false}={}) {
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,0,0,1,0,0,-1,1,0,1,1,0],3));
  geometry.setIndex([0,1,2,2,1,3]);
  const attribute=size=>new THREE.InstancedBufferAttribute(new Float32Array(MAX_SEGMENTS*size),size).setUsage(THREE.DynamicDrawUsage);
  const starts=attribute(3),ends=attribute(3),channels=attribute(4);
  geometry.setAttribute('aStart',starts);geometry.setAttribute('aEnd',ends);geometry.setAttribute('aChannel',channels);geometry.instanceCount=0;
  const material=new THREE.ShaderMaterial({name:'storm-channels',vertexShader,fragmentShader,
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),uTime:{value:0},uViewport:{value:new THREE.Vector2(1280,720)},uGain:{value:reducedMotion?.55:.92}},
    fog:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
  const mesh=new THREE.Mesh(geometry,material);mesh.name='lightning-branched-channels';mesh.visible=false;mesh.frustumCulled=false;
  const cache=new Map(),hand=new THREE.Vector3();let count=0,epoch=0;
  function update(time,flashes){
    let changed=false;
    for(const [id,path] of cache)if(time<path.startAt||time>=path.endAt||!flashes?.length){cache.delete(id);changed=true;}
    if(!cache.size)epoch=time;
    for(const f of flashes||[]){
      if(cache.size>=MAX_STRIKES)break;
      if(time<f.startAt||time>=f.endAt||cache.has(f.id))continue;
      const primary=f.id.endsWith(':orb');
      const socket=primary?getCastOrigin?.(f.id.slice(0,-4),hand):null;
      const segments=strikePath(f,socket);
      cache.set(f.id,{segments,startAt:f.startAt,endAt:f.endAt});changed=true;
    }
    if(changed){
      count=0;
      for(const {segments,startAt,endAt} of cache.values())for(const {a,b,width,power} of segments){
        starts.setXYZ(count,a.x,a.y,a.z);ends.setXYZ(count,b.x,b.y,b.z);
        channels.setXYZW(count,width,power,startAt-epoch,1/(endAt-startAt));count++;
      }
      if(count)for(const attr of [starts,ends,channels]){
        attr.clearUpdateRanges();attr.addUpdateRange(0,count*attr.itemSize);attr.needsUpdate=true;
      }
      geometry.instanceCount=count;mesh.visible=count>0;
    }
    material.uniforms.uTime.value=time-epoch;
    material.uniforms.uViewport.value.set(globalThis.innerWidth||1280,globalThis.innerHeight||720);
  }
  return {mesh,update,setReducedMotion(enabled){material.uniforms.uGain.value=enabled?.55:.92;},
    dispose(){cache.clear();geometry.dispose();material.dispose();}};
}
