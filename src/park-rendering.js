import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const PARK_RENDERING = Object.freeze({
  bloomThreshold: 1.5, bloomStrength: 0.18, bloomRadius: 0.24,
  environmentIntensity: 0.16, maxPixelRatio: 1.5,
});

// The park has one scene render. The other passes only process its HDR image.
export function createParkRendering({ renderer, scene, camera,profile=PARK_RENDERING }) {
  let composer, renderPass, bloomPass, outputPass, environmentTarget;
  let low = false, disposed = false, environmentActive = false;
  let previousEnvironment, previousIntensity;
  const size = renderer.getSize(new THREE.Vector2());
  let width = size.x, height = size.y;

  function restoreEnvironment() {
    if (!environmentActive) return;
    scene.environment = previousEnvironment;
    scene.environmentIntensity = previousIntensity;
    environmentActive = false;
  }

  function prepareComposer() {
    if (!composer) {
      const samples=Math.min(renderer.capabilities?.maxSamples??0,Math.max(0,profile.antialiasSamples??0));
      const target=samples?new THREE.WebGLRenderTarget(width,height,{type:THREE.HalfFloatType,samples}):undefined;
      composer = new EffectComposer(renderer,target);
      renderPass = new RenderPass(scene, camera);
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), profile.bloomStrength??PARK_RENDERING.bloomStrength, profile.bloomRadius??PARK_RENDERING.bloomRadius, profile.bloomThreshold??PARK_RENDERING.bloomThreshold);
      outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      composer.setPixelRatio(Math.min(renderer.getPixelRatio(), PARK_RENDERING.maxPixelRatio));
      composer.setSize(width, height);
    }
  }

  function prepare() {
    prepareComposer();
    if (!environmentTarget) {
      const room = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(renderer);
      try {
        environmentTarget = pmrem.fromScene(room, 0.06, 0.1, 100, { size: 128 });
        environmentTarget.texture.name = 'park-neutral-reflections';
      } finally {
        room.dispose(); pmrem.dispose();
      }
    }
    if (!environmentActive) {
      previousEnvironment = scene.environment;
      previousIntensity = scene.environmentIntensity;
      scene.environment = environmentTarget.texture;
      scene.environmentIntensity = PARK_RENDERING.environmentIntensity;
      environmentActive = true;
    }
  }

  return {
    compileAsync(root = scene, view = camera, targetScene = scene) {
      if (disposed) throw new Error('Park rendering disposed during shader warmup');
      const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
      if (!low && !disposed) prepareComposer();
      try {
        // Match the actual RenderPass HDR target. Three gathers shader programs
        // synchronously; loading RAFs must see the original target before await.
        renderer.setRenderTarget(!low && !disposed ? composer.readBuffer : null);
        const compiling = renderer.compileAsync(root, view, targetScene);
        const programs = renderer.info.programs, compiledPrograms = programs.slice();
        return compiling.then(value => {
          if (disposed) throw new Error('Park rendering disposed during shader warmup');
          if (renderer.info.programs !== programs) throw new Error('WebGL context changed during shader warmup');
          // Three 0.186.1 waits for linking but leaves both location caches lazy.
          // getUniforms initializes those caches and preserves shader diagnostics.
          for (const program of compiledPrograms) {
            if (!programs.includes(program) || !program.program || !program.isReady()) continue;
            program.getUniforms();
            if (program.diagnostics?.runnable === false) throw new Error(`Shader warmup failed: ${program.name || program.id}`);
          }
          return value;
        });
      } finally {
        renderer.setRenderTarget(previous, face, mip);
      }
    },
    render(dt, enabled = true) {
      const effects = enabled && !low && !disposed;
      if (effects) prepare();
      else restoreEnvironment();
      const autoReset = renderer.info.autoReset;
      renderer.info.reset();
      renderer.info.autoReset = false;
      try {
        // RenderPass writes linear HDR; OutputPass alone applies renderer tone
        // mapping and output color space. Preserve the renderer's own settings.
        if (effects) composer.render(Number.isFinite(dt) ? Math.max(0, dt) : 0);
        else renderer.render(scene, camera);
      } finally {
        renderer.info.autoReset = autoReset;
      }
    },
    resize(nextWidth, nextHeight) {
      if (!Number.isFinite(nextWidth) || !Number.isFinite(nextHeight) || !(nextWidth > 0 && nextHeight > 0)) return;
      width = nextWidth; height = nextHeight;
      if (composer) {
        composer.setPixelRatio(Math.min(renderer.getPixelRatio(), PARK_RENDERING.maxPixelRatio));
        composer.setSize(width, height);
      }
    },
    setQuality(value) { low = !!value; if (low) restoreEnvironment(); },
    setAntialiasSamples(value){profile={...profile,antialiasSamples:value};if(composer){const samples=Math.min(renderer.capabilities?.maxSamples??0,Math.max(0,value));for(const t of[composer.renderTarget1,composer.renderTarget2])if(t.samples!==samples){t.samples=samples;t.dispose();}}},
    stats:()=>({antialiasSamples:composer?.renderTarget1.samples??0}),
    dispose() {
      if (disposed) return;
      disposed = true; restoreEnvironment();
      renderPass?.dispose(); bloomPass?.dispose(); outputPass?.dispose();
      composer?.dispose(); environmentTarget?.dispose();
    },
  };
}
