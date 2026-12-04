import * as THREE from 'three';
import {Pass, FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {FogTiles} from './vfx-001-fog-tiles.js';

const profiles = {
  low: {scale:.25, volumes:9, lights:3, samples:2},
  medium: {scale:.375, volumes:17, lights:5, samples:3},
  high: {scale:.5, volumes:26, lights:8, samples:4},
};
const defaults = Object.freeze({enabled:true, quality:'auto', density:1, height:1, extent:1, tint:'#ffffff',
  noiseScale:1, speed:1, windAngle:0, scattering:1, edge:1, nightWeight:1, debug:'off'});
const ranges = {density:[0,3], height:[.25,3], extent:[.4,2], noiseScale:[.2,4], speed:[0,3], windAngle:[-180,180], scattering:[0,3], edge:[.4,2.5], nightWeight:[0,1.5]};
const MAX_V = 26, MAX_L = 8;
const vectors = (count) => Array.from({length:count},()=>new THREE.Vector4());
function seedFor(record,position){
  let hash=2166136261;
  for(const char of String(record.id??position.join(',')))hash=Math.imul(hash^char.charCodeAt(0),16777619);
  return (hash>>>0)/4294967296*701;
}
const vertex = `varying vec2 uvFog;
void main(){uvFog=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const fragment = `
varying vec2 uvFog;
uniform sampler2D sceneDepth;
uniform sampler2D fogTiles;
uniform mat4 inverseProjection, cameraWorld;
uniform float maxRange, elapsed, noiseScale, scatter, edge;
uniform int volumes, lights, samples;
uniform vec4 volumesA[26], volumesB[26], volumesC[26], volumesD[26], volumesE[26];
uniform vec4 sourcesA[8], sourcesB[8];
uniform vec3 tint;
float hash3(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec2 z=vec2(0.,1.);
  return mix(mix(mix(hash3(i+z.xxx),hash3(i+z.yxx),f.x),mix(hash3(i+z.xyx),hash3(i+z.yyx),f.x),f.y),
             mix(mix(hash3(i+z.xxy),hash3(i+z.yxy),f.x),mix(hash3(i+z.xyy),hash3(i+z.yyy),f.x),f.y),f.z);
}
void main(){
  uvec4 maskBytes=uvec4(texture2D(fogTiles,uvFog)*255.+.5);
  uint mask=maskBytes.r|(maskBytes.g<<8u)|(maskBytes.b<<16u)|(maskBytes.a<<24u);
  if(mask==0u){gl_FragColor=vec4(0.);return;}
  float depth=texture2D(sceneDepth,uvFog).r;
  vec4 eye=inverseProjection*vec4(uvFog*2.-1.,min(depth,.999999)*2.-1.,1.);
  vec3 raw=eye.xyz/eye.w;
  float end=min(length(raw),maxRange);
  vec3 dir=normalize(mat3(cameraWorld)*raw);
  vec3 origin=cameraWorld[3].xyz;
  float tau=0.;vec3 energy=vec3(0.);
  for(int i=0;i<26;i++){
    if(i>=volumes)break;
    if((mask&(1u<<uint(i)))==0u)continue;
    vec4 a=volumesA[i],b=volumesB[i],c=volumesC[i],d=volumesD[i],e=volumesE[i];
    vec3 rel=origin-a.xyz, localDir=dir;
    if(b.w>0.5){
      vec3 axis=d.xyz;
      vec3 side=normalize(cross(axis,abs(axis.y)>.93?vec3(1.,0.,0.):vec3(0.,1.,0.)));
      vec3 face=cross(side,axis);
      rel=vec3(dot(rel,side),dot(rel,axis),dot(rel,face));
      localDir=vec3(dot(dir,side),dot(dir,axis),dot(dir,face));
    }
    vec3 u=rel/b.xyz,v=localDir/b.xyz;
    float vv=dot(v,v), closest=-dot(u,v)/vv;
    // Solving around the closest point is stable for low, distant water layers.
    vec3 nearPoint=u+closest*v;
    float h2=1.-dot(nearPoint,nearPoint);
    if(h2<=0.)continue;
    float halfSpan=sqrt(h2/vv);
    float start=max(0.,closest-halfSpan), stop=min(end,closest+halfSpan);
    if(stop<=start)continue;
    vec3 illumination=c.rgb;
    for(int j=0;j<8;j++){
      if(j>=lights)break;
      vec4 light=sourcesA[j];
      vec3 delta=light.xyz-origin;
      float along=dot(delta,dir);
      vec3 perpendicular=delta-dir*along;
      float chord2=light.w*light.w-dot(perpendicular,perpendicular);
      if(chord2<=0.)continue;
      float halfChord=sqrt(chord2);
      float lo=max(start,along-halfChord),hi=min(stop,along+halfChord);
      if(hi<=lo)continue;
      float midOffset=.5*(lo+hi)-along;
      float gain=clamp((chord2-midOffset*midOffset)/(light.w*light.w),0.,1.);
      illumination+=sourcesB[j].rgb*(gain*gain*(hi-lo)/(stop-start)*sourcesB[j].w*scatter);
    }
    float weight=0.;
    for(int k=0;k<4;k++){
      if(k>=samples)break;
      float t=mix(start,stop,(float(k)+.5)/float(samples));
      vec3 p=u+v*t;
      float shape=1.-dot(p,p);
      if(b.w>.5){
        float cone=mix(.09,1.,clamp(.5+.5*p.y,0.,1.));
        shape=min(shape,1.-dot(p.xz,p.xz)/(cone*cone));
      }
      shape=smoothstep(0.,1.,clamp(shape,0.,1.));
      vec3 world=origin+dir*t;
      vec3 cloud=vec3(world.x*.22,world.y*.64,world.z*.22)*noiseScale
                 -vec3(e.x,0.,e.y)*elapsed;
      float w=noise3(cloud+vec3(e.z,0.,0.));
      float n=w*.72+.28*noise3(cloud*2.12+vec3(0.,3.7,1.6));
      weight+=pow(max(shape,.000001),edge)*smoothstep(.12,.83,n)*1.8;
    }
    float opticalDepth=(stop-start)*a.w*weight/float(samples)*(b.w>.5?scatter:1.);
    tau+=opticalDepth;
    energy+=illumination*opticalDepth;
  }
  float alpha=1.-exp(-min(tau,2.1));
  gl_FragColor=vec4(energy*tint*(alpha/max(tau,.00001)),alpha);
}
`;

// Bilateral upsampling uses scene depth on both sides of a low-resolution texel.
// At character and railing boundaries, a background fog sample cannot bleed over a nearer surface.
export const fogCompositeUniforms = `
uniform sampler2D parkFogField;
uniform sampler2D parkFogTiles;
uniform vec2 parkFogTexel;
uniform float parkFogEnabled, parkFogDebug;
vec4 readParkFog(vec2 uv){
  if(dot(texture2D(parkFogTiles,uv),vec4(1.))==0.)return vec4(0.);
  vec2 cell=uv/parkFogTexel-.5,base=floor(cell),f=fract(cell);
  float at=depthAt(uv),total=0.;
  vec4 fog=vec4(0.);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 k=vec2(float(i),float(j));
    vec2 sampleUV=clamp((base+k+.5)*parkFogTexel, .5*parkFogTexel, 1.-.5*parkFogTexel);
    float sceneZ=depthAt(sampleUV);
    vec2 w=mix(1.-f,f,k);
    float distanceError=abs(sceneZ-at)/(.09+.018*min(at,sceneZ));
    float fit=w.x*w.y/(1.+distanceError*distanceError*12.);
    fog+=texture2D(parkFogField,sampleUV)*fit;total+=fit;
  }
  // Very thin foreground geometry can be absent from all four coarse samples.
  return fog/max(total,.025);
}
`;
export const compositeParkFog = `
if(parkFogEnabled>.5){
  vec4 volume=readParkFog(vUv);
  gl_FragColor.rgb=parkFogDebug>.5?vec3(volume.a):gl_FragColor.rgb*(1.-volume.a)+volume.rgb;
}
`;

export class ParkFogPass extends Pass {
  constructor(camera){
    super();this.needsSwap=false;this.camera=camera;
    this.settings={...defaults};this.engineQuality='medium';this.regionAllowed=false;
    this.elapsed=0;this.previousTime=null;this.blend=0;this.width=1;this.height=1;
    this.frustum=new THREE.Frustum();this.vp=new THREE.Matrix4();this.sphere=new THREE.Sphere();
    this.field=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false,stencilBuffer:false,
      minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,generateMipmaps:false});
    this.field.texture.name='507 Local fog radiance and extinction';
    this.tiles=new FogTiles();
    this.uniforms={
      sceneDepth:{value:null},fogTiles:{value:this.tiles.texture},inverseProjection:{value:camera.projectionMatrixInverse},cameraWorld:{value:camera.matrixWorld},
      maxRange:{value:270},elapsed:{value:0},noiseScale:{value:1},scatter:{value:1},edge:{value:1},volumes:{value:0},lights:{value:0},samples:{value:3},
      volumesA:{value:vectors(MAX_V)},volumesB:{value:vectors(MAX_V)},volumesC:{value:vectors(MAX_V)},
      volumesD:{value:vectors(MAX_V)},volumesE:{value:vectors(MAX_V)},sourcesA:{value:vectors(MAX_L)},sourcesB:{value:vectors(MAX_L)},tint:{value:new THREE.Color()},
    };
    this.material=new THREE.ShaderMaterial({name:'507 depth-limited participating media',depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false,
      uniforms:this.uniforms,vertexShader:vertex,fragmentShader:fragment});
    this.quad=new FullScreenQuad(this.material);this.color=new THREE.Color();this.records=new WeakMap();this.volumeList=[];this.lightList=[];
    this.selectionState={volumes:{slots:[],candidates:[]},lights:{slots:[],candidates:[]}};
  }
  effectiveQuality(){return this.settings.quality==='auto'?this.engineQuality:this.settings.quality;}
  viewDistance(){return 270+330*THREE.MathUtils.smoothstep(this.camera.position.y,35,150);}
  dimensions(read){const scale=profiles[this.effectiveQuality()].scale;return [Math.max(1,Math.ceil(read.width*scale)),Math.max(1,Math.ceil(read.height*scale))];}
  active(){
    return this.regionAllowed&&this.settings.enabled&&this.settings.density>0&&
      (this.blend*this.settings.nightWeight>.001||this.hasDayVolumes&&this.blend<.999);
  }
  set(values={}){
    for(const [name,[min,max]] of Object.entries(ranges))if(Number.isFinite(values[name]))this.settings[name]=Math.max(min,Math.min(max,values[name]));
    if(typeof values.enabled==='boolean'&&this.settings.enabled!==values.enabled){this.settings.enabled=values.enabled;this.selectionState.volumes.initialized=false;this.selectionState.lights.initialized=false;}
    if(values.quality==='auto'||Object.hasOwn(profiles,values.quality))this.settings.quality=values.quality;
    if(/^#[\da-f]{6}$/i.test(values.tint||''))this.settings.tint=values.tint;
    if(['off','density'].includes(values.debug))this.settings.debug=values.debug;
    return {...this.settings};
  }
  reset(){Object.assign(this.settings,defaults);return this.set();}
  setSize(w,h){this.width=w;this.height=h;}
  setLayout(layout){this.layout=layout;this.hasDayVolumes=layout.volumes.some(v=>(v.dayWeight??.06)>0);}
  update({time,nightBlend,quality,enabled,reducedMotion}){
    if(this.previousTime!==null&&!reducedMotion)this.elapsed+=Math.max(0,Math.min(.15,time-this.previousTime))*this.settings.speed;
    this.selectionDelta=this.previousTime===null?0:Math.max(0,Math.min(.075,time-this.previousTime));
    this.previousTime=time;this.blend=nightBlend;this.regionAllowed=enabled;this.engineQuality=profiles[quality]?quality:'medium';
  }
  select(records,list,limit,isLight,maxRange=this.viewDistance()){
    const state=isLight?this.selectionState.lights:this.selectionState.volumes;
    const candidates=state.candidates;
    candidates.length=0;const camera=this.camera.position,extent=this.settings.extent;
    const targetFrame=state.frame=(state.frame??0)+1;
    for(const r of records){
      if(r.visible===false)continue;
      const p=isLight?r.position:r.center;
      if(!p||(isLight?!(r.intensity>0):!(r.density>0)))continue;
      if(!isLight&&((r.dayWeight??.06)*(1-this.blend)+this.blend*this.settings.nightWeight)<.0005)continue;
      const radius=isLight?r.range:Math.max(r.radius[0]*extent,r.radius[1]*this.settings.height,r.radius[2]*extent);
      this.sphere.center.fromArray(p);this.sphere.radius=radius*1.2;
      const distance=camera.distanceTo(this.sphere.center);
      if(distance-radius>maxRange||!this.frustum.intersectsSphere(this.sphere))continue;
      // Budget pressure from an object entering just outside the screen should
      // not switch off a visible street/lake patch when the camera turns.
      let margin=Infinity;
      for(const plane of this.frustum.planes)margin=Math.min(margin,plane.distanceToPoint(this.sphere.center)+this.sphere.radius);
      const viewWeight=THREE.MathUtils.smoothstep(margin,0,Math.max(2,distance*.14));
      const rangeWeight=1-THREE.MathUtils.smoothstep(distance-radius,maxRange*(235/270),maxRange);
      let record=this.records.get(r);
      if(!record){record={r,score:0,seed:seedFor(r,p)};this.records.set(r,record);}
      record.visibility=viewWeight*rangeWeight;
      record.score=record.visibility*(r.priority??1)*radius/(6+Math.max(0,distance-radius*.65));
      candidates.push(record);
    }
    candidates.sort((a,b)=>b.score-a.score);
    const cutoff=candidates[limit]?.score??0;
    candidates.length=Math.min(candidates.length,limit);
    for(const item of candidates){
      item.targetFrame=targetFrame;
      item.targetFade=item.visibility*(cutoff>0?THREE.MathUtils.smoothstep(item.score,cutoff,cutoff*1.30):1);
    }
    // Let outgoing entries finish fading before assigning their uniform slots
    // to another patch. Apply instantly after teleport, on startup or a tier change.
    const slots=state.slots;
    const jump=!state.initialized||state.limit!==limit||state.camera.distanceToSquared(camera)>144;
    if(jump){
      slots.length=0;
      for(const item of candidates){item.fade=item.targetFade;slots.push(item);}
      if(!state.camera)state.camera=new THREE.Vector3();
    }else{
      const step=Math.min(1,this.selectionDelta*4.5);
      for(let i=slots.length-1;i>=0;i--){
        const item=slots[i],target=item.targetFrame===targetFrame?item.targetFade:0;
        item.fade+=THREE.MathUtils.clamp(target-item.fade,-step,step);
        if(item.r.visible===false||(isLight&&!(item.r.intensity>0))||(item.fade<=.0001&&target===0))slots.splice(i,1);
      }
      for(const item of candidates){
        if(slots.length>=limit)break;
        if(item.targetFade>0&&!slots.includes(item)){item.fade=0;slots.push(item);}
      }
    }
    state.initialized=true;state.limit=limit;state.camera.copy(camera);
    list.length=0;
    for(const slot of slots)list.push(slot);
  }
  render(renderer,_write,read){
    if(!this.active()||!this.layout)return;
    const profile=profiles[this.effectiveQuality()],s=this.settings,u=this.uniforms;
    const [w,h]=this.dimensions(read);
    if(w!==this.field.width||h!==this.field.height)this.field.setSize(w,h);
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse));
    const maxRange=this.viewDistance();u.maxRange.value=maxRange;
    this.select(this.layout.volumes,this.volumeList,profile.volumes,false,maxRange);
    this.select(this.layout.lights,this.lightList,profile.lights,true,maxRange);
    const rot=s.windAngle*Math.PI/180,c=Math.cos(rot),sn=Math.sin(rot);
    this.tiles.reset();
    for(let i=0;i<this.volumeList.length;i++){
      const {r,seed,fade}=this.volumeList[i], p=r.center, radius=r.radius;
      const day=r.dayWeight??.06,night=r.nightWeight??1,weight=day*(1-this.blend)+night*this.blend*s.nightWeight;
      u.volumesA.value[i].set(p[0],p[1]+(r.kind==='beam'?0:radius[1]*(s.height-1)),p[2],r.density*weight*s.density*fade);
      u.volumesB.value[i].set(Math.max(.03,radius[0]*s.extent),Math.max(.03,radius[1]*s.height),Math.max(.03,radius[2]*s.extent),r.kind==='beam'?1:0);
      this.color.set(r.color);u.volumesC.value[i].set(this.color.r,this.color.g,this.color.b,0);
      const d=r.direction??[0,1,0];u.volumesD.value[i].set(d[0],d[1],d[2],0).normalize();
      if(u.volumesA.value[i].w>0)this.tiles.add(i,u.volumesA.value[i],u.volumesB.value[i],u.volumesD.value[i],this.vp,.000001,w,h);
      const wind=r.wind??[1,.2],v=(r.speed??.16)*.22;
      u.volumesE.value[i].set((wind[0]*c-wind[1]*sn)*v,(wind[0]*sn+wind[1]*c)*v,seed,0);
    }
    for(let i=0;i<this.lightList.length;i++){
      const {r,fade}=this.lightList[i];u.sourcesA.value[i].set(...r.position,Math.max(.1,r.range));
      this.color.set(r.color);u.sourcesB.value[i].set(this.color.r,this.color.g,this.color.b,Math.min(8,r.intensity)*fade);
    }
    this.tiles.commit();
    u.volumes.value=this.volumeList.length;u.lights.value=this.lightList.length;u.samples.value=profile.samples;
    u.elapsed.value=this.elapsed;u.noiseScale.value=s.noiseScale;u.scatter.value=s.scattering;u.edge.value=s.edge;u.tint.value.set(s.tint);
    u.sceneDepth.value=read.depthTexture;
    renderer.setRenderTarget(this.field);this.quad.render(renderer);
  }
  stats(){
    const active=this.active();
    return {enabled:this.settings.enabled,active,quality:this.effectiveQuality(),resolution:[this.field.width,this.field.height],
      activeVolumes:active?this.volumeList.length:0,activeLights:active?this.lightList.length:0,settings:{...this.settings}};
  }
  dispose(){this.field.dispose();this.tiles.dispose();this.material.dispose();this.quad.dispose();}
}
