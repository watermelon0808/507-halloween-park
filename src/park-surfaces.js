import * as THREE from 'three';

const fract = n => n - Math.floor(n);
const hash = (x, y, salt = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + salt * 73.7) * 43758.5453);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (n, size) => ((n % size) + size) % size;

// Local, repeatable surface maps: every classroom client uses the same assets.
export function makeParkSurfaceData(kind, size = 512) {
  const color = new Uint8Array(size * size * 4), normal = new Uint8Array(color.length), roughness = new Uint8Array(color.length);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, grain = hash(x, y, 17), broad = Math.sin(u * Math.PI * 8) * Math.cos(v * Math.PI * 6);
    let rgb, h = 0.5, rough = 0.85;
    if (kind === 'paving') {
      const gx = Math.floor(u * 7), gy = Math.floor(v * 7); let first = 99, second = 99, cell = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = gx + dx, yy = gy + dy, a = wrap(xx, 7), b = wrap(yy, 7);
        const px = xx + 0.18 + hash(a, b, 2) * 0.64, py = yy + 0.18 + hash(a, b, 3) * 0.64;
        const d = Math.hypot(u * 7 - px, v * 7 - py);
        if (d < first) { second = first; first = d; cell = hash(a, b, 4); } else if (d < second) second = d;
      }
      const edge = smooth(0.025, 0.14, second - first), variation = 0.78 + cell * 0.38 + (grain - 0.5) * 0.12;
      const moss = (1 - edge) * (0.1 + 0.08 * broad);
      rgb = [104 * variation * edge + 28 * (1 - edge), 108 * variation * edge + 32 * (1 - edge) + moss * 24, 115 * variation * edge + 37 * (1 - edge)];
      h = edge * 0.8 - first * 0.11 + grain * 0.06;
      const wet = smooth(-0.3, 0.8, Math.sin(u * Math.PI * 4) * Math.sin(v * Math.PI * 6) + broad * 0.3);
      rough = 0.57 + 0.35 * (1 - wet) + (1 - edge) * 0.06;
    } else if (kind === 'stone') {
      const row = Math.floor(v * 8), col = Math.floor(u * 4 + row % 2 * 0.5), fx = fract(u * 4 + row % 2 * 0.5), fy = fract(v * 8);
      const edge = smooth(0.018, 0.09, Math.min(fx, 1 - fx, fy * 0.6, (1 - fy) * 0.6));
      const shade = 0.82 + hash(wrap(col, 4), row, 5) * 0.32 + (grain - 0.5) * 0.1;
      rgb = [106 * shade * edge + 38 * (1 - edge), 108 * shade * edge + 39 * (1 - edge), 116 * shade * edge + 45 * (1 - edge)];
      h = edge * 0.72 + grain * 0.08 + broad * 0.025;
    } else if (kind === 'wood') {
      const seam = smooth(0.008, 0.045, Math.min(fract(u * 5), 1 - fract(u * 5)));
      const grainLine = Math.sin(u * 260 + Math.sin(v * 22) * 2 + Math.sin(v * 61) * 0.4);
      const variation = (0.82 + grainLine * 0.09 + grain * 0.13) * (0.4 + seam * 0.6);
      rgb = [130 * variation, 88 * variation, 58 * variation]; h = seam * 0.5 + grainLine * 0.04 + grain * 0.04; rough = 0.8;
    } else if (kind === 'roof') {
      const row = Math.floor(v * 8), fx = fract(u * 6 + row % 2 * 0.5), fy = fract(v * 8);
      const edge = smooth(0.01, 0.06, Math.min(fx, 1 - fx)) * smooth(0.01, 0.08, fy);
      const variation = 0.82 + hash(Math.floor(u * 6 + row % 2 * 0.5), row, 7) * 0.3 + grain * 0.06;
      rgb = [54 * variation * edge + 23 * (1 - edge), 65 * variation * edge + 27 * (1 - edge), 83 * variation * edge + 35 * (1 - edge)];
      h = edge * (0.75 - fy * 0.3); rough = 0.7;
    } else if (kind === 'plaster') {
      const variation = 0.92 + broad * 0.04 + (grain - 0.5) * 0.06;
      rgb = [188 * variation, 172 * variation, 145 * variation]; h = grain * 0.08 + broad * 0.025; rough = 0.93;
    } else {
      const tuft = Math.sin(u * 177 + Math.sin(v * 93)) * Math.sin(v * 213);
      rgb = [51 + grain * 18 + tuft * 6, 69 + grain * 22 + tuft * 8, 45 + grain * 14]; h = grain * 0.24 + tuft * 0.05; rough = 0.98;
    }
    const i = (y * size + x) * 4; height[y * size + x] = h;
    for (let c = 0; c < 3; c++) { color[i + c] = Math.max(0, Math.min(255, rgb[c])); roughness[i + c] = Math.max(0, Math.min(255, rough * 255)); }
    color[i + 3] = roughness[i + 3] = 255;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (height[y * size + wrap(x + 1, size)] - height[y * size + wrap(x - 1, size)]) * 3;
    const dy = (height[wrap(y + 1, size) * size + x] - height[wrap(y - 1, size) * size + x]) * 3;
    const length = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    normal[i] = (-dx / length * 0.5 + 0.5) * 255; normal[i + 1] = (-dy / length * 0.5 + 0.5) * 255; normal[i + 2] = (1 / length * 0.5 + 0.5) * 255; normal[i + 3] = 255;
  }
  return { color, normal, roughness, size };
}

