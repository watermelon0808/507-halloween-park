import { Color, MathUtils, Vector3 } from 'three';
import { FACE_SHAPE_FIELDS, normalizeFaceShape } from './face-shape.js';

const controls = Object.keys(FACE_SHAPE_FIELDS);
const skinTones = {ivory: 0xf2c6aa, warm: 0xcf9c75, amber: 0xa97249, deep: 0x68412e};
const hairTones = {ink: 0x30262b, brown: 0x784523, plum: 0x78415b, silver: 0xb5afac};
const smooth = MathUtils.smoothstep;

function falloff(distance, radius) {
  return 1 - smooth(Math.abs(distance), radius * .35, radius);
}

// Metres in the authored neutral glTF (X sideways, Y up, +Z toward the face).
// Wardrobe face pieces use this same map before attaching to the Head joint.
export function deformVisitorFace(point, shape, out = point) {
  const {x, y, z} = point;
  const a = Math.abs(x);
  const side = Math.sign(x);
  const front = smooth(z, -.062, .038);
  const face = smooth(z, .02, .063);

  const jaw = falloff(y - 1.527, .049) * front;
  const cheek = falloff(y - 1.579, .056) * front * smooth(a, .010, .046);
  const eyeX = a - .033;
  const eyeY = y - 1.61;
  const eye = falloff(eyeX, .035) * falloff(eyeY, .027) * smooth(a, .003, .017) * face;
  const bridgeX = falloff(a, .037);
  const bridgeY = falloff(y - 1.582, .034);
  const nose = bridgeX * bridgeY * smooth(z, .054, .099);
  const mouth = falloff(y - 1.54, .026) * falloff(a, .051) * face;

  out.x = x + .14 * x * shape.jaw * jaw + .105 * x * shape.cheeks * cheek
    + eye * side * (.006 * shape.eyeSpacing + .35 * eyeX * shape.eyeSize)
    + .31 * x * shape.noseWidth * nose + .27 * x * shape.mouthWidth * mouth;
  out.y = y + .40 * eyeY * eye * shape.eyeSize - .006 * nose * shape.noseLength;
  out.z = z + .003 * shape.cheeks * cheek + .007 * nose * shape.noseLength;
  return out;
}

