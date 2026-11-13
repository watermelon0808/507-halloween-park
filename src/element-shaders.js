import * as THREE from 'three';

// Runtime effects are deliberately translucent volumes, rather than solid cones.
// No external textures, renderer internals, or postprocessing dependency.
export function createElementVolumeMaterial(element) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uWater: { value: element === 'water' ? 1 : 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocal;
      uniform float uTime;
      uniform float uWater;
      void main(){
        vUv=uv; vec3 p=position;
        float q=clamp(p.z,0.,1.);
        p.x+=sin(q*16.-uTime*17.)*q*.10;
        p.y+=cos(q*13.-uTime*12.)*q*.08-uWater*q*q*.38;
        vLocal=p; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vLocal;
      uniform float uTime;
      uniform float uFade;
      uniform float uWater;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float q=clamp(vLocal.z,0.,1.);
        vec2 uv=vec2(vUv.x*6.,q*9.-uTime*5.);
        float n=noise(uv)*.6+noise(uv*2.03+uTime*.7)*.28+noise(uv*4.1)*.12;
        float tip=1.-smoothstep(.68,1.,q);
        float birth=smoothstep(0.,.045,q);
        float tongues=smoothstep(.22,.68,n+tip*.21);
        float pulse=.8+.2*sin(uTime*29.+q*12.);
        vec3 flame=mix(vec3(1.,.055,.006),vec3(1.,.48,.025),n);
        flame=mix(flame,vec3(1.,.95,.55),pow(1.-q,3.)*.72);
        float spiral=pow(.5+.5*sin(vUv.x*25.+q*30.-uTime*16.),8.);
        vec3 water=mix(vec3(.025,.25,.5),vec3(.5,.95,1.),spiral*.75+n*.3);
        float alpha=mix(tongues*tip*pulse*.5,(.11+spiral*.4)*tip,uWater)*birth*uFade;
        if(alpha<.012)discard;
        gl_FragColor=vec4(mix(flame,water,uWater),alpha);
      }`,
  });
}
