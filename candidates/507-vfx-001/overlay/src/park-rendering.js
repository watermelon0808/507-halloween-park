import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {paradeFocusDistance, renderParadePhoto} from './world-v1/parade-photo-focus.js';
import {ParkFogPass,fogCompositeUniforms,compositeParkFog} from './world-v1/vfx-001-fog.js';

export const PARK_RENDERING = Object.freeze({
  bloomThreshold: 1.5, bloomStrength: 0.18, bloomRadius: 0.24,
  environmentIntensity: 0.16, maxPixelRatio: 1.5,
});

// This field lives in linear RG8. Its geometry covers only the projected
// plume; pixels elsewhere can keep their old values and are never sampled.
function createFireHeatField() {
  const bounds=new THREE.Vector4(.5,.5,.02,.02);
  const target=new THREE.WebGLRenderTarget(1,1,{format:THREE.RGFormat,depthBuffer:false,
    stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,generateMipmaps:false});
  target.texture.name='park-fire-heat-offsets';
  const material=new THREE.RawShaderMaterial({
    name:'FireHeatOffsets',depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false,
    uniforms:{heatBounds:{value:bounds},phase:{value:0}},
    vertexShader:`precision highp float;
      attribute vec3 position; uniform vec4 heatBounds; varying vec2 p;
      void main(){p=position.xy;gl_Position=vec4(2.*(heatBounds.xy+p*heatBounds.zw)-1.,0.,1.);}`,
    fragmentShader:`precision highp float;
      uniform float phase; varying vec2 p;
      void main(){
        float plume=(1.-smoothstep(.16,.94,dot(p,p)))*smoothstep(.0,.12,dot(p,p));
        float wave=sin(7.*p.y-3.7*phase+2.8*sin(3.*p.x+phase));
        vec2 offset=vec2(wave+.29*sin(11.*p.y+2.*p.x-5.*phase),.46*sin(6.*p.x+3.*p.y+2.3*phase));
        gl_FragColor=vec4(vec2(128./255.)+offset*(.36*plume),0.,1.);
      }`,
  });
  const scene=new THREE.Scene(),camera=new THREE.Camera(),geometry=new THREE.PlaneGeometry(2,2);
  const quad=new THREE.Mesh(geometry,material);quad.frustumCulled=false;scene.add(quad);
  let warmed=false;
  function draw(renderer){
    const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const autoClear=renderer.autoClear;
    try{renderer.autoClear=false;renderer.setRenderTarget(target);renderer.render(scene,camera);}
    finally{renderer.autoClear=autoClear;renderer.setRenderTarget(previous,face,mip);}
  }
  return {bounds,target,material,draw,
    warm(renderer){if(!warmed){draw(renderer);warmed=true;}},
    resize(w,h){target.setSize(Math.max(1,Math.ceil(w/2)),Math.max(1,Math.ceil(h/2)));},
    dispose(){geometry.dispose();material.dispose();target.dispose();},
  };
}

