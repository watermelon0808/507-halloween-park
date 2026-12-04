import {DepthTexture, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget} from 'three';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';

// The group can span several metres in depth. Keep that entire band, and
// everything in front of it, sharp. Compute distances in the camera frame.
export function paradeFocusDistance(camera, subjects) {
  const eye = new Vector3();
  let back = 0;
  for (const subject of subjects) {
    subject.getWorldPosition(eye);
    if (!subject.visible) continue;
    eye.applyMatrix4(camera.matrixWorldInverse);
    back = Math.max(back, -eye.z);
  }
  return back > camera.near ? back + 1.25 : null;
}

const focusShader = /* glsl */`
uniform sampler2D photoDepth;
uniform vec2 photoClip;
uniform vec2 photoTexel;
uniform float photoFocus;
uniform float photoRadius;
float metresAt(vec2 uv) {
  float d = texture2D(photoDepth, uv).r;
  return photoClip.x * photoClip.y / mix(photoClip.y, photoClip.x, d);
}
vec4 photoColour(vec2 uv) {
  vec4 center = texture2D(tDiffuse, uv);
  float depth = metresAt(uv);
  float coc = photoRadius * clamp(1.0 - photoFocus / depth, 0.0, 1.0);
  if (coc < 0.35) return center;
  // A two-ring disk. Reject nearer silhouettes instead of pulling the
  // photographer's arm, a friend's hair, or a rail into the background.
  vec3 result = center.rgb;
  float weight = 1.0;
  for (int i = 0; i < 12; ++i) {
    float fi = float(i);
    float a = fi * 2.39996323;
    vec2 offset = vec2(cos(a), sin(a)) * sqrt((fi + 0.5) / 12.0);
    vec2 pos = clamp(uv + offset * coc * photoTexel, photoTexel * 0.5, 1.0 - photoTexel * 0.5);
    float neighbour = metresAt(pos);
    float keep = step(photoFocus, neighbour) * step(min(depth * 0.82, depth - 1.0), neighbour);
    result += texture2D(tDiffuse, pos).rgb * keep;
    weight += keep;
  }
  return vec4(result / weight, center.a);
}`;

function pixelsToCanvas(pixels, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(width, height);
  const stride = 4 * width;
  for (let y = 0; y < height; y++) {
    const from = (height - 1 - y) * stride;
    image.data.set(pixels.subarray(from, from + stride), y * stride);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// Substitute the HDR scene target for this shutter ONLY. The usual scene,
// bloom and visible output still render once. A separate full-screen colour
// transform makes the downloadable PNG without replacing the player's view.
export function renderParadePhoto(renderer, composer, camera, focus, drawFrame) {
  const original = composer.readBuffer;
  const {width, height} = original;
  const gl = renderer.getContext();
  // RGBA16F + DEPTH24 MSAA, the resolved textures, RGBA8 output and
  // asynchronous readback. A large retina screen should still get its photo.
  const bytes = width * height * (12 * (1 + original.samples) + 8);
  if (!focus || gl.isContextLost() || bytes > 160 * 1024 * 1024) {
    drawFrame();
    return null;
  }
  let shot, output, pass, drawn = false;
  const previous = renderer.getRenderTarget();
  try {
    shot = new WebGLRenderTarget(width, height, {
      type: original.texture.type, samples: original.samples,
      depthTexture: new DepthTexture(width, height, UnsignedIntType)
    });
    output = new WebGLRenderTarget(width, height, {depthBuffer:false});
    for (const target of [shot, output]) {
      renderer.setRenderTarget(target);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Photo framebuffer unavailable');
    }
    renderer.setRenderTarget(previous);
    composer.readBuffer = shot;
    drawFrame();
    drawn = true;
    pass = new OutputPass();
    pass.uniforms.photoDepth = {value: shot.depthTexture};
    pass.uniforms.photoClip = {value: new Vector2(camera.near, camera.far)};
    pass.uniforms.photoTexel = {value: new Vector2(1 / width, 1 / height)};
    pass.uniforms.photoRadius = {value: Math.min(8, height * .006)};
    pass.uniforms.photoFocus = {value: focus};
    pass.material.fragmentShader = pass.material.fragmentShader
      .replace('void main() {', focusShader + '\nvoid main() {')
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );','gl_FragColor = photoColour( vUv );');
    pass.render(renderer, output, shot);
    const pixels = new Uint8Array(width * height * 4);
    const target = output;
    const read = renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, pixels);
    output = null; // the asynchronous read owns this one remaining attachment
    return read.then(() => pixelsToCanvas(pixels, width, height)).finally(() => target.dispose());
  } catch {
    if (!drawn) {
      composer.readBuffer = original;
      renderer.setRenderTarget(previous);
      drawFrame();
    }
    return null;
  } finally {
    if (shot && composer.readBuffer === shot) composer.readBuffer = original;
    if (shot && composer.writeBuffer === shot) composer.writeBuffer = original;
    renderer.setRenderTarget(previous);
    // OutputPass instances share the full-screen triangle with Bloom and
    // the ordinary display pass. Only this temporary material is ours.
    pass?.material.dispose();
    output?.dispose();
    shot?.dispose();
  }
}
