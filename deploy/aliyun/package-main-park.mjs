import fs from 'node:fs/promises';
import { constants, createReadStream } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, gzipSync } from 'node:zlib';
import QRCode from 'qrcode';
import { MAIN_PARK_PACK_FILES, registerMainParkPacks } from '../../src/world-v1/main-park-layout.js';
import { DAY_VISITOR_ACTION_ASSETS } from '../../src/world-v1/day-visitor-profiles.js';
import { WARDROBE_GUESTS } from '../../src/world-v1/wardrobe-guests.js';
import { cloudPayloadPath } from '../../tools/package-world-v1-cloud.mjs';
import {createWorldV1Server} from '../../world-v1-server.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const publicOrigin = 'https://denghaonan.cn';
// Keep the release link and its QR in the same default room as the public homepage.
const room = 'CLASS507';
const worldFile = 'assets/world-v1/world.json';
const accessFile = 'assets/world-v1/preview/access.json';
const qrFile = 'assets/world-v1/preview/join.png';
const pageFile = 'public/world-v1.html';
const staticOrigin = 'https://game.invalid';
const baseline = path.join(root, '.runtime/world-v1-cloud/20261119S2-domain-20261124/cloud-deployment.json');
const baselineRoot = path.dirname(baseline);
const baselineDigest = '616430fb2c35702d4a43cf100b0d27856dc891d67367ca2754f2ed3fa65b36b4';
const regions = ['common', 'sky', 'forest', 'underground', 'ocean', 'academy', 'ancient', 'anime'];
// These are loaded by server feature registrars rather than by loadWorld's
// model catalogue. Without their layouts the server silently omits the feature.
const mainParkSiteLayouts = [
  'assets/world-v1/main-park-wall/layout.json',
  'assets/world-v1/main-park-wall/perimeter-west.json',
  'assets/world-v1/main-park-wall/perimeter-north.json',
  'assets/world-v1/main-park-wall/perimeter-east.json',
  'assets/world-v1/main-park-wall/perimeter-west2.json',
  'assets/world-v1/main-park-ride-glow/layout.json',
  'assets/world-v1/main-park-street/kerbs.json',
  'assets/world-v1/main-park-street/shop-dressing.json',
  'assets/world-v1/main-park-boss/forum.json',
  'assets/world-v1/main-park-shore/revetment.json',
];
const checksum = buffer => createHash('sha256').update(buffer).digest('hex');
const encodedJson = object => Buffer.from(JSON.stringify(object, null, 2) + '\n');
const readJson = file => fs.readFile(file, 'utf8').then(text => JSON.parse(text.replace(/^\uFEFF/, '')));

async function digest(file) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}

function runtimePath(relative) {
  cloudPayloadPath(relative);
  if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(relative) ||
      relative.split('/').some(part => part.startsWith('.'))) {
    throw new Error('Path is incompatible with production: ' + relative);
  }
  return relative;
}

async function runtimeFile(relative, sourceRoot = root) {
  runtimePath(relative);
  let current = sourceRoot;
  const parts = relative.split('/');
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await fs.lstat(current);
    if (index === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) {
      throw new Error('Release input is not a regular runtime file: ' + relative);
    }
  }
  return current;
}

