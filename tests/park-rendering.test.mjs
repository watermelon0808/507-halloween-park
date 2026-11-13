import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createParkRendering, PARK_RENDERING } from '../src/park-rendering.js';
import { createParkWaterMaterial } from '../src/park-water.js';
import { createSky } from '../src/sky.js';

// These exercise resources and routing only. Shader compilation and final imagery
// require the real browser; this fixture deliberately has no WebGL context.
test('disabled and low-quality rendering keep direct rendering and aggregate frame statistics', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const originalEnvironment = new THREE.Texture();
  scene.environment = originalEnvironment; scene.environmentIntensity = 0.73;
  const renderer = {
    toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.07, outputColorSpace: THREE.SRGBColorSpace,
    getSize: vector => vector.set(1200, 800),
    info: { autoReset: true, render: { calls: 99, triangles: 99 }, reset() { this.render.calls = 0; this.render.triangles = 0; } },
    render(actualScene, actualCamera) {
      assert.equal(actualScene, scene); assert.equal(actualCamera, camera);
      assert.equal(this.info.autoReset, false);
      this.info.render.calls += 3; this.info.render.triangles += 42;
    },
  };
  const pipeline = createParkRendering({ renderer, scene, camera });
  pipeline.render(1 / 60, false);
  assert.deepEqual(renderer.info.render, { calls: 3, triangles: 42 }); assert.equal(renderer.info.autoReset, true);
  pipeline.setQuality(true); renderer.info.autoReset = false; pipeline.render(1 / 60, true);
  assert.deepEqual(renderer.info.render, { calls: 3, triangles: 42 }); assert.equal(renderer.info.autoReset, false);
  assert.equal(scene.environment, originalEnvironment); assert.equal(scene.environmentIntensity, 0.73);
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping); assert.equal(renderer.toneMappingExposure, 1.07);
  assert.equal(renderer.outputColorSpace, THREE.SRGBColorSpace);
  renderer.info.autoReset = true; renderer.render = () => { throw new Error('render failed'); };
  assert.throws(() => pipeline.render(1 / 60, false), /render failed/); assert.equal(renderer.info.autoReset, true);
  pipeline.resize(800, 600); pipeline.resize(NaN, Infinity); pipeline.dispose(); pipeline.dispose();
  originalEnvironment.dispose();
  assert.ok(PARK_RENDERING.bloomThreshold >= 1.5, 'ordinary lamps and pale surfaces should stay below the restrained bloom threshold');
  assert.ok(PARK_RENDERING.bloomStrength <= 0.2 && PARK_RENDERING.bloomRadius <= 0.25);
  assert.ok(PARK_RENDERING.environmentIntensity < 0.25);
});

test('water preserves transparent lake geometry and isolated time, night and fog uniforms', () => {
  const first = createParkWaterMaterial(), second = createParkWaterMaterial();
  assert.ok(first.isShaderMaterial && first.transparent && first.fog);
  assert.equal(first.side, THREE.DoubleSide); assert.equal(first.depthWrite, false); assert.equal(first.forceSinglePass, true);
  assert.equal(first.uniforms.uTime.value, 0); assert.equal(first.uniforms.uNight.value, 0);
  first.uniforms.uTime.value = 12; first.uniforms.uNight.value = 1; first.uniforms.fogColor.value.set('#332244');
  assert.equal(second.uniforms.uTime.value, 0); assert.equal(second.uniforms.uNight.value, 0);
  assert.notDeepEqual(first.uniforms.fogColor.value, second.uniforms.fogColor.value);
  for (const chunk of ['tonemapping_fragment', 'colorspace_fragment', 'fog_fragment']) assert.ok(first.fragmentShader.includes(`#include <${chunk}>`));
  assert.equal(Object.values(first.uniforms).some(uniform => uniform.value?.isTexture), false, 'analytic reflections add no scene-render texture');
  first.dispose(); second.dispose();
});

test('the procedural sky needs no canvas reads, follows the viewer and releases its finite local resources', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  globalThis.document = { createElement() { return { getContext() { return { fillRect() {} }; } }; } };
  let sky;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  try { sky = createSky(scene); }
  finally { if (previous) Object.defineProperty(globalThis, 'document', previous); else delete globalThis.document; }
  const root = scene.getObjectByName('park-sky'), dome = root.getObjectByName('park-sky-dome');
  const stars = root.getObjectByName('park-stars'), moon = root.getObjectByName('park-moon'), halo = root.getObjectByName('park-moon-halo');
  assert.equal(dome.geometry.parameters.radius, 385); assert.equal(root.children.length, 4);
  assert.ok(stars.geometry.attributes.position.count < 1000);
  assert.equal(moon.material.map.isDataTexture, true); assert.equal(moon.material.map.colorSpace, THREE.SRGBColorSpace);
  const moonValues = new Set();
  for (let i = 0; i < moon.material.map.image.data.length; i += 4) moonValues.add(moon.material.map.image.data[i]);
  assert.ok(moonValues.size > 40, 'lunar shading and craters should produce a textured surface');
  for (const material of [stars.material, moon.material, halo.material]) assert.ok(material.depthTest && !material.depthWrite, 'near scenery must occlude sky details');
  camera.position.set(611, -42, -10); sky.update(camera, 1, 1794300000.125, false);
  assert.deepEqual(root.position.toArray(), camera.position.toArray()); assert.equal(root.visible, true);
  assert.equal(dome.material.uniforms.uNight.value, 1); assert.equal(moon.material.opacity, 1);
  assert.ok(stars.material.opacity > 0 && stars.material.opacity < 0.75);
  assert.ok(dome.material.uniforms.uTime.value >= 0 && dome.material.uniforms.uTime.value < 2000 * Math.PI);
  scene.updateMatrixWorld(true); root.traverse(object => assert.ok(object.matrixWorld.elements.every(Number.isFinite)));
  sky.update(camera, 0, 10, true); assert.equal(root.visible, false); assert.equal(stars.material.opacity, 0);
  const resources = new Set();
  root.traverse(object => {
    if (object.geometry && !object.isSprite) resources.add(object.geometry);
    if (object.material) { resources.add(object.material); if (object.material.map) resources.add(object.material.map); }
  });
  let disposed = 0; for (const resource of resources) resource.addEventListener('dispose', () => { disposed++; });
  sky.dispose(); assert.equal(root.parent, null); assert.equal(disposed, resources.size);
});
