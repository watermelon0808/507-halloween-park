export const ENTRANCE_EXHIBIT_DIR = 'assets/world-v1/entrance-exhibits/';
export const EXHIBIT_BASE_HEIGHT = 0.12;

export function entranceStandPosition(index) {
  const x = index % 2 ? 6.3 : -6.3;
  return { x, y: 4.015, z: 62 - 3.45 * Math.floor(index / 2) };
}

export function entranceExhibitColliders(stands) {
  return stands.map((stand, index) => {
    const { x, y, z } = entranceStandPosition(index);
    const height = Math.max(...stand.variants.map(v => v.height ?? 1.8));
    return { id: 'entrance-exhibit:' + stand.id, gameBounds: {
      minX: x - 0.42, maxX: x + 0.42, minZ: z - 0.42, maxZ: z + 0.42,
      minY: y - 0.1, maxY: y + EXHIBIT_BASE_HEIGHT + height,
    }};
  });
}
