import * as THREE from 'three';

// Two prefiltered outdoor probes share the same allocation and shader layout.
// Captured once during loading, with no runtime cube renders.
export function createMainParkEnvironment(renderer) {
  const room = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      zenith: {value: new THREE.Color()},
      horizon: {value: new THREE.Color()},
      ground: {value: new THREE.Color()},
      sunColor: {value: new THREE.Color()},
    },
    vertexShader: `varying vec3 skyDirection;
      void main(){skyDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 skyDirection;
      uniform vec3 zenith,horizon,ground,sunColor;
      void main(){
        vec3 ray=normalize(skyDirection);
        vec3 sky=mix(horizon,zenith,pow(max(ray.y,0.),.55));
        sky=mix(sky,ground,1.-smoothstep(-.25,0.,ray.y));
        float sun=pow(max(0.,dot(ray,normalize(vec3(-.72,.57,.32)))),350.);
        gl_FragColor=vec4(sky+sunColor*sun,1.);
      }`,
  });
  const geometry = new THREE.SphereGeometry(30,32,16);
  room.add(new THREE.Mesh(geometry,material));
  const pmrem = new THREE.PMREMGenerator(renderer);
  function capture(zenith,horizon,ground,sun,strength) {
    material.uniforms.zenith.value.set(zenith);
    material.uniforms.horizon.value.set(horizon);
    material.uniforms.ground.value.set(ground);
    material.uniforms.sunColor.value.set(sun).multiplyScalar(strength);
    return pmrem.fromScene(room, .035, .1, 100, {size:128});
  }
  const day=capture('#6c9fc8','#cfdeea','#77745f','#fff4e0',6);
  const night=capture('#16253f','#4d6994','#302832','#b8c8e7',.6);
  day.texture.name='Park outdoor daylight probe';
  night.texture.name='Park outdoor moonlight probe';
  pmrem.dispose();geometry.dispose();material.dispose();
  return {
    update(scene,nightBlend){scene.environment=nightBlend>.5?night.texture:day.texture;},
    dispose(){day.dispose();night.dispose();},
  };
}
