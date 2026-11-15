"""In-memory guard verification; writes one report, never a package or GLB."""
from pathlib import Path
import ast
import datetime
import hashlib
import io
import json
import runpy
import struct
import sys
import zlib

import PIL
from PIL import Image, features

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'tools/package-player-art-k.py'
OUTPUT = ROOT / 'output/player-art-packaging-guards-verification.json'
if OUTPUT.exists():
    raise FileExistsError('Preserve the previous verification report')
source = SOURCE.read_text(encoding='utf-8')
compile(source, str(SOURCE), 'exec')
namespace = runpy.run_path(str(SOURCE))
convert = namespace['lossless_webp']
cases = []

for mode in ['RGB', 'RGBA']:
    image = Image.new(mode, (4, 3))
    rgb = [((i * 17) % 256, (i * 39) % 256, (i * 73) % 256) for i in range(12)]
    values = [color + ((0, 127, 255)[i % 3],) for i, color in enumerate(rgb)] if mode == 'RGBA' else rgb
    image.putdata(values)
    if mode == 'RGBA':
        assert any(color[3] == 0 and any(color[:3]) for color in values)
    encoded = io.BytesIO()
    image.save(encoded, format='PNG')
    candidate, detail = convert(encoded.getvalue())
    with Image.open(io.BytesIO(candidate)) as decoded:
        assert decoded.convert('RGBA').tobytes() == image.convert('RGBA').tobytes()
    assert detail['decodedPixelBytesEqual']
    cases.append({'case': mode + '8-PNG', 'accepted': True, 'decodedRgbaByteExact': True,
                  'transparentHiddenRgbCovered': mode == 'RGBA'})


def reject(name, data, expected_message):
    try:
        convert(data)
    except ValueError as error:
        assert expected_message in str(error), (name, str(error))
        cases.append({'case': name, 'rejected': True, 'reason': str(error)})
    else:
        raise AssertionError(name + ' unexpectedly accepted')


def png_chunk(kind, payload):
    return (struct.pack('>I', len(payload)) + kind + payload
            + struct.pack('>I', zlib.crc32(kind + payload) & 0xffffffff))


# Valid 16-bit truecolor PNG. Checking mode alone would miss its precision:
# Pillow reports RGB, so rejection must inspect the original IHDR bit depth.
header = struct.pack('>IIBBBBB', 2, 2, 16, 2, 0, 0, 0)
rows = b''.join(b'\0' + b''.join(struct.pack('>HHH', 1000 + i * 1111, 32000 + i, 65000 - i)
                              for i in range(2)) for _ in range(2))
rgb16 = (b'\x89PNG\r\n\x1a\n' + png_chunk(b'IHDR', header)
         + png_chunk(b'IDAT', zlib.compress(rows)) + png_chunk(b'IEND', b''))
with Image.open(io.BytesIO(rgb16)) as probe:
    assert probe.mode == 'RGB'
assert rgb16[24] == 16
reject('RGB16-PNG-exposed-as-RGB', rgb16, '8-bit PNG')

for mode in ['L', 'P', 'I;16']:
    encoded = io.BytesIO()
    Image.new(mode, (2, 2)).save(encoded, format='PNG')
    reject(mode + '-PNG', encoded.getvalue(), '8-bit RGB/RGBA')

animated = io.BytesIO()
Image.new('RGBA', (2, 2), (255, 0, 0, 255)).save(
    animated, format='PNG', save_all=True,
    append_images=[Image.new('RGBA', (2, 2), (0, 255, 0, 255))], duration=100, loop=0)
reject('two-frame-APNG', animated.getvalue(), 'single-frame')

# Execute the actual allocation branch with tiny pre-encoded byte fixtures.
# This checks the shipping code, without loading the DLL or creating a GLB.
tree = ast.parse(source)
matches = [node for node in ast.walk(tree) if isinstance(node, ast.If)
           and ast.unparse(node.test) == 'encoded and len(encoded) + 80 < len(raw)']
assert len(matches) == 1, 'Expected the actual compressed-view allocation branch'
program = compile(ast.Module(body=matches, type_ignores=[]), str(SOURCE), 'exec')
state = {'virtual': 0, 'encoded': b'c' * 20, 'raw': b'i' * 602,
         'store': lambda payload: 0, 'view': {'byteLength': 602}, 'stride': 2,
         'count': 301, 'mode': 'INDICES', 'compressed_checks': [], 'index': 0, 'sha': namespace['sha']}
exec(program, state)
first = dict(state['view'])
assert first['byteOffset'] == 0 and first['byteLength'] == 602 and state['virtual'] == 602
state.update(raw=b'f' * 120, view={'byteLength': 120}, stride=4, count=30, mode='ATTRIBUTES', index=1)
exec(program, state)
second = dict(state['view'])
assert second['byteOffset'] == 604 and second['byteLength'] == 120 and state['virtual'] == 724
assert first['byteOffset'] + first['byteLength'] <= second['byteOffset']
assert second['byteOffset'] % 4 == 0

report = {
    'checkedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'source': SOURCE.relative_to(ROOT).as_posix(),
    'sourceSha256': hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
    'verificationTool': Path(__file__).relative_to(ROOT).as_posix(),
    'verificationToolSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    'runtime': {'python': sys.executable, 'pythonVersion': sys.version,
                'pillowVersion': PIL.__version__, 'libwebpVersion': features.version('webp')},
    'syntaxPassed': True, 'imageCases': cases,
    'virtualAllocation': {'executesActualSourceAstBranch': True, 'oddUint16IndexCount': 301,
                          'firstByteOffset': first['byteOffset'], 'firstByteLength': first['byteLength'],
                          'firstEnd': 602, 'floatByteOffset': second['byteOffset'],
                          'floatByteLength': second['byteLength'], 'finalVirtualBytes': state['virtual'],
                          'aligned': True, 'nonOverlapping': True, 'viewLengthsPreserved': True},
    'allAssertionsPassed': True,
    'scope': 'In-memory image fixtures and actual allocation source branch only. '
             'Only this verification JSON is written; no package, GLB or asset is created or changed.',
}
with OUTPUT.open('x', encoding='utf-8') as stream:
    json.dump(report, stream, ensure_ascii=False, indent=2)
    stream.write('\n')
print(json.dumps({'report': OUTPUT.relative_to(ROOT).as_posix(),
                  'sha256': hashlib.sha256(OUTPUT.read_bytes()).hexdigest(),
                  'sourceSha256': report['sourceSha256'],
                  'verificationToolSha256': report['verificationToolSha256'],
                  'imageCaseCount': len(cases), 'allAssertionsPassed': True}, ensure_ascii=False))
