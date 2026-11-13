import * as THREE from 'three';

// Analytic reflected lights and wheel silhouettes, without a second scene render.
export function createParkWaterMaterial() {
  return new THREE.ShaderMaterial({
    name: 'park-ripple-water',
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 }, uNight: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: true,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      uniform float uTime;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 p = modelMatrix * vec4(position, 1.0);
        float shoreFade = 1.0 - smoothstep(0.65, 1.0, length((uv - 0.5) * 2.0));
        p.y += shoreFade * (sin(p.x * 0.55 + uTime * 0.8) + cos(p.z * 0.46 - uTime * 0.6)) * 0.025;
        vWorld = p.xyz;
        vec4 mvPosition = viewMatrix * p;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      uniform float uTime;
      uniform float uNight;
      #include <fog_pars_fragment>
      float lampReflection(vec3 ray, vec3 lamp) {
        vec3 delta = lamp - vWorld;
        return pow(max(dot(ray, normalize(delta)), 0.0), 105.0) / (1.0 + dot(delta, delta) * 0.008);
      }
      void main() {
        float night = clamp(uNight, 0.0, 1.0);
        float a = vWorld.x * 0.73 + vWorld.z * 0.39 + uTime * 0.8;
        float b = vWorld.x * -1.21 + vWorld.z * 1.43 - uTime * 0.6;
        float c = vWorld.x * 2.6 + vWorld.z * 1.8 + uTime * 0.4;
        vec3 normal = normalize(vec3(-cos(a) * 0.055 + cos(b) * 0.025 - cos(c) * 0.009, 1.0,
          -cos(a) * 0.03 - cos(b) * 0.03 - cos(c) * 0.007));
        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - abs(dot(view, normal)), 4.0);
        float above = step(vWorld.y, cameraPosition.y);
        vec3 ray = reflect(-view, normal);
        vec3 depthColor = mix(vec3(0.028, 0.15, 0.155), vec3(0.012, 0.035, 0.076), night);
        vec3 skyColor = mix(vec3(0.32, 0.48, 0.52), vec3(0.065, 0.052, 0.14), night);
        vec3 color = mix(depthColor, skyColor, 0.22 + fresnel * 0.7);
        float moon = pow(max(dot(ray, normalize(vec3(-135.0, 176.0, -240.0))), 0.0), 180.0);
        float lamps = lampReflection(ray, vec3(-12.0, 3.4, 25.0)) + lampReflection(ray, vec3(13.5, 3.4, 23.0))
          + lampReflection(ray, vec3(-15.0, 3.8, -4.0)) + lampReflection(ray, vec3(15.0, 3.8, -7.0));
        // A soft wheel-shaped light field projected into the reflected ray.
        float wheel = 0.0;
        if (ray.z < -0.015) {
          float distanceToWheel = (-10.0 - vWorld.z) / ray.z;
          vec3 hit = vWorld + ray * distanceToWheel;
          vec2 radial = vec2(hit.x + 25.0 + sin(b) * 0.45, hit.y - 15.6);
          float ringDistance = abs(length(radial) - 11.6);
          float bulbs = 0.55 + 0.45 * pow(0.5 + 0.5 * cos(atan(radial.y, radial.x) * 12.0), 5.0);
          wheel = exp(-ringDistance * ringDistance * 1.7) * bulbs * step(0.0, distanceToWheel) * step(distanceToWheel, 150.0) * step(0.2, hit.y);
        }
        float rippleBreak = 0.65 + 0.35 * sin(a * 3.0 + sin(b));
        color += above * (0.35 + night * 0.65) * (lamps * vec3(2.3, 0.92, 0.27) + wheel * rippleBreak * vec3(0.65, 0.36, 0.14));
        color += above * moon * night * vec3(0.38, 0.43, 0.65);
        float shore = smoothstep(0.93, 1.0, length((vUv - 0.5) * 2.0));
        color += shore * mix(vec3(0.035, 0.07, 0.052), vec3(0.015, 0.024, 0.045), night);
        float alpha = mix(0.23 + fresnel * 0.12, 0.48 + fresnel * 0.31 + shore * 0.05, above);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}
