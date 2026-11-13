import * as THREE from 'three';

// Per-player resources keep fading and removal independent across the room.
export function createGiantEffect(scene) {
  const root = new THREE.Group();
  root.name = 'giant-magic-effect';
  root.visible = false;
  scene.add(root);
  const material = color => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
  });
  const purple = material(0xba65ff), orange = material(0xffac48);
  const materials = [purple, orange];
  const outerGeometry = new THREE.RingGeometry(1.06, 1.1, 64);
  const innerGeometry = new THREE.RingGeometry(0.73, 0.76, 64);
  const outer = new THREE.Mesh(outerGeometry, purple);
  const inner = new THREE.Mesh(innerGeometry, orange);
  outer.rotation.x = inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.006;
  root.add(outer, inner);

  // Each angular rune is three short strokes, repeated around the outer circle.
  const runeGeometry = new THREE.BoxGeometry(0.035, 0.015, 0.15);
  const runes = new THREE.InstancedMesh(runeGeometry, orange, 36);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2;
    for (let stroke = 0; stroke < 3; stroke++) {
      const radius = 0.9 + (stroke - 1) * 0.05;
      dummy.position.set(Math.cos(angle) * radius, 0.012, Math.sin(angle) * radius);
      dummy.rotation.set(0, -angle + (stroke === 1 ? Math.PI / 4 : -Math.PI / 4), 0);
      dummy.updateMatrix();
      runes.setMatrixAt(i * 3 + stroke, dummy.matrix);
    }
  }
  runes.instanceMatrix.needsUpdate = true;
  root.add(runes);

  const particleGeometry = new THREE.OctahedronGeometry(0.035, 0);
  const particles = new THREE.InstancedMesh(particleGeometry, purple, 18);
  particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Fixed small counts make uncullable particles cheaper than per-frame bounds.
  particles.frustumCulled = false;
  root.add(particles);
  const geometries = [outerGeometry, innerGeometry, runeGeometry, particleGeometry];
  let opacity = 0;
  let disposed = false;
  return {
    update({ position, scale = 1, active = false, time = 0, dt = 1 / 60 }) {
      if (disposed) return;
      const delta = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      const t = Number.isFinite(time) ? time : 0;
      opacity = active ? 1 : Math.max(0, opacity - delta / 0.4);
      root.visible = opacity > 1e-6;
      if (!root.visible) return;
      root.position.copy(position);
      root.position.y += 0.035;
      root.scale.setScalar(Number.isFinite(scale) ? THREE.MathUtils.clamp(scale, 1, 3) : 1);
      const pulse = 0.88 + Math.sin(t * 4) * 0.12;
      purple.opacity = opacity * pulse * 0.8;
      orange.opacity = opacity * pulse * 0.95;
      runes.rotation.y = t * 0.23;
      inner.rotation.z = -t * 0.4;
      for (let i = 0; i < particles.count; i++) {
        const phase = ((t * (0.22 + i % 3 * 0.035) + i * 0.618034) % 1 + 1) % 1;
        const angle = i * 2.399963 + t * 0.35;
        const radius = 0.65 + Math.sin(i * 1.7 + phase * 3) * 0.22;
        dummy.position.set(Math.cos(angle) * radius, 0.12 + phase * 1.8, Math.sin(angle) * radius);
        dummy.rotation.set(angle, phase * 4, 0);
        dummy.scale.setScalar(Math.sin(phase * Math.PI) * (0.7 + i % 3 * 0.2));
        dummy.updateMatrix();
        particles.setMatrixAt(i, dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      runes.dispose();
      particles.dispose();
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(m => m.dispose());
    },
  };
}
