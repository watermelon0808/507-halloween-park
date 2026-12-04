import * as T from 'three';
import { forumDressingPositions } from './forum-clearance.js';

const noise = `
  float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float noise21(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
               mix(hash21(i+vec2(0,1)),hash21(i+vec2(1)),f.x),f.y);
  }
  float clouds(vec2 p){return noise21(p)*.53+noise21(p*2.1)*.27+noise21(p*4.3)*.14+noise21(p*8.1)*.06;}
`;

function skyMaterial(night) {
  return new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,
    uniforms:{night:{value:night?1:0}}, vertexShader:`
      varying vec3 skyDirection;
      void main(){skyDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,fragmentShader:`
      varying vec3 skyDirection;
      uniform float night;
      ${noise}
      void main(){
        vec3 d=normalize(skyDirection);
        float h=max(0.,d.y);
        float zenith=sqrt(h);
        vec3 daylight=mix(vec3(.58,.74,.9),vec3(.115,.34,.64),zenith);
        vec3 dark=mix(vec3(.091,.139,.23),vec3(.012,.026,.067),zenith);
        float cloud=smoothstep(.48,.71,clouds(d.xz/(h+.15)*2.4));
        cloud*=smoothstep(.012,.22,h);
        daylight=mix(daylight,vec3(.9,.92,.94),cloud*.72);
        dark=mix(dark,vec3(.082,.117,.181),cloud*.44);
        float star=smoothstep(.998,1.,hash21(floor(d.xz/(h+.24)*570.)));
        dark+=vec3(.25,.32,.44)*star*(1.-cloud)*smoothstep(.08,.42,h);
        gl_FragColor=vec4(mix(daylight,dark,night),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `});
}

function addMist(group) {
  const material = new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{tick:{value:0}}, vertexShader:`
      varying vec2 planeUV;varying vec3 worldPos;
      void main(){planeUV=uv; vec4 wp=modelMatrix*instanceMatrix*vec4(position,1.);
        worldPos=wp.xyz; gl_Position=projectionMatrix*viewMatrix*wp;}
    `,fragmentShader:`
      uniform float tick;varying vec2 planeUV;varying vec3 worldPos;
      ${noise}
      void main(){
        vec2 uv=planeUV*2.-1.;
        float density=clouds(vec2(worldPos.x*.21+worldPos.z*.07-tick*.17,worldPos.y*.68+tick*.043));
        float edge=1.-smoothstep(.50,1.,length(vec2(uv.x,uv.y*.96)));
        float strength=edge*smoothstep(.18,.8,density)*.47;
        float dist=distance(worldPos,cameraPosition);
        strength*=smoothstep(2.5,9.,dist)*(1.-smoothstep(150.,275.,dist));
        float warmth=1.-smoothstep(5.,28.,length(worldPos.xz-vec2(0.,42.)));
        gl_FragColor=vec4(mix(vec3(.20,.28,.39),vec3(.48,.32,.19),warmth*.59),strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `});
  const sites=[[-11,4.78,41,23,2.2],[10,4.77,36,23,2.5],[-5,4.85,18,24,2.1],[7,4.84,0,25,2],
    [-8,4.83,-43,25,2],[6,4.77,-82,24,2.35],[-5,4.76,-104,19,2.2],[6,5.01,-138,24,2.4],
    [-6,4.88,-163,23,2.5],[11,5,-195,29,2.2],[-14,4.92,-199,26,2.6]];
  for(let i=0;i<21;i++){
    const a=i*2.39996, r=.36+(i%5)*.12;
    sites.push([Math.cos(a)*124*r,3.2+[.3,1.2,2.4][i%3],-330+Math.sin(a)*93*r,
      34+(i%3)*9,1.3+(i%3)*.68]);
  }
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),material,sites.length);
  mesh.name='山岚 · 贴地与贴水雾';mesh.frustumCulled=false;mesh.renderOrder=5;
  group.add(mesh);
  const dummy=new T.Object3D();
  return (time,eye)=>{
    material.uniforms.tick.value=time;
    for(let i=0;i<sites.length;i++){
      const [x,y,z,w,h]=sites[i];
      dummy.position.set(x,y,z);dummy.rotation.y=Math.atan2(eye.x-x,eye.z-z);
      dummy.scale.set(w,h,1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
}

export function createAtmosphere(renderer,scene,nightGroup) {
  const sky = new T.Mesh(new T.SphereGeometry(1900,32,16),skyMaterial(false));
  sky.frustumCulled=false;sky.renderOrder=-100;scene.add(sky);
  const environments=[];
  const pmrem=new T.PMREMGenerator(renderer);
  for (const dusk of [false,true]) {
    const studio=new T.Scene(), dome=new T.Mesh(new T.SphereGeometry(18,32,16),skyMaterial(dusk));
    studio.add(dome);
    const environment=pmrem.fromScene(studio,0,.1,80,{size:128});environments.push(environment);
    dome.geometry.dispose();dome.material.dispose();
  }
  pmrem.dispose();
  const hemi=new T.HemisphereLight(0xc4dcff,0xc9b69c,1.5);
  const sun=new T.DirectionalLight(0xfff1da,3.0);
  sun.castShadow=true;
  sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-42,right:42,top:42,bottom:-42,near:.25,far:195});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.027;sun.shadow.bias=-.00017;
  scene.add(sun,sun.target,hemi);
  const sites=[[-15,7.4,39,48,25],[15,7.4,39,48,25],[-7.7,5.7,48,8,11],[7.9,5.9,47,9,11],
    [0,19,32.8,9,9],[-5.7,8,23,11,15],[5.7,8,23,11,15],[20.5,7,46,13,12]];
  for(const [x,z] of forumDressingPositions)sites.push([x,5.38,z,8,16]);
  for(let i=0;i<10;i++)sites.push([i%2?4.2:-4.2,7.55,-107-i*6.1,11,17]);
  const lamps=Array.from({length:6},()=>{
    const lamp=new T.PointLight(0xffb46a,0,22,2);scene.add(lamp);return lamp;
  });
  const ord=sites.map((_,i)=>i), scores=new Float32Array(sites.length);
  const mist=addMist(nightGroup), direction=new T.Vector3(), focus=new T.Vector3();
  let previous, moved=new T.Vector3(Infinity,Infinity,Infinity);
  return function update(time,isNight,camera) {
    const changed=isNight!==previous;
    if(changed){
      previous=isNight;sky.material.uniforms.night.value=Number(isNight);
      scene.environment=environments[Number(isNight)].texture;
      scene.environmentIntensity=isNight?.40:.68;
      hemi.color.set(isNight?0x7794bd:0xcde5ff);
      hemi.groundColor.set(isNight?0x635152:0xcbbb9d);hemi.intensity=isNight?.86:1.4;
      sun.color.set(isNight?0xadc9f7:0xfff0d4);sun.intensity=isNight?.65:2.9;
      renderer.toneMappingExposure=isNight?.94:1.02;
      // Day should stay clear all the way across the park.
      scene.fog=isNight?new T.FogExp2(0x405574,.0022):null;
      renderer.shadowMap.needsUpdate=true;
    }
    const eye=camera.position;
    if(!camera.isOrthographicCamera)sky.position.copy(eye);
    else sky.position.set(eye.x,0,eye.z);
    if(changed || moved.distanceToSquared(eye)>4){
      moved.copy(eye); camera.getWorldDirection(direction);
      focus.copy(eye).addScaledVector(direction,20);focus.y=4.2;
      sun.target.position.copy(focus);
      sun.position.copy(focus).add(isNight?nightOffset:dayOffset);
      renderer.shadowMap.needsUpdate=true;
      for(let i=0;i<sites.length;i++){
        const [x,y,z]=sites[i];scores[i]=(x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2;
      }
      ord.sort((a,b)=>scores[a]-scores[b]);
      for(let i=0;i<lamps.length;i++){
        const [x,y,z,power,range]=sites[ord[i]],lamp=lamps[i];
        lamp.position.set(x,y,z);lamp.distance=range;lamp.intensity=isNight?power:0;
      }
    }
    if(isNight&&!camera.isOrthographicCamera)mist(time,eye);
    if(isNight)scene.fog.density=camera.isOrthographicCamera?.00030:
      .0015+.0007*T.MathUtils.smoothstep(-eye.z,165,240);
  };
}
const dayOffset=new T.Vector3(-63,68,43),nightOffset=new T.Vector3(-62,65,-34);
