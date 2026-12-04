import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATTRACTION_PLACEMENTS } from '../../src/main-park-v5/attractions.js';

// Record the files a browser actually fetched, and cross-check the S13 ground survey.
const root = fileURLToPath(new URL('../../', import.meta.url));
const assetRoot = 'assets/world-v1/main-park-v5';
const review = 'output/main-park-v5';
const json = async relative => JSON.parse(await readFile(path.join(root, relative), 'utf8'));
const frames = (await json(review + '/rebuild-review/browser-checks.json')).frames;
const survey = await json(review + '/ride-scale-review/s13-grid-measurements.json');
const pavement = (await json(review + '/fresh-ground-checks/fresh-avenue-qa.json')).info;
const walk = await json(review + '/fresh-ground-checks/boardwalk-survey.json');
const attractionFile = await json(assetRoot + '/attractions/asset-provenance.json');
for (const [id, actual] of Object.entries(ATTRACTION_PLACEMENTS)) {
  const point = survey.points.find(p => p.key === id);
  if (!point || actual.some((n,i) => Math.abs(n - point.game_m[i]) > .001)) {
    throw new Error('Placement differs from S13: ' + id);
  }
}
if (!walk.passed || !frames.length) throw new Error('Incomplete map verification');
const resources = [...new Set(frames.flatMap(frame => frame.state.assets))].sort();
if (!resources.every(url => url.startsWith('/' + assetRoot + '/'))) {
  throw new Error('Reload the standalone map and capture its current resources');
}
const assets = [];
for (const url of resources) {
  const bytes = await readFile(path.join(root, url.slice(1)));
  if (bytes.toString('ascii',0,4) !== 'glTF') throw new Error('Invalid GLB: ' + url);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const workshop = attractionFile.assets[path.basename(url)];
  if (workshop && sha256 !== workshop.sha256) throw new Error('Workshop digest differs: ' + url);
  assets.push({url, bytes: bytes.length, sha256});
}
const register = {
  coordinates: 'Three.js X east, Y elevation, negative Z north; metres',
  survey: review + '/ride-scale-review/s13-grid-measurements.json',
  views: [...new Set(frames.map(frame => frame.fixture.shot))],
  street: {roadWidth: pavement.roadWidth, sidewalkEach: pavement.sidewalkWidth},
  entrance: {courtBoundsXZ:pavement.plaza, flowerbed:[0,4.064,49], flowerbedDiameter:12,
    gateArchWidth:14, oculus:[0,18.6,29.4]},
  lake: {waterY:3.2, centre:[0,3.2,-330], boardwalkLength:walk.centreline.planLength,
    boardwalkClearWidth:walk.width.minMeasuredBetweenHandrails},
  forum: {centre:[0,4.064,-197], diameter:28, promenadeWidth:4.5, tables:6, tableCentreRadius:8},
  attractionPlacements:attractionFile.placements,
  population: {crowdSpawners:0},
  assets,
};
await writeFile(path.join(root, assetRoot, 'layout.json'), JSON.stringify(register, null, 2) + '\n');
console.log('Verified and registered ' + assets.length + ' live models and ' + attractionFile.placements.length + ' ride locations.');