async function reuseModelGzip(model, output, baseByPath) {
  const original = baseByPath.get(model.file);
  const compressed = baseByPath.get(model.file + '.gz');
  if (!compressed || !original || original.sha256 !== model.sha256 ||
      original.bytes !== model.bytes || compressed.bytes >= model.bytes) return null;
  let source;
  try { source = await runtimeFile(compressed.file, baselineRoot); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const destination = path.join(output, compressed.file);
  await fs.copyFile(source, destination, constants.COPYFILE_EXCL);
  if ((await fs.stat(destination)).size !== compressed.bytes || await digest(destination) !== compressed.sha256) {
    throw new Error('Baseline gzip bytes differ from the pinned manifest: ' + compressed.file);
  }
  const hash = createHash('sha256');
  let decodedBytes = 0;
  const checkDecoded = new Writable({
    write(chunk, _encoding, callback) {
      decodedBytes += chunk.length;
      if (decodedBytes > model.bytes) return callback(new Error('Baseline gzip exceeds the original model size'));
      hash.update(chunk);
      callback();
    },
  });
  await pipeline(createReadStream(destination), createGunzip(), checkDecoded);
  if (decodedBytes !== model.bytes || hash.digest('hex') !== model.sha256) {
    throw new Error('Baseline gzip does not decode to the original model: ' + compressed.file);
  }
  // A package copy gives the uncompressed model a new timestamp. HTTP serves
  // a sidecar only when its timestamp is at least as recent as the model.
  const modelTime = (await fs.stat(path.join(output, model.file))).mtimeMs;
  const stamp = Math.ceil(modelTime / 1000) + 1;
  await fs.utimes(destination, stamp, stamp);
  if ((await fs.stat(destination)).mtimeMs < modelTime) {
    throw new Error('Baseline gzip is older than the packaged original: ' + compressed.file);
  }
  return { file: compressed.file, bytes: compressed.bytes, sha256: compressed.sha256 };
}

function assetPath(uri, relativeTo = '/') {
  const url = new URL(uri, staticOrigin + relativeTo);
  if (url.origin !== staticOrigin || url.search || url.hash || !/^\/assets\/(?:world-v1|park)\//.test(url.pathname)) {
    throw new Error('Runtime assets must be served locally: ' + uri);
  }
  return runtimePath(url.pathname.slice(1));
}

async function compressNewParkModel(model, output) {
  const original = path.join(output, model.file);
  const bytes = gzipSync(await fs.readFile(original), {level: 6});
  if (bytes.length >= model.bytes * .9) return null;
  const file = model.file + '.gz';
  const destination = path.join(output, file);
  await fs.writeFile(destination, bytes, {flag: 'wx'});
  const stamp = Math.ceil((await fs.stat(original)).mtimeMs / 1000) + 1;
  await fs.utimes(destination, stamp, stamp);
  return {file, bytes: bytes.length, sha256: checksum(bytes)};
}

async function glbDependencies(relative) {
  const file = await fs.open(await runtimeFile(relative), 'r');
  try {
    const header = Buffer.alloc(20);
    const stat = await file.stat();
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    const jsonBytes = header.readUInt32LE(12);
    if (bytesRead !== 20 || header.toString('ascii', 0, 4) !== 'glTF' ||
        header.readUInt32LE(4) !== 2 || header.readUInt32LE(8) !== stat.size ||
        header.toString('ascii', 16, 20) !== 'JSON' || jsonBytes > stat.size - 20 || jsonBytes > 32 * 1024 * 1024) {
      throw new Error('Invalid glTF runtime binary: ' + relative);
    }
    const buffer = Buffer.alloc(jsonBytes);
    if ((await file.read(buffer, 0, jsonBytes, 20)).bytesRead !== jsonBytes) {
      throw new Error('Incomplete glTF asset: ' + relative);
    }
    const model = JSON.parse(buffer.toString('utf8'));
    return [...(model.buffers ?? []), ...(model.images ?? [])]
      .map(entry => entry.uri)
      .filter(uri => uri && !uri.startsWith('data:'))
      .map(uri => assetPath(uri, '/' + relative));
  } finally {
    await file.close();
  }
}

async function addScriptClosure(files) {
  const queue = ['world-v1-server.mjs', 'src/world-v1/client.js'];
  for (const relative of queue) {
    if (files.has(relative)) continue;
    files.add(relative);
    const source = (await fs.readFile(await runtimeFile(relative), 'utf8'))
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');
    for (const [, endpoint] of source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"]((?:\.\.?\/|\/src\/)[^'"\s]+)['"]/g)) {
      const dependency = path.posix.normalize(endpoint.startsWith('/') ? endpoint.slice(1) : path.posix.join(path.posix.dirname(relative), endpoint));
      if (!dependency.startsWith('src/') || !/\.[cm]?js$/.test(dependency)) {
        throw new Error('Unexpected game script dependency: ' + endpoint + ' in ' + relative);
      }
      queue.push(dependency);
    }
  }
}

