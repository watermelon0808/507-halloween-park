import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

export const fastGitDirectory = 'fast-transfer-v1';
const maxObjects = 64;
const maxObjectBytes = 64 * 1024 * 1024;
const maxRawBytes = 128 * 1024 * 1024;
const maxCompressedBytes = 32 * 1024 * 1024;

export async function planFastGitObjects(release, sources, baseline) {
  const candidates = new Map();
  for (const object of release.files) {
    if (object.bytes > 0 && object.bytes <= maxObjectBytes && !baseline.has(object.sha256)) {
      candidates.set(object.sha256, object);
    }
  }
  const ordered = [...candidates.values()].sort((a, b) => b.bytes - a.bytes || a.sha256.localeCompare(b.sha256));
  const blobs = new Map();
  let readBytes = 0;
  let compressedBytes = 0;
  for (const object of ordered.slice(0, maxObjects)) {
    if (readBytes + object.bytes > maxRawBytes) continue;
    readBytes += object.bytes;
    const payload = await fs.readFile(sources.get(object.sha256));
    if (payload.length !== object.bytes || createHash('sha256').update(payload).digest('hex') !== object.sha256) {
      throw new Error('Payload changed while encoding fast Git object: ' + object.file);
    }
    const compressed = gzipSync(payload, { level: 6 });
    if (compressedBytes + compressed.length > maxCompressedBytes) continue;
    blobs.set(`${fastGitDirectory}/${object.sha256}.gz`, compressed);
    compressedBytes += compressed.length;
  }
  return { blobs, compressedBytes };
}
