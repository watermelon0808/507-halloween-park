import {Matrix4} from 'three';

// The main park reuses its sun shadow map between budgeted shadow passes.
// A moving player must sample that map at the root transform used to draw it.
export function createPlayerShadowReceiver(root) {
  const captured = new Matrix4();
  const reprojection = {value: new Matrix4()};
  const prepared = new WeakSet();
  let initialized = false;

  function prepare(material) {
    if (prepared.has(material) || !(material.isMeshStandardMaterial || material.isMeshPhongMaterial || material.isMeshLambertMaterial || material.isMeshToonMaterial)) return;
    prepared.add(material);
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey();
    material.onBeforeCompile = function(shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.playerShadowFrame = reprojection;
      shader.vertexShader = 'uniform mat4 playerShadowFrame;\n' + shader.vertexShader.replace(
        '#include <shadowmap_vertex>',
        `#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
vec4 playerShadowDelta = playerShadowFrame * worldPosition - worldPosition;
#pragma unroll_loop_start
for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
  vDirectionalShadowCoord[ i ] += directionalShadowMatrix[ i ] * playerShadowDelta;
}
#pragma unroll_loop_end
#endif`
      );
    };
    material.customProgramCacheKey = () => cacheKey + '|player-shadow-frame-v1';
    material.needsUpdate = true;
  }

  function update(refresh) {
    if (refresh || !initialized || !root.visible) {
      captured.copy(root.matrixWorld);
      reprojection.value.identity();
      initialized = root.visible;
    } else {
      reprojection.value.copy(root.matrixWorld).invert().premultiply(captured);
      // A teleport cannot reuse the lighting at its departure point.
      const e = root.matrixWorld.elements, last = captured.elements;
      if (Math.hypot(e[12]-last[12], e[13]-last[13], e[14]-last[14]) > 2) {
        reprojection.value.identity();
      }
    }
  }
  return {prepare, update};
}
