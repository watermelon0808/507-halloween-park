// The original west walk overlaps the playable 11 m promenade. Meet its bevel
// at the surveyed elevation, then rise gently to the original west walk.
export const CAROUSEL_JOIN = Object.freeze({
  streetX: -5.48,
  streetY: 4.058,
  westX: -8,
  pathY: 4.165,
  curbOpeningZ: Object.freeze([3.66, 8.62]),
});

// Keep the side of an axis-aligned plane pointed to by direction. Each row
// starts with xyz and may carry UVs and normals to interpolate at the cut.
export function keepPathPolygon(points, axis, cut, direction) {
  const kept = [];
  for (let index = 0; index < points.length; index++) {
    const first = points[index];
    const next = points[(index + 1) % points.length];
    const a = direction * (first[axis] - cut);
    const b = direction * (next[axis] - cut);
    if (a >= 0) kept.push(first);
    if (a * b < 0) {
      const t = a / (a - b);
      kept.push(first.map((value, channel) => channel === axis ? cut : value + (next[channel] - value) * t));
    }
  }
  return kept;
}

export function lowerCarouselMouth(point) {
  const {streetX, streetY, westX, pathY} = CAROUSEL_JOIN;
  return [
    point[0],
    point[1] - Math.max(0, (point[0] - westX) / (streetX - westX)) * (pathY - streetY),
    ...point.slice(2),
  ];
}

export function fitCarouselWalkSurfaces(walkSurfaces) {
  return walkSurfaces.flatMap(surface => {
    if (!surface.id?.startsWith('west-walk:welcome:')) return [surface];
    const { streetX, westX } = CAROUSEL_JOIN;
    const points = surface.gameVertices;
    if (points.every(point => point[0] <= westX)) return [surface];
    const west = keepPathPolygon(points, 0, westX, -1);
    const mouth = keepPathPolygon(keepPathPolygon(points, 0, westX, 1), 0, streetX, -1);
    const pieces = [];
    if (west.length >= 3) pieces.push({...surface, gameVertices: west});
    if (mouth.length >= 3) pieces.push({...surface, id: surface.id + ':mouth', gameVertices: mouth.map(lowerCarouselMouth)});
    return pieces;
  });
}
