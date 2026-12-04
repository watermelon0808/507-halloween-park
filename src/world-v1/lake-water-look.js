import {Color,CubeTexture,DataTexture,LinearFilter} from 'three';

export const PARK_LAKE_LOOK=Object.freeze({
 mirrorSize:512,cubeSize:32,roughness:.04,reflectivity:.8,rippleStrength:.15,streakAspect:7,fadeStart:70,farLimit:80,
});

function createLakeSkyCube(size){
 // OpenGL cube face order and texel orientation. The same directional
 // function shades adjacent faces, keeping the horizon continuous at seams.
 const faces=[
  (u,v)=>[1,-v,-u], (u,v)=>[-1,-v,u],
  (u,v)=>[u,1,v], (u,v)=>[u,-1,-v],
  (u,v)=>[u,-v,1], (u,v)=>[-u,-v,-1],
 ].map(direction=>{
  const rgba=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const ray=direction(2*(x+.5)/size-1,2*(y+.5)/size-1);
   const altitude=ray[1]/Math.hypot(...ray);
   const skyline=Math.exp(-17*altitude*altitude);
   const luminance=altitude>=0?.57+.43*skyline:.35+.65*skyline;
   const at=(y*size+x)*4;
   rgba[at]=Math.round(luminance*(234+21*skyline));
   rgba[at+1]=Math.round(luminance*(245+10*skyline));
   rgba[at+2]=Math.round(luminance*255);
   rgba[at+3]=255;
  }
  return new DataTexture(rgba,size,size);
 });
 const cube=new CubeTexture(faces);
 cube.name='main-park-lake-sky-reflection';
 cube.minFilter=LinearFilter;
 cube.generateMipmaps=false;
 cube.needsUpdate=true;
 return cube;
}

export function parkLakeMirrorWeight(view,lake){
 if(!lake)return 1;
 const x=view.x-lake.center.x,z=view.z-lake.center.z;
 const radius=Math.hypot(x/lake.radii.x,z/lake.radii.z);
 if(radius<=1)return 1;
 const metres=Math.hypot(x,z)*(1-1/radius);
 const t=Math.max(0,Math.min(1,(metres-PARK_LAKE_LOOK.fadeStart)/(PARK_LAKE_LOOK.farLimit-PARK_LAKE_LOOK.fadeStart)));
 return 1-t*t*(3-2*t);
}

export function configureParkLakeWater(material){
 const {mirrorSize,cubeSize,roughness,reflectivity,rippleStrength,streakAspect,fadeStart,farLimit}=PARK_LAKE_LOOK;
 const skyCube=createLakeSkyCube(cubeSize);
 material.addEventListener('dispose',()=>skyCube.dispose());
 Object.assign(material.uniforms,{
  parkMirrorStrength:{value:1},
  parkWaterHorizon:{value:new Color('#273349')},
  parkWaterSkyCube:{value:skyCube},
  parkMirrorTexel:{value:1/mirrorSize},
  parkLakeRoughness:{value:roughness},
  parkLakeReflectivity:{value:reflectivity},
  parkLakeRippleStrength:{value:rippleStrength},
  parkLakeStreakAspect:{value:streakAspect},
  parkLakeMirrorRange:{value:[fadeStart,farLimit]},
 });
 material.fragmentShader=`uniform float parkMirrorStrength;
uniform vec3 parkWaterHorizon;
uniform samplerCube parkWaterSkyCube;
uniform float parkMirrorTexel;
uniform float parkLakeRoughness;
uniform float parkLakeReflectivity;
uniform float parkLakeRippleStrength;
uniform float parkLakeStreakAspect;
uniform vec2 parkLakeMirrorRange;
`+material.fragmentShader
  .replace('vec3 worldToEye = eye-worldPosition.xyz;',
   'vec3 worldToEye = cameraPosition - worldPosition.xyz;')
  .replace(
   'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',
   `vec3 surfaceNormal = normalize(vec3(noise.x, noise.z, noise.y) * vec3(parkLakeRippleStrength, 1.0, parkLakeRippleStrength));`)
  .replace(
   'vec2 distortion = surfaceNormal.xz * ( 0.001 + 1.0 / distance ) * distortionScale;',
   `vec2 chop = vec2(noise.x * 1.8, noise.y * 0.65) * parkLakeRippleStrength;
     vec2 distortion = chop * (0.003 + 1.7 / max(distance, 1.5)) * distortionScale;`)
  .replace(
   'vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );',
   `float waterDistance = length(worldToEye.xz);
     float mirrorWeight = parkMirrorStrength * (1.0 - smoothstep(parkLakeMirrorRange.x, parkLakeMirrorRange.y, waterDistance));
     vec3 reflectionSample = vec3(0.0);
     if (mirrorWeight < 1.0) {
      vec3 skyRay = reflect(-eyeDirection, surfaceNormal);
      reflectionSample = textureCube(parkWaterSkyCube, skyRay).rgb * parkWaterHorizon;
     }
     if (mirrorWeight > .001) {
      vec2 uv = mirrorCoord.xy / mirrorCoord.w + distortion;
      vec2 spread = vec2(1.0, parkLakeStreakAspect) * (parkLakeRoughness * 24.0 * parkMirrorTexel);
      vec3 mirrorColor = texture2D(mirrorSampler, uv).rgb * .60
        + (texture2D(mirrorSampler, uv - spread).rgb + texture2D(mirrorSampler, uv + spread).rgb) * .20;
      // Ripple troughs break the real reflected lights into short strokes.
      float glint = smoothstep(.25, 1.1, max(mirrorColor.r, max(mirrorColor.g, mirrorColor.b)));
      float crest = smoothstep(-.13, .13, noise.x * .75 + sin(worldPosition.z * 2.6 + worldPosition.x * .5 + time * 1.8) * .18);
      mirrorColor *= 1.0 - glint * (1.0 - crest) * .38;
      reflectionSample = mix(reflectionSample, mirrorColor, mirrorWeight);
     }`)
  .replace(
   'float reflectance = rf0 + ( 1.0 - rf0 ) * pow( ( 1.0 - theta ), 5.0 );',
   'float reflectance = parkLakeReflectivity * (rf0 + (1.0 - rf0) * pow(1.0 - theta, 5.0));');
 return material;
}