function worldUv(material, scale) {
  const scaleUniform={value:scale};material.userData.parkSurfaceScale=scaleUniform;
  material.onBeforeCompile = shader => {
    shader.uniforms.uParkSurfaceScale = scaleUniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uParkSurfaceScale;');
    shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vec4 parkSurfacePosition = vec4(transformed, 1.0);
      vec3 parkSurfaceNormal = objectNormal;
      #ifdef USE_INSTANCING
        parkSurfacePosition = instanceMatrix * parkSurfacePosition;
        parkSurfaceNormal = mat3(instanceMatrix) * parkSurfaceNormal;
      #endif
      parkSurfacePosition = modelMatrix * parkSurfacePosition;
      parkSurfaceNormal = abs(normalize(mat3(modelMatrix) * parkSurfaceNormal));
      vec2 parkSurfaceUv = parkSurfaceNormal.y > .65 ? parkSurfacePosition.xz : (parkSurfaceNormal.x > .65 ? parkSurfacePosition.zy : parkSurfacePosition.xy);
      parkSurfaceUv *= uParkSurfaceScale;
      #ifdef USE_MAP
        vMapUv = parkSurfaceUv;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = parkSurfaceUv;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = parkSurfaceUv;
      #endif`);
  };
  material.customProgramCacheKey = () => 'park-world-surfaces-v1';
}

export function createParkSurfaces({ size = 512 } = {}) {
  const textures = [], materials = [];
  function texture(data, srgb = false) {
    const out = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    out.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    out.wrapS = out.wrapT = THREE.RepeatWrapping; out.minFilter = THREE.LinearMipmapLinearFilter; out.magFilter = THREE.LinearFilter;
    out.generateMipmaps = true; out.anisotropy = 8; out.needsUpdate = true; textures.push(out); return out;
  }
  function surface(kind, scale, extra = {}) {
    const data = makeParkSurfaceData(kind, size);
    const properties = { color: '#ffffff', map: texture(data.color, true), normalMap: texture(data.normal), roughnessMap: texture(data.roughness), normalScale: new THREE.Vector2(kind==='paving'?.22:.28,kind==='paving'?.22:.28), roughness: 0.9, ...extra };
    const out = kind === 'paving' ? new THREE.MeshPhysicalMaterial({ ...properties, clearcoat: 0.08, clearcoatRoughness: 0.48 }) : new THREE.MeshStandardMaterial(properties);
    out.name = `park-surface-${kind}`; worldUv(out, scale); materials.push(out); return out;
  }
  const result = {
    grass: surface('grass', 0.45), paving: surface('paving', 0.65, { roughness: 0.96, metalness: 0.02 }),
    stone: surface('stone', 0.68), wood: surface('wood', 0.5), roof: surface('roof', 0.72), plaster: surface('plaster', 0.45),
    iron: new THREE.MeshStandardMaterial({ color: '#292b39', metalness: 0.72, roughness: 0.42 }),
    gold: new THREE.MeshStandardMaterial({ color: '#bd914d', metalness: 0.78, roughness: 0.32 }),
  };
  materials.push(result.iron, result.gold);
  let disposed = false;
  return { ...result, dispose() { if (disposed) return; disposed = true; textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose()); } };
}
