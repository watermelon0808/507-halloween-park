import * as THREE from 'three';
import {CAROUSEL_JOIN, keepPathPolygon, lowerCarouselMouth} from './main-park-paths-layout.js';

// The path pack batches several routes by material. Edit only the triangles
// around this junction, retaining the authored finish and the other routes.
function reshapePathMesh(mesh, editTriangle, endFaces = () => []) {
  const geometry = mesh.geometry;
  const index = geometry.index;
  if (!index || geometry.groups.length) return;
  const attributes = Object.entries(geometry.attributes).sort(([first],[second]) => {
    if (first === 'position') return -1;
    if (second === 'position') return 1;
    return 0;
  });
  const points = [];
  for (let vertex = 0; vertex < geometry.attributes.position.count; vertex++) {
    points.push(attributes.flatMap(([, attr]) =>
      Array.from({length: attr.itemSize}, (_, channel) => attr.getComponent(vertex, channel))));
  }
  let changed = false;
  const triangles = [];
  function emit(polygon) {
    const start = points.length;
    points.push(...polygon);
    for (let index = 1; index + 1 < polygon.length; index++) triangles.push(start, start + index, start + index + 1);
  }
  for (let offset = 0; offset < index.count; offset += 3) {
    const ids = [index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)];
    const pieces = editTriangle(ids.map(id => points[id]));
    if (pieces) {
      changed = true;
      pieces.forEach(emit);
    } else triangles.push(...ids);
  }
  if (!changed) return;
  endFaces(attributes).forEach(emit);
  const result = new THREE.BufferGeometry();
  const used = [...new Set(triangles)];
  const remap = new Map(used.map((previous, current) => [previous, current]));
  let start = 0;
  for (const [name, attr] of attributes) {
    result.setAttribute(name, new THREE.Float32BufferAttribute(
      used.flatMap(vertex => points[vertex].slice(start, start + attr.itemSize)), attr.itemSize));
    start += attr.itemSize;
  }
  result.setIndex(triangles.map(vertex => remap.get(vertex)));
  result.computeBoundingBox();
  result.computeBoundingSphere();
  mesh.geometry = result;
  geometry.dispose();
}

export function fitCarouselPathMouth(root) {
  const {streetX, westX} = CAROUSEL_JOIN;
  root.traverse(mesh => {
    if (!mesh.isMesh || !['Channelled limestone', 'Warm stone path border', 'Aged bronze trim'].includes(mesh.material.name)) return;
    reshapePathMesh(mesh, points => {
      if (!points.some(point => point[0] > westX) ||
          !points.every(([, y, z]) => y >= 3.85 && y <= 4.175 && z >= 3.5 && z <= 10.05)) return null;
      const west = keepPathPolygon(points, 0, westX, -1);
      const mouth = keepPathPolygon(keepPathPolygon(points, 0, westX, 1), 0, streetX, -1);
      return [west, mouth.map(lowerCarouselMouth)].filter(piece => piece.length >= 3);
    });
  });
}

export function openCarouselStreetKerb(root) {
  const mesh = root.getObjectByName('STREET_KERBS');
  if (!mesh) return;
  const [north, south] = CAROUSEL_JOIN.curbOpeningZ;
  const inner = -5.55, outer = -5.91, bottom = 3.82, top = 4.19;
  reshapePathMesh(mesh, points => {
    if (!points.every(([x]) => x >= outer - .001 && x <= inner + .001) ||
        !points.some(([, , z]) => z > north) || !points.some(([, , z]) => z < south)) return null;
    return [keepPathPolygon(points, 2, north, -1), keepPathPolygon(points, 2, south, 1)]
      .filter(piece => piece.length >= 3);
  }, attributes => [[north, 1], [south, -1]].map(([z, facing]) => {
    const corners = [[outer, bottom], [inner, bottom], [inner, top], [outer, top]];
    if (facing < 0) corners.reverse();
    return corners.map(([x, y]) => attributes.flatMap(([name, attr]) => {
      if (name === 'position') return [x, y, z];
      if (name === 'normal') return [0, 0, facing];
      if (name === 'uv') return [x / 1.6, y / 1.6];
      return Array(attr.itemSize).fill(0);
    }));
  }));
}

// The v5 path pack ships its "Channelled limestone" as a 96 px dark-brown grain.
// On the welcome walk at the gate and along the promenades that reads as wet
// earth next to the light street cobbles, so those paths look like holes in the
// ground. This material retune leaves the geometry and walk surfaces alone.
//
// The wall already loads a dressed-limestone set in the same scene, so reuse its
// maps on the path material (cloned, because the wall samples them at a world
// scale of one unit per 2 m while the path UVs are already in metres). The pack
// file is untouched, which keeps the fix reversible and the survey authoritative.
const DARK_LIMESTONE = 'Channelled limestone';
// Three appends .001 when the same material name already exists in the scene, so
// match the family rather than the exact string.
const WALL_STONE = /^Limestone dressed face(?:\.\d+)?$/;
const LIMESTONE = 0xb3ab9d;

export function retunePathMaterials(scene) {
  let source = null;
  scene.traverse(object => {
    if (source || !object.isMesh) return;
    for (const material of [object.material].flat()) {
      if (material && WALL_STONE.test(material.name) && material.map) source = material;
    }
  });
  let changed = 0;
  const seen = new Set();
  scene.traverse(object => {
    if (!object.isMesh) return;
    for (const material of [object.material].flat()) {
      if (!material || material.name !== DARK_LIMESTONE || seen.has(material)) continue;
      seen.add(material);
      // Path UVs run about one unit per metre; a 2 m stone tile is half a unit.
      const adopt = map => {
        if (!map) return null;
        const clone = map.clone();
        clone.wrapS = clone.wrapT = THREE.RepeatWrapping;
        clone.repeat.set(0.5, 0.5);
        clone.colorSpace = map.colorSpace;
        clone.needsUpdate = true;
        return clone;
      };
      material.map = adopt(source?.map);
      material.normalMap = adopt(source?.normalMap);
      material.roughnessMap = adopt(source?.roughnessMap);
      if (material.normalMap) material.normalScale = new THREE.Vector2(0.8, 0.8);
      material.color?.set(LIMESTONE);
      material.roughness = source ? 1 : 0.84;
      material.metalness = 0;
      material.needsUpdate = true;
      changed++;
    }
  });
  return changed;
}