function bindColorControls(mesh) {
  const material = mesh.material.clone();
  const skin = {value:new Color()};
  const hair = {value:new Color()};
  const skinStrength = {value:0};
  const hairStrength = {value:0};
  material.userData.wardrobeActorOwned = true;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {visitorSkin:skin, visitorHair:hair,
      visitorSkinStrength:skinStrength, visitorHairStrength:hairStrength});
    shader.vertexShader = 'varying vec3 visitorBindPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvisitorBindPoint = position;');
    shader.fragmentShader = `varying vec3 visitorBindPoint;
      uniform vec3 visitorSkin, visitorHair;
      uniform float visitorSkinStrength, visitorHairStrength;\n` + shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec3 original = diffuseColor.rgb;
      float lightness = dot(original, vec3(.2126, .7152, .0722));
      float warm = smoothstep(1.16, 1.53, original.r / max(.003, original.g));
      float skinColor = warm * smoothstep(.018, .095, lightness);
      float limbOrHead = max(smoothstep(1.34, 1.45, visitorBindPoint.y),
        max(smoothstep(.142, .206, abs(visitorBindPoint.x)), 1.0 - smoothstep(.56, .67, visitorBindPoint.y)));
      float hairline = .0;
      if (visitorBindPoint.y > 1.553) {
        float crown = smoothstep(1.638, 1.675, visitorBindPoint.y);
        float temple = smoothstep(.050, .076, abs(visitorBindPoint.x));
        float nape = 1.0 - smoothstep(-.029, .060, visitorBindPoint.z);
        hairline = max(crown, max(temple, nape) * smoothstep(1.552, 1.622, visitorBindPoint.y));
      }
      float hairColor = hairline * (1.0 - smoothstep(.018, .14, lightness));
      float skinShade = clamp(lightness / .245, .28, 1.60);
      float hairShade = clamp(.32 + lightness * 4.2, .32, 1.25);
      diffuseColor.rgb = mix(original, visitorSkin * skinShade, skinColor * limbOrHead * visitorSkinStrength);
      diffuseColor.rgb = mix(diffuseColor.rgb, visitorHair * hairShade, hairColor * visitorHairStrength);
    `);
  };
  material.customProgramCacheKey = () => 'visitor-head-and-skin-colour';
  mesh.material = material;
  return {
    set(shape) {
      skinStrength.value = shape.skin === 'original' ? 0 : .94;
      hairStrength.value = shape.hair === 'original' ? 0 : .92;
      if (skinStrength.value) skin.value.setHex(skinTones[shape.skin]);
      if (hairStrength.value) hair.value.setHex(hairTones[shape.hair]);
    },
    dispose() { material.dispose(); },
  };
}

function bindSeparatePalette(mesh, palette) {
  if (palette === 'geometry-only') return {set() {}, dispose() {}};
  const material = mesh.material.clone();
  const original = material.color.clone();
  const target = new Color();
  const style = palette === 'hair' ? hairTones : skinTones;
  const strength = palette === 'detail' ? .54 : .88;
  const reference = new Color(palette === 'hair' ? 0x784523 : 0xcc9471);
  material.userData.wardrobeActorOwned = true;
  mesh.material = material;
  return {
    set(shape) {
      const choice = palette === 'hair' ? shape.hair : shape.skin;
      material.color.copy(original);
      if (choice === 'original') return;
      target.setHex(style[choice]);
      material.color.lerp(target.setRGB(original.r * target.r / reference.r,
        original.g * target.g / reference.g,original.b * target.b / reference.b),strength);
    },
    dispose() { material.dispose(); },
  };
}

export function createVisitorFace(mesh, initialShape, {handsOnly = false, palette} = {}) {
  const original = mesh.geometry;
  const positions = original.getAttribute('position');
  const normals = original.getAttribute('normal');
  const colors = palette ? bindSeparatePalette(mesh, palette) : bindColorControls(mesh);
  const point = new Vector3(), next = new Vector3(), neighboring = new Vector3();
  const basis = [new Vector3(), new Vector3(), new Vector3()];
  const transformed = new Vector3(), cross = new Vector3(), normal = new Vector3();
  const axes = ['x', 'y', 'z'];
  const epsilon = .0002;
  let ownedGeometry;
  let geometryKey = '';

  function deformGeometry(shape) {
    const values = controls.map(key => shape[key]);
    const key = values.join(',');
    if (key === geometryKey) return;
    geometryKey = key;
    if (!values.some(Boolean)) {
      if (ownedGeometry) {
        mesh.geometry = original;
        ownedGeometry.dispose();
        ownedGeometry = undefined;
      }
      return;
    }
    ownedGeometry ??= original.clone();
    const displaced = ownedGeometry.getAttribute('position');
    const corrected = ownedGeometry.getAttribute('normal');
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      if (point.y < 1.476 || point.y > 1.64 || point.z < -.063) continue;
      deformVisitorFace(point, shape, next);
      displaced.setXYZ(i, next.x, next.y, next.z);
      // Transform the original normal with the deformation Jacobian. This keeps
      // coincident vertices at atlas seams smoothly lit without welding the mesh.
      for (let axis = 0; axis < axes.length; axis++) {
        neighboring.copy(point);
        neighboring[axes[axis]] += epsilon;
        deformVisitorFace(neighboring, shape, basis[axis]).sub(next);
      }
      normal.fromBufferAttribute(normals, i);
      transformed.crossVectors(basis[1], basis[2]).multiplyScalar(normal.x)
        .addScaledVector(cross.crossVectors(basis[2], basis[0]), normal.y)
        .addScaledVector(cross.crossVectors(basis[0], basis[1]), normal.z).normalize();
      corrected.setXYZ(i, transformed.x, transformed.y, transformed.z);
    }
    displaced.needsUpdate = corrected.needsUpdate = true;
    mesh.geometry = ownedGeometry;
  }

  function set(value) {
    const shape = normalizeFaceShape(value);
    colors.set(shape);
    if (!handsOnly) deformGeometry(shape);
  }

  set(initialShape);
  return {set, dispose() { ownedGeometry?.dispose(); colors.dispose(); }};
}