async function buildPackage(build, extras) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(build ?? '')) throw new Error('A unique ASCII build ID is required');
  const outputParent = path.join(root, '.runtime/world-v1-cloud');
  for (const directory of [path.join(root, '.runtime'), outputParent]) {
    if (!(await fs.lstat(directory)).isDirectory()) throw new Error('Release directory must be real: ' + directory);
  }
  const output = path.join(outputParent, build);
  if (!(await fs.lstat(baselineRoot)).isDirectory()) throw new Error('Pinned baseline directory must be real');
  const baseContents = await fs.readFile(baseline);
  if (checksum(baseContents) !== baselineDigest) throw new Error('Pinned production baseline manifest differs');
  const base = JSON.parse(baseContents);
  const retainedHashes = new Set(base.payloads.map(entry => entry.sha256));
  const baseByPath = new Map(base.payloads.map(entry => [entry.file, entry]));
  const world = await readJson(await runtimeFile(worldFile));
  const ridesPath = 'assets/world-v1/rides/layout.json';
  const { rides: rideDefs } = await readJson(await runtimeFile(ridesPath));
  const packFiles = [];
  const parkPacks = [];
  for (const file of MAIN_PARK_PACK_FILES) {
    try {
      parkPacks.push(await readJson(await runtimeFile(file)));
      packFiles.push(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  registerMainParkPacks(world, rideDefs, parkPacks);
  const newParkModels = new Set(parkPacks.map(({asset})=>assetPath(asset.url)));
  // Build the exact catalogue used by the normal entrance, including retirements
  // and ride registrations. Keep canonical indoor coordinates in the disk manifest:
  // the live process translates rooms, staff and colliders together on startup.
  const game=await createWorldV1Server({host:'127.0.0.1',port:0,parkScope:'main',walletDb:':memory:'});
  let assets, highlandAccess, bossStatueUrl, siteAssets;
  try{
    const response=await fetch('http://127.0.0.1:'+game.port+'/api/world');
    if(!response.ok)throw new Error('Main park catalogue could not be read');
    const live=await response.json();
    assets=live.assets;
    highlandAccess=live.world.highlandExhibits?.access;
    bossStatueUrl=live.world.parkMarket.court.statueUrl;
    const {mainParkWall,mainParkRideGlow,mainParkStreet,mainParkShopDressing,mainParkForum,mainParkShore}=live.world;
    if(!mainParkWall?.closed||mainParkWall.runs?.length!==4||!mainParkRideGlow?.lights){
      throw new Error('The live main park is missing its closed perimeter or ride fill lighting');
    }
    siteAssets=[mainParkWall,...mainParkWall.runs,mainParkStreet,mainParkShopDressing,mainParkForum,mainParkShore].map(part=>{
      if(!part?.url)throw new Error('A main park site model was not registered');
      return assetPath(part.url);
    });
  }finally{await game.close();}
  const openAssetIds = new Set(assets.map(entry => entry.id));
  world.mainParkArchivedAssetIds = world.assets.filter(entry => !openAssetIds.has(entry.id)).map(entry => entry.id);
  world.assets = assets;
  world.publicGameOrigin = publicOrigin;
  world.build = build;
  world.mainParkBuild = build;
  const actionAsset = Object.entries(DAY_VISITOR_ACTION_ASSETS).find(([, file]) => extras.includes(file));
  if (actionAsset) world.dayVisitorActionProfile = actionAsset[0];

  const femaleVisitorModel = 'assets/world-v1/day-visitor/female-player.glb';
  newParkModels.add(femaleVisitorModel);
  const modelFiles = new Set([
    ...world.assets.map(entry => assetPath(entry.url)),
    'assets/world-v1/vfx.glb',
    'assets/world-v1/main-park-boss/court.glb',
    assetPath(bossStatueUrl),
    'assets/world-v1/main-park-boss/pickups.glb',
    'assets/park/skeleton-soldier.glb',
    'assets/park/broom-v1.glb',
    'assets/park/fishing-action-props.glb',
    world.dayVisitorActionProfile ? DAY_VISITOR_ACTION_ASSETS[world.dayVisitorActionProfile] : 'assets/world-v1/day-visitor/player.glb',
    femaleVisitorModel,
    ...siteAssets,
  ]);
  for (const file of siteAssets) newParkModels.add(file);
  const files = new Set([
    'package.json', 'package-lock.json', 'src/world-v1/world.css', ridesPath, ...packFiles,
    'assets/world-v1/terrain-extra-colliders.json', 'assets/world-v1/main-park-boss/layout.json',
    ...mainParkSiteLayouts,
    'assets/world-v1/park-ambience/credits.json',
    'assets/world-v1/day-visitor/female-layout.json',
    ...['park-day-birds','park-night-insects','park-lakeshore'].flatMap(name=>
      ['ogg','m4a'].map(extension=>`assets/world-v1/park-ambience/${name}.${extension}`)),
    'src/world-v1/vendor/three-mesh-bvh-0.9.18/license.json',
    ...regions.map(id => 'assets/production/world-v1/regions/' + id + '/layout.json'),
  ]);
  const entranceLayout='assets/world-v1/main-park-construction/entrance/layout.json';
  const highlandLayout='assets/world-v1/main-park-construction/highland/layout.json';
  for(const relative of [entranceLayout,highlandLayout]){
    files.add(relative);
    const layout=await readJson(await runtimeFile(relative));
    const model=assetPath(layout.asset.url);
    modelFiles.add(model);
    newParkModels.add(model);
  }
  // Include browser derivatives and credits selected dynamically by the scene.
  for (const file of ['face_landmarker.task','vision_bundle.mjs','layout.json','NOTICE.txt','LICENSE.txt',
    'wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm',
    'wasm/vision_wasm_nosimd_internal.js','wasm/vision_wasm_nosimd_internal.wasm']) {
    files.add(`assets/world-v1/visitor-photo/${file}`);
  }
  for(const directory of ['entrance-004','street-004','highland-access-004','wardrobe-halloween','slime-cast','festival-visitors']){
    const relative='assets/world-v1/'+directory;
    if(directory==='highland-access-004' && !highlandAccess) continue;
    for(const entry of await fs.readdir(path.join(root,relative),{recursive:true,withFileTypes:true})){
      if(!entry.isFile())continue;
      const file=path.relative(root,path.join(entry.parentPath,entry.name)).split(path.sep).join('/');
      if(!/\.(?:glb|png|jpe?g|webp|json)$/.test(file))continue;
      if(file.endsWith('.glb')){modelFiles.add(file);newParkModels.add(file);}
      else files.add(file);
    }
  }
  const exhibitLayout = 'assets/world-v1/entrance-exhibits/layout.json';
  for (const guest of Object.values(WARDROBE_GUESTS)){
    modelFiles.add('assets/world-v1/entrance-exhibits/'+guest.file);
    if(guest.firstPersonFile)modelFiles.add('assets/world-v1/entrance-exhibits/'+guest.firstPersonFile);
  }
  const {stands} = await readJson(await runtimeFile(exhibitLayout));
  files.add(exhibitLayout);
  for (const stand of stands) {
    for (const item of [...stand.variants, ...stand.accessories]) {
      for (const file of item.lodFile ? [item.file, item.lodFile] : [item.file]) {
        if (!/^[a-z0-9-]+\.glb$/.test(file)) {
          throw new Error('Invalid entrance exhibit asset: ' + file);
        }
        modelFiles.add(assetPath(file, '/' + exhibitLayout));
      }
    }
  }
  for (const relative of extras) {
    // Only the reviewed runtime avatar or its runtime dependencies may be
    // added. Authoring models, personal inputs and private review files stay out.
    if (!/^assets\/world-v1\//.test(relative) || !/\.(?:glb|png|jpe?g|webp)$/.test(relative)) {
      throw new Error('Additional assets must be runtime GLBs or textures under assets/world-v1');
    }
    if (relative.endsWith('.glb')) modelFiles.add(runtimePath(relative));
    else files.add(runtimePath(relative));
  }
  await addScriptClosure(files);
  const supportingAssets = new Set();
  for (const model of modelFiles) {
    files.add(model);
    for (const dependency of await glbDependencies(model)) supportingAssets.add(dependency);
  }
  for (const relative of supportingAssets) files.add(relative);
  world.externalTextures = (world.externalTextures ?? []).filter(entry => supportingAssets.has(assetPath(entry.url)));
  const html = await fs.readFile(await runtimeFile(pageFile), 'utf8');
  const gameUrl = new URL('/' + pageFile, publicOrigin);
  gameUrl.searchParams.set('room', room);
  gameUrl.searchParams.set('v', build);
  const replacementFiles = new Map([
    [worldFile, encodedJson(world)],
    [pageFile, Buffer.from(html.replaceAll('20261118T1', build))],
    [accessFile, encodedJson({ publicOrigin, qrRoom: room, qrUrl: '/' + qrFile })],
    [qrFile, await QRCode.toBuffer(gameUrl.href, { width: 512, margin: 3, errorCorrectionLevel: 'M' })],
  ]);
  const registeredAssets = new Map([...world.assets, ...world.externalTextures].map(entry => [assetPath(entry.url), entry]));
  const rows = [];
  const reusedModelGzip = { files: 0, bytes: 0, originalBytes: 0 };
  await fs.mkdir(output);
  for (const file of [...files, ...replacementFiles.keys()].sort()) {
    const destination = path.join(output, file);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const newContents = replacementFiles.get(file);
    if (newContents) {
      await fs.writeFile(destination, newContents, { flag: 'wx' });
      rows.push({ file, bytes: newContents.length, sha256: checksum(newContents) });
      continue;
    }
    const source = await runtimeFile(file);
    const bytes = (await fs.stat(source)).size;
    const sha256 = await digest(source);
    const registered = registeredAssets.get(file);
    if (registered && (registered.bytes !== bytes || (registered.sha256 && registered.sha256 !== sha256))) {
      throw new Error('Asset bytes differ from the world catalog: ' + file);
    }
    await fs.copyFile(source, destination, constants.COPYFILE_EXCL);
    if (await digest(destination) !== sha256) throw new Error('Asset changed during packaging: ' + file);
    const model = { file, bytes, sha256 };
    rows.push(model);
    if (file.endsWith('.glb')) {
      const compressed = await reuseModelGzip(model, output, baseByPath);
      if (compressed) {
        rows.push(compressed);
        reusedModelGzip.files++;
        reusedModelGzip.bytes += compressed.bytes;
        reusedModelGzip.originalBytes += bytes;
      } else if (newParkModels.has(file)) {
        const sidecar = await compressNewParkModel(model, output);
        if (sidecar) rows.push(sidecar);
      }
    }
  }
  const reportFile = path.join(output, 'cloud-deployment.json');
  const report = {
    schemaVersion: 1, completed: true, applied: true, build, publicOrigin, room, gameUrl: gameUrl.href,
    bytes: rows.reduce((total, row) => total + row.bytes, 0), payloads: rows,
    sourceCatalogAssets: openAssetIds.size + world.mainParkArchivedAssetIds.length,
    packagedCatalogAssets: openAssetIds.size, packagedSupportingAssets: supportingAssets.size,
    reusedModelGzip,
  };
  await fs.writeFile(reportFile, encodedJson(report), { flag: 'wx' });
  try {
    execFileSync(process.execPath, [path.join(import.meta.dirname, 'prepare-domain-package.mjs'), output]);
    await fs.symlink(path.join(root, 'node_modules'), path.join(output, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    await fs.unlink(reportFile);
    throw error;
  }
  const sealed = await readJson(reportFile);
  const newPayloads = new Map(sealed.payloads.filter(entry => !retainedHashes.has(entry.sha256)).map(entry => [entry.sha256, entry.bytes]));
  console.log(JSON.stringify({
    build, output, gameUrl: sealed.gameUrl, files: sealed.payloads.length, bytes: sealed.bytes,
    baselineBuild: base.build, baselineBytes: base.bytes,
    newObjects: newPayloads.size, newObjectBytes: [...newPayloads.values()].reduce((total, bytes) => total + bytes, 0),
    packagedCatalogAssets: openAssetIds.size, packagedSupportingAssets: supportingAssets.size,
    reusedModelGzip,
  }, null, 2));
}

try {
  const [build, ...extras] = process.argv.slice(2);
  await buildPackage(build, extras);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
