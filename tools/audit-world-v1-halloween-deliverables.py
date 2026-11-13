"""Inspect only the selected Halloween revision deliverables; never rewrite media."""
from pathlib import Path
import argparse, base64, datetime, hashlib, io, json, os, struct, urllib.request
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--packs', nargs='*', default=['festival', 'icons'])
parser.add_argument('--images', nargs='*', default=[])
parser.add_argument('--output', default='output/world-v1-halloween-metadata-verification.json')
args = parser.parse_args()
sha = lambda b: hashlib.sha256(b).hexdigest()
headers = {'Content-Type': 'application/json'}
if os.environ.get('WATERMARKS_SERVER_API_KEY'):
    headers['Authorization'] = 'Bearer ' + os.environ['WATERMARKS_SERVER_API_KEY']

def request(route, payload=None):
    req = urllib.request.Request('http://127.0.0.1:8765' + route, headers=headers,
        data=None if payload is None else json.dumps(payload).encode())
    return json.load(urllib.request.urlopen(req, timeout=120))

health, capabilities = request('/health'), request('/capabilities')
assert health.get('ok')
known = {}
for name in dict.fromkeys(['output/world-v1-image-inspection-cache.json', 'output/world-v1-r4-deliverable-metadata-verification.json',
             'output/world-v1-halloween-metadata-verification.json', args.output]):
    p = ROOT / name
    if p.exists():
        for row in json.loads(p.read_text(encoding='utf-8-sig')).get('images', []):
            if row.get('sha256') and not row.get('needsReview'):
                known[row['sha256']] = (name, row)
images, protected, packs, findings = [], {}, [], []
requests = 0

def inspect(blob, label):
    global requests
    digest = sha(blob)
    im = Image.open(io.BytesIO(blob))
    row = {'path': label, 'sha256': digest, 'dimensions': list(im.size),
           'decodedPixelSHA256': sha(im.convert('RGBA').tobytes()), 'needsReview': False}
    if digest in known:
        reference, previous = known[digest]
        row.update(reusedExactSHA=True, previousAuditReference=reference)
        # Keep the actual service response when this report is refreshed; a
        # self-reference to an overwritten report is not inspection evidence.
        if previous.get('inspection'):
            row['inspection'] = previous['inspection']
        elif previous.get('previousAuditReference'):
            row['originalAuditReference'] = previous['previousAuditReference']
        for key in ['containerResolution', 'classification']:
            if key in previous:
                row[key] = previous[key]
    else:
        name = 'input.' + ('jpg' if im.format == 'JPEG' else im.format.lower())
        response = request('/inspect', {'name': name, 'file': base64.b64encode(blob).decode()})
        assert response.get('ok'), label
        requests += 1
        report = response.get('report', {})
        row.update(inspection=response, needsReview=bool(report.get('has_ai_metadata') or report.get('has_c2pa')))
        # A compressed pixel stream can contain coincidental byte words. Keep it
        # untouched unless the service identifies real provenance metadata.
        confidence = report.get('findings_confidence', [])
        if report.get('findings') and not confidence:
            row['needsReview'] = True
        elif confidence and any(c != 'likely_false_positive' for c in confidence):
            row['needsReview'] = True
        if row['needsReview'] and im.format == 'PNG' and confidence and all(c == 'likely_false_positive' for c in confidence):
            at, chunks, matches = 8, [], []
            while at < len(blob):
                length = struct.unpack_from('>I', blob, at)[0]
                kind, payload = blob[at+4:at+8].decode('ascii'), blob[at+8:at+8+length]
                chunks.append(kind)
                for marker in [b'cai:', b'c2ma', b'c2pa', b'jumb', b'Content Credentials']:
                    offset = payload.lower().find(marker.lower())
                    if offset >= 0:
                        matches.append({'marker': marker.decode(), 'chunk': kind, 'absoluteOffset': at+8+offset})
                at += length + 12
            if matches and all(m['chunk'] == 'IDAT' for m in matches) and set(chunks) <= {'IHDR', 'IDAT', 'IEND'}:
                row['needsReview'] = False
                row['containerResolution'] = {'classification': 'strict_likely_false_positive', 'chunkTypes': list(dict.fromkeys(chunks)),
                    'markerLocations': matches, 'reason': 'Only coincidental compressed IDAT bytes match; this PNG has no metadata/provenance chunks. Original bytes and pixels retained; unavailable c2patool remains a limitation.'}
        if not row['needsReview']:
            known[digest] = (args.output, row)
    images.append(row)
    if row['needsReview']:
        findings.append(label)

selected = set(ROOT / p for p in args.images)
for pack in args.packs:
    assert pack in ['festival', 'icons', 'seasonal'], 'Only authored dressing revision packages are allowed'
    source = ROOT / 'assets/production/world-v1' / pack
    assert source.is_dir(), str(source)
    selected.update(p for p in source.rglob('*') if 'history' not in p.parts and p.suffix.lower() in ['.png', '.jpg', '.jpeg', '.webp'])
    path = ROOT / 'assets/world-v1' / (pack + '.glb')
    raw = path.read_bytes()
    protected[path] = sha(raw)
    assert raw[:4] == b'glTF'
    doc, binary, at = None, b'', 12
    while at < len(raw):
        length, kind = struct.unpack_from('<II', raw, at)
        data = raw[at+8:at+8+length]
        if kind == 0x4E4F534A:
            doc = json.loads(data)
        elif kind == 0x004E4942:
            binary = data
        at += 8 + length
    assert doc is not None
    for index, image in enumerate(doc.get('images', [])):
        if 'bufferView' in image:
            view = doc['bufferViews'][image['bufferView']]
            offset = view.get('byteOffset', 0)
            inspect(binary[offset:offset+view['byteLength']], path.relative_to(ROOT).as_posix() + '#image=' + str(index))
        elif image.get('uri') and not image['uri'].startswith('data:'):
            selected.add(path.parent / image['uri'])
        else:
            raise AssertionError('Unexpected image encoding: ' + str(image))
    packs.append({'path': path.relative_to(ROOT).as_posix(), 'sha256': sha(raw),
                  'assetMetadataPreserved': doc.get('asset'), 'embeddedImages': len(doc.get('images', [])),
                  'nativeBlendMetadataUntouched': True})
for path in sorted(selected):
    assert path.is_relative_to(ROOT), str(path)
    raw = path.read_bytes()
    protected[path] = sha(raw)
    inspect(raw, path.relative_to(ROOT).as_posix())
assert all(sha(p.read_bytes()) == digest for p, digest in protected.items())
report = {'auditedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'passed': not findings,
    'scope': 'Only explicitly selected current Halloween package media and new screenshots; no old scene or reference edits.',
    'service': health, 'tools': capabilities.get('tools'), 'packs': packs, 'images': images,
    'newServiceRequests': requests, 'cleanRequests': 0, 'pixelsReencoded': 0, 'allSourceBytesUnchanged': True,
    'findings': findings, 'limitations': 'Read-only metadata inspection. Native Blender/exporter fields and credits preserved. No pixel-domain, secret-key or authorship claims; c2patool availability is recorded.'}
(ROOT / args.output).write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'passed': report['passed'], 'images': len(images), 'requests': requests, 'findings': findings}))
