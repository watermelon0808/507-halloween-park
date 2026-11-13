export const LAKE = Object.freeze({ x: 0, z: 7, radiusX: 13, radiusZ: 16, surface: -0.15, bottom: -9 });
export const SWIM_Y = LAKE.surface - 1.25;

export function isInLake(x, z, margin = 0) {
  const radiusX = LAKE.radiusX + margin, radiusZ = LAKE.radiusZ + margin;
  return radiusX > 0 && radiusZ > 0 && ((x - LAKE.x) / radiusX) ** 2 + ((z - LAKE.z) / radiusZ) ** 2 <= 1;
}

export function lakeFloor() {
  return LAKE.bottom;
}

export const SITES = Object.freeze({
  fishing: { name: '钓鱼码头', x: -11, y: 0, z: 26 },
  diving: { name: '潜水入口', x: 11, y: 0, z: 24 },
  photo: { name: '湖畔合照点', x: 0, y: 0, z: 30 },
});

// Matches the Blender planks: centres x=±9, width3.15, z17.1+0..29*.28,
// thickness .17 about y=.30. The old diagonal prototype docks were removed.
export const LAKE_DOCK_HEIGHT=.385;
export const LAKE_DOCKS=Object.freeze({
  fishing:Object.freeze({minX:-10.575,maxX:-7.425,minZ:16.9675,maxZ:25.3525}),
  diving:Object.freeze({minX:7.425,maxX:10.575,minZ:16.9675,maxZ:25.3525}),
});

export function isOnDock(x, z, id) {
  return (id === undefined ? Object.values(LAKE_DOCKS) : [LAKE_DOCKS[id]]).some(dock => {
    if (!dock) return false;
    return x>=dock.minX-1e-9&&x<=dock.maxX+1e-9&&z>=dock.minZ-1e-9&&z<=dock.maxZ+1e-9;
  });
}

export function isSurfaceWater(x, z) {
  return isInLake(x, z) && !isOnDock(x, z);
}

export const DIVE_SPAWN = Object.freeze({ x: 7, y: -2.2, z: 18 });
export const DIVE_EXIT = Object.freeze({ x: 11, y: 0, z: 24 });

export const ELEMENTS = Object.freeze({
  fire: { name: '火焰', cooldown: 5, duration: 1.5 },
  water: { name: '水流', cooldown: 4, duration: 1.5 },
  lightning: { name: '闪电', cooldown: 6, duration: 0.8 },
});
