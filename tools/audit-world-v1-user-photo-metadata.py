"""Read-only audit of the explicitly selected photo props and coaster revision."""
from pathlib import Path
import base64
import datetime
import hashlib
import json
import os
import struct
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'output/world-v1-user-photo-metadata-verification.json'
sha = lambda value: hashlib.sha256(value).hexdigest()
headers = {'Content-Type': 'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):
    headers['Authorization'] = 'Bearer ' + os.environ['WATERMARKS_SERVER_API_KEY']


def request(route, payload=None):
    req = urllib.request.Request('http://127.0.0.1:8765' + route, headers=headers,
        data=None if payload is None else json.dumps(payload).encode('utf-8'))
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.load(response)


def read_glb(raw):
    assert raw[:4] == b'glTF' and struct.unpack_from('<I', raw, 4)[0] == 2
    assert struct.unpack_from('<I', raw, 8)[0] == len(raw)
    doc, binary, offset = None, None, 12
    while offset < len(raw):
        size, kind = struct.unpack_from('<II', raw, offset)
        chunk = raw[offset + 8:offset + 8 + size]
        assert len(chunk) == size
        if kind == 0x4E4F534A:
            doc = json.loads(chunk)
        elif kind == 0x004E4942:
            binary = chunk
        offset += size + 8
    assert doc is not None and binary is not None and offset == len(raw)
    return doc, binary


def image_type_size(raw):
    if raw[:8] == b'\x89PNG\r\n\x1a\n':
        return 'png', list(struct.unpack_from('>II', raw, 16))
    assert raw[:2] == b'\xff\xd8', 'Only the selected PNG and JPEG payloads are expected'
    at = 2
    while at < len(raw):
        assert raw[at] == 255
        while raw[at] == 255:
            at += 1
        marker = raw[at]
        at += 1
        if marker in (0x01, *range(0xD0, 0xD9)):
            continue
        length = struct.unpack_from('>H', raw, at)[0]
        if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
            height, width = struct.unpack_from('>HH', raw, at + 3)
            return 'jpg', [width, height]
        at += length
    raise AssertionError('JPEG dimensions missing')


health, capabilities = request('/health'), request('/capabilities')
assert health.get('ok') and capabilities.get('ok')
protected, images, texts, models, findings, checked_by_sha = {}, [], [], [], [], {}
service_requests = 0


def preserve(path):
    raw = path.read_bytes()
    protected[path] = sha(raw)
    return raw


def inspect_image(raw, label):
    global service_requests
    suffix, dimensions = image_type_size(raw)
    digest = sha(raw)
    row = {'path': label, 'sha256': digest, 'bytes': len(raw), 'dimensions': dimensions,
           'modified': False, 'needsReview': False}
    if digest in checked_by_sha:
        previous = checked_by_sha[digest]
        row.update(inspection=previous['inspection'], reusedExactSHA=True,
                   originalAuditImagePath=previous['path'], needsReview=previous['needsReview'])
        if previous.get('containerResolution'):
            row['containerResolution'] = previous['containerResolution']
    else:
        response = request('/inspect', {'name': 'input.' + suffix, 'file': base64.b64encode(raw).decode('ascii')})
        service_requests += 1
        assert response.get('ok'), label
        report = response.get('report', {})
        confidence = report.get('findings_confidence', [])
        row['inspection'] = response
        row['needsReview'] = bool(report.get('has_ai_metadata') or report.get('has_c2pa') or
            report.get('findings') and not confidence or any(c != 'likely_false_positive' for c in confidence))
        if row['needsReview'] and suffix == 'png' and confidence and all(c == 'likely_false_positive' for c in confidence):
            at, chunks, matches = 8, [], []
            while at < len(raw):
                length = struct.unpack_from('>I', raw, at)[0]
                kind, payload = raw[at + 4:at + 8].decode('ascii'), raw[at + 8:at + 8 + length]
                chunks.append(kind)
                for marker in (b'cai:', b'c2ma', b'c2pa', b'jumb', b'Content Credentials'):
                    location = payload.lower().find(marker.lower())
                    if location >= 0:
                        matches.append({'marker': marker.decode(), 'chunk': kind, 'absoluteOffset': at + 8 + location})
                at += length + 12
            if matches and all(m['chunk'] == 'IDAT' for m in matches) and set(chunks) <= {'IHDR', 'IDAT', 'IEND'}:
                row['needsReview'] = False
                row['containerResolution'] = {'classification': 'strict_likely_false_positive',
                    'chunkTypes': list(dict.fromkeys(chunks)), 'markerLocations': matches,
                    'reason': 'The only matches lie in compressed IDAT, with no metadata chunks; bytes retained. C2patool remains unavailable.'}
        checked_by_sha[digest] = row
    images.append(row)
    if row['needsReview']:
        findings.append(label)


manifest = json.loads((ROOT / 'assets/production/world-v1/user-photo/manifest.json').read_text(encoding='utf-8'))
for item in manifest['models']:
    runtime_path = ROOT / item['runtime']
    runtime = preserve(runtime_path)
    original_path, source_path = Path(item['providedOriginal']), ROOT / item['source']
    original, source = preserve(original_path), preserve(source_path)
    assert sha(runtime) == sha(original) == sha(source) == item['sha256']
    doc, binary = read_glb(runtime)
    assert doc.get('asset') == item['assetMetadataPreserved']
    assert doc['asset']['generator'] == 'Tripo' and len(doc.get('images', [])) == 3
    models.append({'path': item['runtime'], 'sha256': sha(runtime), 'bytes': len(runtime),
        'assetMetadataPreserved': doc['asset'], 'sourceAndOriginalExactBytes': True,
        'requiredAttributionRetained': True, 'modelMetadataCleaningRequested': False,
        'embeddedImageCount': len(doc['images'])})
    for index, image in enumerate(doc['images']):
        view = doc['bufferViews'][image['bufferView']]
        start = view.get('byteOffset', 0)
        raw = binary[start:start + view['byteLength']]
        assert sha(raw) == item['images'][index]['sha256']
        inspect_image(raw, item['runtime'] + '#image=' + str(index))
        assert images[-1]['dimensions'] == [4096, 4096]

coaster_path = ROOT / 'assets/world-v1/rides/coaster.glb'
raw = preserve(coaster_path)
doc, binary = read_glb(raw)
assert len(doc.get('images', [])) == 12
models.append({'path': coaster_path.relative_to(ROOT).as_posix(), 'sha256': sha(raw),
    'bytes': len(raw), 'assetMetadataPreserved': doc.get('asset'),
    'embeddedImageCount': len(doc['images']), 'nativeBlenderMetadataUntouched': True})
for index, image in enumerate(doc['images']):
    assert 'bufferView' in image, 'This revision expects original embedded texture bytes'
    view = doc['bufferViews'][image['bufferView']]
    start = view.get('byteOffset', 0)
    inspect_image(binary[start:start + view['byteLength']], coaster_path.relative_to(ROOT).as_posix() + '#image=' + str(index))

photo_dir = ROOT / 'assets/production/world-v1/user-photo'
previews = sorted(photo_dir.glob('*.png'))
assert len(previews) == 8
screenshots = [ROOT / 'output/playwright/world-v1-user-photo' / ('game-' + phase + '.png') for phase in ('day', 'night')]
for path in previews + screenshots:
    inspect_image(preserve(path), path.relative_to(ROOT).as_posix())

readmes = [photo_dir / 'README.md']
readmes += sorted((ROOT / 'assets/production/world-v1/common/coaster-motion-r2').rglob('README*.md'))
for path in readmes:
    raw = preserve(path)
    response = request('/inspect', {'name': 'input.md', 'file': base64.b64encode(raw).decode('ascii')})
    service_requests += 1
    assert response.get('ok')
    report = response.get('report', {})
    needs_review = bool(report.get('has_ai_metadata') or report.get('has_c2pa') or report.get('suspicious_total') or report.get('findings'))
    texts.append({'path': path.relative_to(ROOT).as_posix(), 'sha256': sha(raw), 'inspection': response,
                  'modified': False, 'needsReview': needs_review})
    if needs_review:
        findings.append(path.relative_to(ROOT).as_posix())

assert len(images) == 28
assert all(sha(path.read_bytes()) == digest for path, digest in protected.items())
report = {'schemaVersion': 1, 'auditedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'passed': not findings, 'scope': 'Read-only inspection of 6 original 4K maps in the two user GLBs, 12 embedded coaster maps, 8 CPU photo previews, 2 selected game screenshots, and the explicitly selected new README files only.',
    'summary': '未发现需清理的确认 AI 专属字段；保留 Tripo 生成器、素材来源及普通 Blender 元数据。' if not findings else '检测结果需要复核；所有原始来源和模型字节仍保留。',
    'service': health, 'capabilities': capabilities, 'models': models, 'images': images, 'texts': texts,
    'counts': {'images': len(images), 'modelEmbeddedImages': 18, 'cpuPreviews': 8, 'gameScreenshots': 2,
               'readmes': len(texts), 'newServiceRequests': service_requests, 'uniqueImages': len(checked_by_sha)},
    'coasterRevisionReadmePresent': len(readmes) > 1, 'findingsRequiringReview': findings,
    'preservation': {'allSelectedBytesUnchanged': True, 'originalSourceRuntimeUserGlbExactMatch': True,
        'requiredTripoAttributionRetained': True, 'cleanRequests': 0, 'filesModified': 0,
        'pixelsReencoded': 0, 'pixelRemovalRequested': False,
        'requestedCleaningPolicyIfEverNeeded': {'keep_non_ai_metadata': True, 'strip_all_metadata': False}},
    'limitations': ['C2patool is unavailable; ExifTool and available container checks do not constitute complete C2PA validation.',
        'This metadata-only audit makes no claim about invisible pixel watermarks, secret-key schemes, model authorship, or human authorship.',
        'The GLB container is checked structurally and by preserved asset fields and exact bytes; supported embedded images are inspected separately through the local service. No GLB cleaner was invoked.']}
OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'passed': report['passed'], 'counts': report['counts'], 'findings': findings, 'filesModified': 0}))
if findings:
    raise SystemExit(1)
