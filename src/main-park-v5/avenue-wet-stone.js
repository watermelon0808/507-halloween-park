// Project the actual luminous bulb and shop-window meshes onto three height
// slices. The wet street samples the slices along a reflected sightline. This
// keeps thin lantern trails anchored to the fixtures without a second camera.
const W = 256, H = 512;
const X0 = -12, Z0 = -175, WIDTH = 24, LENGTH = 78;

function recordFixtures(T, scene, atlas) {
  const mask = new Uint8Array(W * H * 3);
  const point = new T.Vector3();
  let meshes = 0;
  scene.updateMatrixWorld(true);
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const name = mesh.name.toLowerCase().replace(/[^a-z]/g, '');
    const bulbs = name.includes('warmmoonwhiteeveninglightbulbs');
    const window = name.includes('singlelanternfanlightovershopdoorlitpanes');
    if (!bulbs && !window) return;
    meshes++;
    const attr = mesh.geometry.getAttribute('position');
    for (let i = 0; i < attr.count; i++) {
      point.fromBufferAttribute(attr, i).applyMatrix4(mesh.matrixWorld);
      const u = Math.round((point.x-X0)/WIDTH*(W-1));
      const v = Math.round((point.z-Z0)/LENGTH*(H-1));
      if (u < 1 || u >= W-1 || v < 1 || v >= H-1) continue;
      const high = T.MathUtils.clamp((point.y-9.15)/1.36, 0, 1);
      const p = (v*W+u)*3;
      if (window) mask[p] = 255;
      else {
        mask[p+1] = Math.max(mask[p+1], Math.round(255*(1-high)));
        mask[p+2] = Math.max(mask[p+2], Math.round(255*high));
      }
    }
  });
  // A small elliptical footprint for filtered lamps. Mipmaps take care of
  // camera distance; several neighbouring stones never read a single hot pixel.
  const pixels = atlas.image.data;
  for (let y = 4; y < H-4; y++) for (let x = 4; x < W-4; x++) {
    const p = (y*W+x)*3;
    if (!(mask[p] || mask[p+1] || mask[p+2])) continue;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const f = Math.exp(-(.28*i*i+.35*j*j)), dst = ((y+j)*W+x+i)*4;
      for (let c=0;c<3;c++) pixels[dst+c] = Math.max(pixels[dst+c],Math.round(mask[p+c]*f));
    }
  }
  atlas.needsUpdate = true;
  return meshes;
}

export function finishAvenue(T, scene, material, registerUpdate) {
  const atlas = new T.DataTexture(new Uint8Array(W*H*4),W,H);
  atlas.generateMipmaps=true;atlas.minFilter=T.LinearMipmapLinearFilter;atlas.magFilter=T.LinearFilter;
  atlas.needsUpdate=true;
  const night={value:0};
  let captured=false;
  registerUpdate?.((seconds,isNight)=>{
    if (!captured && isNight) {
      material.userData.reflectedFixtureMeshes=recordFixtures(T,scene,atlas);
      captured=true;
    }
    night.value=Number(isNight);
    material.roughness=isNight?.385:.81;
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.parkWetNight=night;
    shader.uniforms.parkWetLights={value:atlas};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      varying vec3 stoneWorld;
      varying float polish;`)
      .replace('#include <uv_vertex>',`#include <uv_vertex>
      vec4 course=vec4(position,1.);
      #ifdef USE_INSTANCING
        course=instanceMatrix*course;
        polish=fract(dot(instanceMatrix[3].xz,vec2(.7183,.3131)));
      #else
        polish=fract(dot(color.rgb,vec3(19.344,11.313,7.417)));
      #endif
      stoneWorld=(modelMatrix*course).xyz;
      vec2 courseUV=vec2(dot(stoneWorld.xz,vec2(.53,.12)),dot(stoneWorld.xz,vec2(-.12,.53)));
      vMapUv=courseUV;
      vNormalMapUv=courseUV;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 stoneWorld;
      varying float polish;
      uniform float parkWetNight;
      uniform sampler2D parkWetLights;
      vec3 lampSlice(vec2 origin,float h,vec3 ray){
        vec2 uv=(origin+ray.xz*(h/max(.045,ray.y))-vec2(-12.,-175.))/vec2(24.,78.);
        return texture2D(parkWetLights,uv).rgb;
      }`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        // Rain darkens the stone body while leaving its warm-grey mineral visible.
        diffuseColor.rgb*=mix(vec3(1.),vec3(.56,.66,.76),parkWetNight);`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        float wetFinish=clamp(roughnessFactor+(polish-.5)*.100+(sampledDiffuseColor.g-.72)*.10,.32,.45);
        roughnessFactor=mix(roughnessFactor,wetFinish,parkWetNight);`)
      .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        if(parkWetNight>.5 && stoneWorld.z < -72. && stoneWorld.z > -192.){
          vec3 eye=normalize(cameraPosition-stoneWorld);
          // Millimetre-scale surface variation breaks the reflection between stones.
          vec3 ripple=normalize(mix(vec3(0.,1.,0.),transformDirectionByInverseViewMatrix(normal,viewMatrix),.23));
          vec3 reflected=reflect(-eye,ripple);
          vec3 shelves=vec3(lampSlice(stoneWorld.xz,6.41-stoneWorld.y,reflected).r,
                            lampSlice(stoneWorld.xz,9.15-stoneWorld.y,reflected).g,
                            lampSlice(stoneWorld.xz,10.51-stoneWorld.y,reflected).b);
          float viewGlaze=.12+.55*pow(1.-clamp(eye.y,0.,1.),2.);
          vec3 tint=shelves.r*vec3(.69,.34,.12)+(shelves.g+shelves.b)*vec3(.71,.53,.32);
          reflectedLight.indirectSpecular+=tint*viewGlaze*mix(.75,1.13,polish)*smoothstep(.04,.13,reflected.y);
        }`);
  };
  material.customProgramCacheKey=()=> 'v5-cut-stone-wet-glints-1';
}
