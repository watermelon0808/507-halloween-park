"""Extract exact embedded selected GLB textures without changing source/runtime."""
from pathlib import Path
import json, hashlib, re, struct, sys

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'assets/production/world-v1/cast-detail-g'

def sha(b):
    return hashlib.sha256(b).hexdigest()

for name in sys.argv[1:]:
    directory = BASE / name
    layout = json.loads((directory / 'layout.json').read_text(encoding='utf8'))
    raw = (ROOT / layout['runtime']).read_bytes()
    assert sha(raw) == layout['runtimeSha256']
    assert raw[:4] == b'glTF'
    chunks, offset = {}, 12
    while offset < len(raw):
        size, kind = struct.unpack_from('<II', raw, offset)
        chunks[kind] = raw[offset + 8:offset + 8 + size]
        offset += 8 + size
    document = json.loads(chunks[0x4e4f534a])
    binary = chunks[0x004e4942]
    target = directory / 'runtime-pbr'
    target.mkdir(exist_ok=True)
    records = []
    for i, image in enumerate(document.get('images', [])):
        assert 'bufferView' in image, 'Selected runtime must be self-contained'
        view = document['bufferViews'][image['bufferView']]
        assert view.get('buffer', 0) == 0
        start = view.get('byteOffset', 0)
        pixels = binary[start:start + view['byteLength']]
        suffix = {'image/png': '.png', 'image/jpeg': '.jpg'}[image['mimeType']]
        label = re.sub(r'[^A-Za-z0-9_.-]', '_', image.get('name', 'texture'))
        path = target / (str(i).zfill(3) + '-' + label + suffix)
        if path.exists():
            assert path.read_bytes() == pixels, 'Never replace an earlier texture with different bytes'
        else:
            path.write_bytes(pixels)
        roles = []
        def visit(value, prefix=''):
            if isinstance(value, dict):
                for key, field in value.items():
                    at = prefix + '.' + key if prefix else key
                    if key.endswith('Texture') and isinstance(field, dict) and 'index' in field:
                        tex = document['textures'][field['index']]
                        if tex.get('source') == i:
                            roles.append(at)
                    visit(field, at)
            elif isinstance(value, list):
                for k, field in enumerate(value):
                    visit(field, prefix + '[' + str(k) + ']')
        for material in document.get('materials', []):
            visit(material, material.get('name', 'material'))
        records.append({'imageIndex': i, 'path': path.relative_to(ROOT).as_posix(),
                        'sha256': sha(pixels), 'bytes': len(pixels), 'mimeType': image['mimeType'],
                        'materialSlots': sorted(set(roles)), 'exactEmbeddedBytes': True})
    report = {'scope': 'Lossless copies of actual selected GLB embedded images. No new texture authoring is claimed.',
              'runtime': layout['runtime'], 'runtimeSha256': sha(raw),
              'sourceSha256': layout['sourceSha256'], 'imageCount': len(records), 'images': records}
    (directory / 'runtime-pbr-manifest.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps({'batch': name, 'images': len(records), 'bytes': sum(r['bytes'] for r in records)}))
