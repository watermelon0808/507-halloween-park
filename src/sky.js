import * as THREE from 'three';

function radialTexture(size = 96) {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
    const offset = (y * size + x) * 4;
    pixels[offset] = 211; pixels[offset + 1] = 220; pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(Math.max(0, Math.exp(-radius * radius * 6.5) - Math.exp(-6.5)) * 255);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  return texture;
}

function moonTexture() {
  const width = 256, height = 128, pixels = new Uint8Array(width * height * 4);
  let seed = 47571;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const craters = Array.from({ length: 38 }, () => {
    const longitude = random() * Math.PI * 2, latitude = (random() - 0.5) * Math.PI;
    return { x: Math.cos(latitude) * Math.cos(longitude), y: Math.sin(latitude), z: Math.cos(latitude) * Math.sin(longitude), radius: 0.025 + random() * 0.14 };
  });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const longitude = x / width * Math.PI * 2, latitude = (y / (height - 1) - 0.5) * Math.PI;
    const nx = Math.cos(latitude) * Math.cos(longitude), ny = Math.sin(latitude), nz = Math.cos(latitude) * Math.sin(longitude);
    let shade = 0.78 + 0.055 * Math.sin(nx * 33 + nz * 17) * Math.cos(ny * 41 - nz * 9);
    shade -= 0.15 * Math.max(0, Math.sin(nx * 5.2 + ny * 3.1) * Math.cos(nz * 4.7 - ny * 2));
    for (const crater of craters) {
      const distance = Math.sqrt(Math.max(0, 2 - 2 * (nx * crater.x + ny * crater.y + nz * crater.z))) / crater.radius;
      if (distance < 1.35) shade += 0.12 * Math.exp(-(((distance - 1) * 7) ** 2)) - 0.13 * Math.exp(-distance * distance * 2.5);
    }
    const value = Math.round(THREE.MathUtils.clamp(shade, 0.35, 0.94) * 255), offset = (y * width + x) * 4;
    pixels[offset] = value; pixels[offset + 1] = Math.min(255, value + 3); pixels[offset + 2] = Math.min(255, value + 10); pixels[offset + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping; texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// One opaque sky draw carries softly lit cloud layers and a faint aurora.
export function createSky(scene, { parkNightSky } = {}) {
  const root = new THREE.Group(); root.name = 'park-sky'; scene.add(root);
  const uniforms = { uNight: { value: 0 }, uTime: { value: 0 }, uHorizon: { value: new THREE.Color() },
    uPark: { value: 0 }, uParkNightSky: { value: new THREE.Color(parkNightSky ?? '#000000') } };
  const skyMaterial = new THREE.ShaderMaterial({
    name: 'park-cloud-sky', side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms,
    vertexShader: `varying vec3 vDirection;
      void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `
      varying vec3 vDirection; uniform float uNight; uniform float uTime, uPark; uniform vec3 uHorizon, uParkNightSky;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      float clouds(vec2 p){return noise(p)*0.56+noise(p*2.07+7.2)*0.29+noise(p*4.13-3.8)*0.15;}
      void main(){
        vec3 d=normalize(vDirection);float h=clamp(d.y,0.0,1.0);float night=clamp(uNight,0.0,1.0);
        vec3 day=mix(vec3(0.46,0.58,0.61),vec3(0.075,0.22,0.40),pow(h,0.55));
        vec3 dusk=mix(vec3(0.15,0.085,0.15),vec3(0.04,0.05,0.12),pow(h,0.6));
        vec3 dark=mix(vec3(0.023,0.021,0.052),vec3(0.004,0.007,0.025),pow(h,0.6));
        vec3 parkBlue=mix(uHorizon,uParkNightSky,smoothstep(0.0,0.37,h));
        dark=mix(dark,parkBlue,uPark);
        vec3 color=mix(mix(day,dusk,sin(night*3.14159265)*0.4),dark,night);
        float wave=0.37+sin(d.x*5.0+sin(uTime*0.002))*0.055+sin(d.x*11.0+uTime*0.004)*0.025;
        float aurora=exp(-abs(h-wave)*38.0)*smoothstep(0.1,0.35,-d.z)*smoothstep(0.13,0.28,h);
        aurora*=0.55+0.45*sin(d.x*39.0+sin(uTime*0.006)*2.0);
        color+=night*aurora*(1.0-0.82*uPark)*vec3(0.018,0.008,0.032);
        vec2 p=d.xz/(h+0.24)*2.0+vec2(sin(uTime*0.002),cos(uTime*0.002))*0.45;
        float mass=clouds(p);float detail=noise(p*5.8+mass*2.0);
        float coverage=smoothstep(0.45,0.73,mass+detail*0.075)*smoothstep(0.035,0.16,h)*(1.0-smoothstep(0.7,0.98,h));
        float thickness=smoothstep(0.44,0.76,mass);float moonSide=max(0.0,dot(d,normalize(vec3(-135.0,176.0,-240.0))));
        vec3 cloudDay=mix(vec3(0.44,0.49,0.53),vec3(0.83,0.80,0.72),1.0-thickness*0.8);
        vec3 cloudNight=mix(vec3(0.018,0.02,0.046),vec3(0.07,0.073,0.12),moonSide*(1.0-thickness*0.65));
        cloudNight=mix(cloudNight,parkBlue*(.64+.44*moonSide*(1.0-thickness)),uPark);
        color=mix(color,mix(cloudDay,cloudNight,night),coverage*0.87);
        float haze=(1.0-smoothstep(-0.05,0.16,d.y))*uPark;
        float distanceLight=pow(moonSide,12.0)*exp(-abs(d.y-.13)*6.0);
        color+=uPark*night*distanceLight*vec3(.029,.039,.074);
        color=mix(color,uHorizon*mix(.92,1.,night),haze*.76);
        gl_FragColor=vec4(color,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(385, 32, 20), skyMaterial);
  dome.name = 'park-sky-dome'; dome.renderOrder = -20; root.add(dome);
  const positions = [], colors = []; let seed = 91291;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 880; i++) {
    const y = 0.065 + random() * 0.93, angle = random() * Math.PI * 2, radius = Math.sqrt(1 - y * y), warm = random();
    positions.push(Math.cos(angle) * radius * 350, y * 350, Math.sin(angle) * radius * 350);
    colors.push(0.67 + warm * 0.21, 0.73 + warm * 0.1, 0.91 - warm * 0.12);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const glowTexture = radialTexture();
  const starMaterial = new THREE.PointsMaterial({ map: glowTexture, vertexColors: true, size: 1.65, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false });
  const stars = new THREE.Points(geometry, starMaterial); stars.name = 'park-stars'; stars.renderOrder = -19; root.add(stars);
  const lunarTexture = moonTexture();
  const moonMaterial = new THREE.MeshBasicMaterial({ map: lunarTexture, color: '#e3e4f0', transparent: true, opacity: 0, depthWrite: false, fog: false });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(8, 32, 24), moonMaterial);
  moon.name = 'park-moon'; moon.position.set(-135, 176, -240); moon.rotation.y = 0.8; moon.renderOrder = -17; root.add(moon);
  const haloMaterial = new THREE.SpriteMaterial({ map: glowTexture, color: '#a9baff', transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Sprite(haloMaterial); halo.name = 'park-moon-halo'; halo.position.copy(moon.position); halo.scale.setScalar(58); halo.renderOrder = -18; root.add(halo);
  return {
    update(camera, night, time, underwater, horizon = null) {
      const blend = THREE.MathUtils.clamp(Number.isFinite(night) ? night : 0, 0, 1);
      root.position.copy(camera.position); root.visible = !underwater;
      uniforms.uNight.value = blend;
      uniforms.uPark.value = horizon ? 1 : 0;
      if (horizon) uniforms.uHorizon.value.copy(horizon);
      uniforms.uTime.value = ((time % (2000 * Math.PI)) + 2000 * Math.PI) % (2000 * Math.PI);
      starMaterial.opacity = Math.max(0, (blend - 0.2) / 0.8) * (horizon ? 0.21 : 0.66);
      moonMaterial.opacity = blend; haloMaterial.opacity = blend * 0.29;
      stars.rotation.y = 0.018 * Math.sin(time * 0.0001);
    },
    dispose() {
      root.removeFromParent();
      dome.geometry.dispose(); geometry.dispose(); moon.geometry.dispose();
      skyMaterial.dispose(); starMaterial.dispose(); moonMaterial.dispose(); haloMaterial.dispose();
      glowTexture.dispose(); lunarTexture.dispose();
    },
  };
}