// The park has one scene render. The other passes only process its HDR image.
export function createParkRendering({ renderer, scene, camera,profile=PARK_RENDERING }) {
  let composer, renderPass, bloomPass, outputPass, environmentTarget;
  const fogPass = profile.localParkFog ? new ParkFogPass(camera) : null;
  let low = false, disposed = false, environmentActive = false;
  let previousEnvironment, previousIntensity;
  let useDepthFocus=false,lookBlend=0,focusDistance=28;
  let heat,heatCount=0,heatDrawn=false,heatTime=0,heatStrength=0;
  const maxHeatSources=8,heatSources=new Float64Array(maxHeatSources*5),projected=new THREE.Vector3();
  const size = renderer.getSize(new THREE.Vector2());
  let width = size.x, height = size.y;

  function restoreEnvironment() {
    if (!environmentActive) return;
    scene.environment = previousEnvironment;
    scene.environmentIntensity = previousIntensity;
    environmentActive = false;
  }

  function prepareComposer() {
    if (!composer) {
      const samples=Math.min(renderer.capabilities?.maxSamples??0,Math.max(0,profile.antialiasSamples??0));
      const target=samples?new THREE.WebGLRenderTarget(width,height,{type:THREE.HalfFloatType,samples}):undefined;
      composer = new EffectComposer(renderer,target);
      renderPass = new RenderPass(scene, camera);
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), profile.bloomStrength??PARK_RENDERING.bloomStrength, profile.bloomRadius??PARK_RENDERING.bloomRadius, profile.bloomThreshold??PARK_RENDERING.bloomThreshold);
      outputPass = new OutputPass();
      if(profile.cinematicLook){
        heat=createFireHeatField();
        // RenderPass and Bloom both write the same readBuffer. OutputPass goes
        // to the screen, so retaining it avoids a second full-size depth map.
        outputPass.needsSwap=false;
        composer.readBuffer.depthTexture=new THREE.DepthTexture(composer.readBuffer.width,composer.readBuffer.height,THREE.UnsignedIntType);
        Object.assign(outputPass.uniforms,{
          lookNight:{value:0},lookDepth:{value:null},lookClip:{value:new THREE.Vector2()},
          lookTexel:{value:new THREE.Vector2()},lookFocus:{value:0},lookLens:{value:0},
          heatMap:{value:heat.target.texture},heatBounds:{value:heat.bounds},heatInfo:{value:new THREE.Vector3()},
          parkFogField:{value:fogPass?.field.texture??null},parkFogTexel:{value:new THREE.Vector2(1,1)},
          parkFogTiles:{value:fogPass?.tiles.texture??null},
          parkFogEnabled:{value:0},parkFogDebug:{value:0},parkFogLow:{value:0},
        });
        outputPass.material.fragmentShader=outputPass.material.fragmentShader
          .replace('void main() {',`
            uniform float lookNight, lookFocus, lookLens;
            uniform sampler2D lookDepth;
            uniform vec2 lookClip, lookTexel;
            uniform sampler2D heatMap;
            uniform vec4 heatBounds;
            uniform vec3 heatInfo;
            float depthAt(vec2 uv){
              float d=texture2D(lookDepth,uv).r;
              return lookClip.x*lookClip.y/mix(lookClip.y,lookClip.x,d);
            }
            uniform float parkFogLow;
            ${fogPass?fogCompositeUniforms:''}
            vec2 refractedUV(vec2 uv){
              if(heatInfo.x<=0.)return uv;
              vec2 local=(uv-heatBounds.xy)/heatBounds.zw;
              float radial=dot(local,local);
              if(radial>=.86)return uv;
              // Compare both screen samples against the near face of the hot
              // volume. A foreground railing cannot leak across its silhouette.
              float front=heatInfo.y-heatInfo.z*sqrt(max(0.,1.-radial));
              float depth=depthAt(uv);
              if(depth<=front)return uv;
              vec2 safe=clamp(uv,heatBounds.xy-heatBounds.zw+2.*lookTexel,heatBounds.xy+heatBounds.zw-2.*lookTexel);
              vec2 delta=(texture2D(heatMap,safe).rg-vec2(128./255.))*heatInfo.x*lookTexel;
              vec2 shifted=clamp(uv+delta,.5*lookTexel,1.-.5*lookTexel);
              float visible=smoothstep(front,front+.06,min(depth,depthAt(shifted)));
              return mix(uv,shifted,visible);
            }
            vec4 lensSample(vec2 uv){
              vec4 base=texture2D(tDiffuse,uv);
              if(lookLens<.01)return base;
              float depth=depthAt(uv);
              if(depth>lookClip.y*.98)return base;
              float coc=lookLens*smoothstep(lookFocus,lookFocus*3.8,depth);
              if(coc<.42)return base;
              vec3 gathered=base.rgb*2.;float total=2.;
              for(int i=0;i<4;i++){
                float angle=1.57*float(i)+.78;
                vec2 p=clamp(uv+vec2(cos(angle),sin(angle))*coc*lookTexel,lookTexel,vec2(1.)-lookTexel);
                float accept=step(max(lookFocus,depth*.72),depthAt(p));
                gathered+=texture2D(tDiffuse,p).rgb*accept;total+=accept;
              }
              return vec4(gathered/total,base.a);
            }
            void main() {
          `)
          .replace('gl_FragColor = texture2D( tDiffuse, vUv );',`
            gl_FragColor=lensSample(refractedUV(vUv));
            ${fogPass?compositeParkFog:''}
            if(parkFogLow<.5){
            vec3 color=gl_FragColor.rgb;
            float light=dot(color,vec3(.2126,.7152,.0722));
            color*=mix(mix(vec3(.89,.98,1.09),vec3(1.06,1.015,.93),smoothstep(.026,.80,light)),vec3(1.),1.-lookNight);
            vec2 q=(vUv-.5)*vec2(1.16,1.);
            gl_FragColor.rgb=color*(1.-smoothstep(.23,.69,length(q))*mix(.065,.115,lookNight));
            }
          `);
      }
      composer.addPass(renderPass);
      if(fogPass)composer.addPass(fogPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      composer.setPixelRatio(Math.min(renderer.getPixelRatio(), PARK_RENDERING.maxPixelRatio));
      composer.setSize(width, height);
      heat?.resize(composer.readBuffer.width,composer.readBuffer.height);
    }
  }

  function prepareLook(photoSubjects){
    if(!profile.cinematicLook)return;
    const {width,height}=composer.readBuffer;
    const u=outputPass.uniforms;
    u.lookNight.value=lookBlend;u.lookLens.value=useDepthFocus&&!photoSubjects?.length?Math.min(3,height*.0038):0;u.lookFocus.value=focusDistance;
    u.lookDepth.value=composer.readBuffer.depthTexture;u.lookClip.value.set(camera.near,camera.far);u.lookTexel.value.set(1/width,1/height);
    if(fogPass){
      const active=fogPass.active();
      fogPass.enabled=active;
      u.parkFogEnabled.value=active?1:0;u.parkFogDebug.value=fogPass.settings.debug==='density'?1:0;
      const field=fogPass.dimensions(composer.readBuffer);
      u.parkFogTexel.value.set(1/field[0],1/field[1]);u.parkFogLow.value=low?1:0;
    }
  }

  function prepareHeat(delta,photograph){
    heatDrawn=false;heatStrength=0;
    if(!heat)return;
    const info=outputPass.uniforms.heatInfo.value;
    info.x=0;
    heatTime=(heatTime+Math.min(delta,.1))%512;
    if(photograph||!heatCount)return;
    camera.updateWorldMatrix(true,false);
    const w=composer.readBuffer.width,h=composer.readBuffer.height,p=camera.projectionMatrix.elements;
    let best=0;
    for(let i=0;i<heatCount;i++){
      const k=i*5,r=heatSources[k+4],strength=heatSources[k+3];
      projected.fromArray(heatSources,k).applyMatrix4(camera.matrixWorldInverse);
      const z=-projected.z;
      if(z<Math.max(camera.near+r*.2,r*.6)||z-r>camera.far)continue;
      const pixels=Math.min(h*.22,h*.5*p[5]*r/z);
      if(pixels<5)continue;
      projected.applyMatrix4(camera.projectionMatrix);
      const x=projected.x*.5+.5,y=projected.y*.5+.5,rx=pixels/w,ry=pixels/h;
      if(x+rx<=0||y+ry<=0||x-rx>=1||y-ry>=1)continue;
      const score=strength*pixels;
      if(score<=best)continue;
      best=score;heatStrength=strength;
      heat.bounds.set(x,y,rx,ry);info.set(Math.min(13,pixels*.24)*strength,z,r);
    }
    if(best>0){heat.material.uniforms.phase.value=heatTime;heat.draw(renderer);heatDrawn=true;}
  }

  function prepare() {
    prepareComposer();
    heat?.warm(renderer);
    if (!environmentTarget) {
      const room = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(renderer);
      try {
        environmentTarget = pmrem.fromScene(room, 0.06, 0.1, 100, { size: 128 });
        environmentTarget.texture.name = 'park-neutral-reflections';
      } finally {
        room.dispose(); pmrem.dispose();
      }
    }
    if (!environmentActive) {
      previousEnvironment = scene.environment;
      previousIntensity = scene.environmentIntensity;
      scene.environment = environmentTarget.texture;
      scene.environmentIntensity = PARK_RENDERING.environmentIntensity;
      environmentActive = true;
    }
  }

  return {
    fogPass,
    compileAsync(root = scene, view = camera, targetScene = scene) {
      if (disposed) throw new Error('Park rendering disposed during shader warmup');
      const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      if (!low && !disposed) prepareComposer();
      try {
        // Match the actual RenderPass HDR target. Three gathers shader programs
        // synchronously; loading RAFs must see the original target before await.
        renderer.setRenderTarget(!low && !disposed ? composer.readBuffer : null);
        const compiling = renderer.compileAsync(root, view, targetScene);
        const programs = renderer.info.programs, compiledPrograms = programs.slice();
        return compiling.then(value => {
          if (disposed) throw new Error('Park rendering disposed during shader warmup');
          if (renderer.info.programs !== programs) throw new Error('WebGL context changed during shader warmup');
          // Three 0.186.1 waits for linking but leaves both location caches lazy.
          // getUniforms initializes those caches and preserves shader diagnostics.
          for (const program of compiledPrograms) {
            if (!programs.includes(program) || !program.program || !program.isReady()) continue;
            program.getUniforms();
            if (program.diagnostics?.runnable === false) throw new Error(`Shader warmup failed: ${program.name || program.id}`);
          }
          return value;
        });
      } finally {
        renderer.setRenderTarget(previous, face, mip);
      }
    },
    render(dt, enabled = true, photoSubjects = null) {
      const effects = enabled && (!low || fogPass?.active()) && !disposed;
      heatDrawn=false;heatStrength=0;
      if(effects && low){restoreEnvironment();prepareComposer();}
      else if (effects) prepare();
      else restoreEnvironment();
      const autoReset = renderer.info.autoReset;
      renderer.info.reset();
      renderer.info.autoReset = false;
      try {
        // RenderPass writes linear HDR; OutputPass alone applies renderer tone
        // mapping and output color space. Preserve the renderer's own settings.
        if (effects) {
          bloomPass.enabled=!low;
          prepareLook(photoSubjects);
          const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
          prepareHeat(delta,!!photoSubjects?.length);
          if (photoSubjects?.length) {
            camera.updateWorldMatrix(true, false);
            return renderParadePhoto(renderer, composer, camera, paradeFocusDistance(camera, photoSubjects), () => composer.render(delta));
          }
          composer.render(delta);
        } else renderer.render(scene, camera);
      } finally {
        heatCount=0;
        renderer.info.autoReset = autoReset;
      }
    },
    resize(nextWidth, nextHeight) {
      if (!Number.isFinite(nextWidth) || !Number.isFinite(nextHeight) || !(nextWidth > 0 && nextHeight > 0)) return;
      width = nextWidth; height = nextHeight;
      if (composer) {
        composer.setPixelRatio(Math.min(renderer.getPixelRatio(), PARK_RENDERING.maxPixelRatio));
        composer.setSize(width, height);
        heat?.resize(composer.readBuffer.width,composer.readBuffer.height);
      }
    },
    setQuality(value) { low = !!value; if (low) restoreEnvironment(); },
    setFireHeat(position,strength,radius,reducedMotion=false){
      if(disposed||low||!profile.cinematicLook||!position||!Number.isFinite(position.x)||!Number.isFinite(position.y)||
        !Number.isFinite(position.z)||!Number.isFinite(strength)||!Number.isFinite(radius)||strength<=0||radius<=0)return;
      const amount=Math.min(1,strength)*(reducedMotion?.5:1);
      let i=heatCount;
      if(i===maxHeatSources){
        i=0;for(let j=1;j<maxHeatSources;j++)if(heatSources[j*5+3]<heatSources[i*5+3])i=j;
        if(heatSources[i*5+3]>=amount)return;
      }else heatCount++;
      const k=i*5;heatSources[k]=position.x;heatSources[k+1]=position.y;heatSources[k+2]=position.z;
      heatSources[k+3]=amount;heatSources[k+4]=radius;
    },
    setLook(night,focusEnabled=false,focus=28) {
      lookBlend=night;useDepthFocus=!!focusEnabled;focusDistance=focus;
      if(!bloomPass||!profile.cinematicLook)return;
      const target=profile.nightBloom;
      bloomPass.threshold=THREE.MathUtils.lerp(1.38,target?.threshold??1.07,night);
      bloomPass.strength=THREE.MathUtils.lerp(.19,target?.strength??.44,night);
      bloomPass.radius=THREE.MathUtils.lerp(.22,target?.radius??.35,night);
    },
    setAntialiasSamples(value){profile={...profile,antialiasSamples:value};if(composer){const samples=Math.min(renderer.capabilities?.maxSamples??0,Math.max(0,value));for(const t of[composer.renderTarget1,composer.renderTarget2])if(t.samples!==samples){t.samples=samples;t.dispose();}}},
    stats:()=>({antialiasSamples:composer?.renderTarget1.samples??0,fireHeat:{drawCalls:heatDrawn?1:0,
      strength:heatStrength,width:heat?.target.width??0,height:heat?.target.height??0}}),
    dispose() {
      if (disposed) return;
      disposed = true; restoreEnvironment();
      renderPass?.dispose(); bloomPass?.dispose(); outputPass?.dispose();
      composer?.dispose(); heat?.dispose();fogPass?.dispose();environmentTarget?.dispose();
    },
  };
}
