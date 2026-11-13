import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { ZONES, ZONE_POOLS, COMMON_PORTALS } from '../src/seven-zone-layout.js';
import { ZONE_TRAIN } from '../src/world-zone-rules.js';
import { TRAIN_TRACK, TRAIN_PARTS, getTrainRailSamples } from '../src/train-track.js';
const base = new URL('../', import.meta.url), packages = [];
for (const id of [...Object.keys(ZONES), ...Object.keys(ZONE_POOLS), 'common', 'arcade-booths']) {
  const path = id === 'arcade-booths' ? 'assets/production/arcade-booths/' : `assets/production/seven-zones-v1/${id}/`;
  const native = JSON.parse(await fs.readFile(new URL(path + 'report.json', base), 'utf8'));
  const data = await fs.readFile(new URL(native.glb, base));
  const digest = crypto.createHash('sha256').update(data).digest('hex');
  if (digest !== native.glbSha256) throw new Error(`Runtime/source report hash drift: ${id}`);
  packages.push({ id, source: native.blend, runtime: native.glb, collection: native.collection, status: native.status,
    userApproved: false, triangles: native.triangles, meshes: native.exportedMeshes, bytes: data.length, sha256: digest,
    buildings: native.buildings.length, routes: native.paths.length, taskSpaces: native.activitySpots.length,
    dayPreview: path + 'overview-day.png', nightPreview: path + 'overview-night.png',
  });
}
const oldSource = await fs.readFile(new URL('assets/production/entrance-lake-v1/entrance-lake-v1.blend', base));
const originalSourceHash = crypto.createHash('sha256').update(oldSource).digest('hex');
const report = { schemaVersion: 1, title: 'Nine-map first complete Blender pass and public transport / arcade pack',
  status: 'first-complete-pass-under-review', userApproved: false,
  sevenMainZones: Object.keys(ZONES), expansionMapPools: Object.keys(ZONE_POOLS), packages,
  totalRuntimeBytes: packages.reduce((sum,p)=>sum+p.bytes,0), totalAuthoredTriangles: packages.reduce((sum,p)=>sum+p.triangles,0),
  enteredBuildings: packages.reduce((sum,p)=>sum+p.buildings,0),
  sourcePreservation: { originalMaster: 'assets/production/entrance-lake-v1/entrance-lake-v1.blend', sha256: originalSourceHash, unchanged: originalSourceHash === '6dedc2392d9cbd080b2c3dee87f2e85dfbe20ad0c8e534b2945162824ee459a2' },
  authoring: 'New editable Blender geometry with UV albedo / roughness / tangent-normal materials; generated locally with the installed Blender. Original architecture-v1 project normal and roughness maps reused. No external model, texture, font-file download or paid generation.',
  runtime: 'Only the active district is visible. Authored static geometry is batched by material and 32-metre cells. Public transport stays visible. Dedicated LOD authoring remains for later refinement.',
  oceans: 'Runtime ocean pack excludes its authored preview glass shell and meridians; the existing functioning dome, airlock, submarine routes and relic entrance remain controlled by the original ocean systems.',
  transport: { hubPortals: COMMON_PORTALS, trainAuthorityPath: ZONE_TRAIN.path, exactPoseSamples: TRAIN_TRACK.samples+1, exportedRailSamplesWithStationTails: getTrainRailSamples().length, rigParts: TRAIN_PARTS, trackHalfGauge:TRAIN_TRACK.halfGauge, railTop:TRAIN_TRACK.railTop, wheelRadius:TRAIN_TRACK.wheelRadius, visibleParts: 'articulated locomotive and two open-window carriages with centre doors and two steps, eight seat sockets, independently guided wheel axles, moving drawbars, continuous rails / ties / ballast deck and viaduct piers', orientation: '-Z forward, authority reference origin unchanged, seat foot y0.26 and hip y1.2' },
  evidence: ['output/seven-zone-art-tests.txt', 'output/seven-zones-build.log', 'output/seven-zone-common-build.log', 'output/arcade-booths-build.log'],
};
await fs.writeFile(new URL('assets/production/seven-zones-v1/production-report.json', base), JSON.stringify(report,null,2));
console.log(JSON.stringify({ packages: packages.length, buildings: report.enteredBuildings, bytes: report.totalRuntimeBytes, triangles: report.totalAuthoredTriangles, originalMasterUnchanged: report.sourcePreservation.unchanged }));
