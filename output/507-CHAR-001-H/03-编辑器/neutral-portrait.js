import { Color, MathUtils } from 'three';

// Optional portrait finish. Apply to an editable instance after loading the
// verified model. Keep source buffers, measurements, weights and GLB untouched.
export function prepareNeutralBrows(root) {
  const patches = [];
  const brown = new Color(0x654a3c);
  root.traverse(node => {
    if (!node.isMesh || !/^eyebrows/i.test(node.name) || Array.isArray(node.material)) return;
    const sourceMaterial = node.material;
    if ((!sourceMaterial.map && !sourceMaterial.alphaMap) || sourceMaterial.alphaTest <= 0) return;
    const original = node.geometry;
    const shape = original.clone();
    shape.computeBoundingBox();
    const {min,max} = shape.boundingBox;
    const center = .5 * (min.x + max.x);
    const span = .5 * (max.x - min.x);
    if (span < 1e-6) {
      shape.dispose();
      return;
    }
    const positions = shape.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = Math.abs(positions.getX(i)-center) / span;
      const medial = 1 - MathUtils.smoothstep(x,.30,.70);
      positions.setY(i,positions.getY(i)+.0019*medial);
    }
    positions.needsUpdate = true;
    shape.computeBoundingBox();
    shape.computeBoundingSphere();

    const material = sourceMaterial.clone();
    material.color.lerp(brown,.28);
    material.roughness = Math.max(sourceMaterial.roughness,.76);
    material.alphaToCoverage = true;
    patches.push({node,original,shape,sourceMaterial,material});
  });

  function setEnabled(enabled) {
    for (const {node,original,shape,sourceMaterial,material} of patches) {
      node.geometry = enabled ? shape : original;
      node.material = enabled ? material : sourceMaterial;
    }
  }
  setEnabled(true);
  return { count:patches.length, setEnabled, dispose() {
    setEnabled(false);
    for (const {shape,material} of patches) { shape.dispose(); material.dispose(); }
    patches.length = 0;
  } };
}
