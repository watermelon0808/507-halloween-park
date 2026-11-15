"""Create a separate lossless player-art delivery copy; never rewrites a master."""
from pathlib import Path
import argparse
import base64
import ctypes
import hashlib
import io
import json
import os
import struct

from PIL import Image, features

ROOT = Path(__file__).resolve().parents[1]
LIB = Path('C:/Program Files/Blender Foundation/Blender 5.2/5.2/scripts/addons_core/io_scene_gltf2/bf_intern_meshopt_bridge.dll')
COMPONENT_BYTES = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4, 'MAT3': 9, 'MAT4': 16}
sha = lambda data: hashlib.sha256(data).hexdigest()


def inside(value, prefix):
    file = (ROOT / value).resolve()
    if not file.is_relative_to((ROOT / prefix).resolve()):
        raise ValueError('Path outside the player-art workspace')
    return file


def parse_glb(data):
    if len(data) < 28 or struct.unpack_from('<III', data) != (0x46546C67, 2, len(data)):
        raise ValueError('Expected actual GLB bytes, not a pointer or partial export')
    size, kind = struct.unpack_from('<II', data, 12)
    if kind != 0x4E4F534A:
        raise ValueError('Expected GLB JSON chunk')
    document = json.loads(data[20:20 + size])
    bin_size, kind = struct.unpack_from('<II', data, 20 + size)
    if kind != 0x004E4942 or 28 + size + bin_size != len(data):
        raise ValueError('Expected one complete GLB BIN chunk')
    if len(document['buffers']) != 1 or document['buffers'][0].get('uri'):
        raise ValueError('Expected one embedded source buffer')
    if 'EXT_meshopt_compression' in document.get('extensionsUsed', []):
        raise ValueError('Use the uncompressed authored source')
    return document, data[28 + size:]


def lossless_webp(raw):
    with Image.open(io.BytesIO(raw)) as original:
        if getattr(original, 'is_animated', False) or getattr(original, 'n_frames', 1) != 1:
            raise ValueError('Expected a single-frame source image')
        if original.mode not in ['RGB', 'RGBA']:
            raise ValueError('Expected an 8-bit RGB/RGBA source image')
        if original.format == 'PNG' and (len(raw) < 33 or raw[12:16] != b'IHDR' or raw[24] != 8):
            # Pillow may expose a 16-bit-per-channel PNG as mode RGB/RGBA;
            # inspect IHDR before convert() could silently discard precision.
            raise ValueError('Expected an 8-bit PNG source image')
        if original.width * original.height > 32 * 1024 * 1024:
            raise ValueError('Unexpected texture dimensions')
        pixels = original.convert('RGBA')
        options = {'lossless': True, 'quality': 100, 'method': 5, 'exact': True}
        # EXT_texture_webp discourages ICCP/EXIF; preserve source metadata in
        # glTF provenance instead of embedding it in the delivery WebP.
        def binary_metadata(name, value, mime='application/octet-stream'):
            return {'name': name, 'mimeType': mime, 'bytes': len(value),
                    'sha256': sha(value), 'base64': base64.b64encode(value).decode('ascii')}

        text_metadata = {key: value for key, value in original.info.items() if isinstance(value, str)}
        byte_metadata = [binary_metadata(key, bytes(value),
                                        'application/vnd.iccprofile' if key == 'icc_profile' else 'application/octet-stream')
                         for key, value in original.info.items() if isinstance(value, (bytes, bytearray))]
        other_metadata = {key: value for key, value in original.info.items()
                          if not isinstance(value, (str, bytes, bytearray))}
        ancillary = []
        if raw.startswith(b'\x89PNG\r\n\x1a\n'):
            offset = 8
            while offset < len(raw):
                length = struct.unpack_from('>I', raw, offset)[0]
                kind = raw[offset + 4:offset + 8]
                end = offset + 12 + length
                if end > len(raw) or len(kind) != 4:
                    raise ValueError('Truncated source PNG metadata')
                if kind[0] & 32:
                    # Include original length/type/payload/CRC, retaining exact
                    # gamma, chromaticity, DPI, EXIF, ICC and text chunk bytes.
                    ancillary.append(binary_metadata(kind.decode('ascii'), raw[offset:end]))
                offset = end
        source_metadata = {'sourceFormat': original.format, 'textFields': text_metadata,
                           'byteFields': byte_metadata, 'otherFields': other_metadata,
                           'pngAncillaryChunks': ancillary}
        encoded = io.BytesIO()
        pixels.info.clear()  # Metadata is preserved above, never in WebP chunks.
        pixels.save(encoded, format='WEBP', **options)
        candidate = encoded.getvalue()
        with Image.open(io.BytesIO(candidate)) as decoded:
            if decoded.size != pixels.size or decoded.convert('RGBA').tobytes() != pixels.tobytes():
                raise ValueError('WebP changed decoded texture pixels')
        return candidate, {'width': pixels.width, 'height': pixels.height,
                           'rgbaSha256': sha(pixels.tobytes()), 'decodedPixelBytesEqual': True,
                           'sourceTextMetadata': text_metadata,
                           'sourceByteMetadata': byte_metadata,
                           'sourceImageMetadata': source_metadata,
                           'colorManagementInNativeRendererStillPending': True}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input', required=True)
    parser.add_argument('--output-dir', required=True)
    args = parser.parse_args()
    source = inside(args.input, 'assets/production/player-harry-nimbus-k')
    output = inside(args.output_dir, 'assets/park/player-harry-nimbus-k')
    if source.suffix.lower() != '.glb' or source.is_symlink() or not source.is_file():
        raise ValueError('Expected an explicit authored GLB')
    if output.exists():
        raise FileExistsError('Preserve the previous delivery; choose a new output directory')
    if not features.check('webp'):
        raise RuntimeError('Use the existing verified Pillow runtime with WebP support')
    data = source.read_bytes()
    source_sha = sha(data)
    document, binary = parse_glb(data)
    source_document = json.loads(json.dumps(document))
    used_views = {}
    indices = set()
    for mesh in document.get('meshes', []):
        for primitive in mesh['primitives']:
            if 'indices' in primitive:
                indices.add(document['accessors'][primitive['indices']]['bufferView'])
    for accessor in document.get('accessors', []):
        if 'bufferView' in accessor:
            used_views.setdefault(accessor['bufferView'], []).append(accessor)
    def raw_view(index):
        view = source_document['bufferViews'][index]
        if view.get('buffer', 0) != 0:
            raise ValueError('Unexpected source buffer')
        start = view.get('byteOffset', 0)
        raw = binary[start:start + view['byteLength']]
        if len(raw) != view['byteLength']:
            raise ValueError('Truncated source view')
        return raw

    image_views, replacements, image_checks, converted = set(), {}, [], set()
    for index, image in enumerate(document.get('images', [])):
        if 'bufferView' not in image or image.get('mimeType') not in ['image/png', 'image/jpeg']:
            raise ValueError('Expected embedded PNG/JPEG source images')
        view_index = image['bufferView']
        if view_index in used_views:
            raise ValueError('Image buffer view is also geometry')
        image_views.add(view_index)
        raw = raw_view(view_index)
        candidate, detail = lossless_webp(raw)
        chosen = candidate if len(candidate) < len(raw) else raw
        if view_index in replacements and replacements[view_index] != chosen:
            raise ValueError('Conflicting shared image view')
        replacements[view_index] = chosen
        if chosen is candidate:
            image['mimeType'] = 'image/webp'
            converted.add(index)
            # Ordinary source metadata remains explicit and byte-verifiable;
            # the unmodified source PNG/GLB is retained as the editable master.
            extras = image.setdefault('extras', {})
            if 'sourceImageMetadata' in extras:
                raise ValueError('Preserve existing image metadata provenance')
            extras['sourceImageMetadata'] = detail['sourceImageMetadata']
        image_checks.append({'image': index, 'view': view_index, 'sourceEncodedSha256': sha(raw),
                             'sourceBytes': len(raw), 'bytes': len(chosen), 'encodedSha256': sha(chosen),
                             'webpSelected': index in converted, **detail})
    for texture in document.get('textures', []):
        if texture.get('source') in converted:
            texture.setdefault('extensions', {})['EXT_texture_webp'] = {'source': texture.pop('source')}

    dll_dirs = [os.add_dll_directory(str(LIB.parents[4])),
                os.add_dll_directory(str(LIB.parents[4] / 'blender.shared')),
                os.add_dll_directory(str(LIB.parents[4] / 'blender.crt'))]
    library = ctypes.CDLL(str(LIB))
    library.encodeVertexVersion.argtypes = [ctypes.c_int]
    library.encodeVertexVersion(0)
    for name in ['encodeVertexBufferBound', 'encodeIndexSequenceBound']:
        function = getattr(library, name)
        function.argtypes = [ctypes.c_size_t, ctypes.c_size_t]
        function.restype = ctypes.c_size_t
    library.encodeVertexBuffer.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_size_t]
    library.encodeIndexSequence.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_size_t]
    library.encodeVertexBuffer.restype = library.encodeIndexSequence.restype = ctypes.c_size_t
    chunks, virtual, compressed_checks, unchanged_checks = bytearray(), 0, [], []
    stored = {}
    def store(payload):
        digest = sha(payload)
        if digest not in stored:
            chunks.extend(b'\0' * (-len(chunks) % 4))
            stored[digest] = len(chunks)
            chunks.extend(payload)
        return stored[digest]
    for index, view in enumerate(document.get('bufferViews', [])):
        raw = raw_view(index)
        encoded, mode, stride, count = None, None, 0, 0
        accessors = used_views.get(index, [])
        if index not in image_views and accessors and not view.get('extensions') and not any('sparse' in a for a in accessors):
            if index in indices and len(accessors) == 1 and accessors[0]['componentType'] in [5123, 5125] and not accessors[0].get('byteOffset', 0):
                accessor = accessors[0]
                stride, count, mode = COMPONENT_BYTES[accessor['componentType']], accessor['count'], 'INDICES'
                if count * stride == len(raw):
                    values = struct.unpack('<' + ('H' if stride == 2 else 'I') * count, raw)
                    array = (ctypes.c_uint32 * count)(*values)
                    bound = library.encodeIndexSequenceBound(count, max(values, default=0) + 1)
                    destination = ctypes.create_string_buffer(bound)
                    written = library.encodeIndexSequence(destination, bound, array, count)
                    encoded = destination.raw[:written]
            else:
                first = accessors[0]
                stride = view.get('byteStride') or COMPONENT_BYTES[first['componentType']] * WIDTHS[first['type']]
                if stride % 4 == 0 and 0 < stride <= 256 and len(raw) % stride == 0:
                    count, mode = len(raw) // stride, 'ATTRIBUTES'
                    bound = library.encodeVertexBufferBound(count, stride)
                    destination, source_buffer = ctypes.create_string_buffer(bound), ctypes.create_string_buffer(raw)
                    written = library.encodeVertexBuffer(destination, bound, source_buffer, count, stride)
                    encoded = destination.raw[:written]
        if encoded and len(encoded) + 80 < len(raw):
            offset = store(encoded)
            virtual += -virtual % 4
            view.update(buffer=1, byteOffset=virtual)
            virtual += len(raw)
            view.setdefault('extensions', {})['EXT_meshopt_compression'] = {
                'buffer': 0, 'byteOffset': offset, 'byteLength': len(encoded),
                'byteStride': stride, 'count': count, 'mode': mode, 'filter': 'NONE'}
            compressed_checks.append({'view': index, 'bytes': len(raw), 'sha256': sha(raw),
                                      'encodedBytes': len(encoded), 'mode': mode})
        else:
            payload = replacements.get(index, raw)
            view.update(buffer=0, byteOffset=store(payload), byteLength=len(payload))
            if index not in image_views:
                unchanged_checks.append({'view': index, 'bytes': len(raw), 'sha256': sha(raw)})
    chunks.extend(b'\0' * (-len(chunks) % 4))
    document['buffers'] = [{'byteLength': len(chunks)}]
    extensions = ['EXT_texture_webp'] if converted else []
    if compressed_checks:
        document['buffers'].append({'byteLength': virtual, 'extensions': {'EXT_meshopt_compression': {'fallback': True}}})
        extensions.append('EXT_meshopt_compression')
    for key in ['extensionsUsed', 'extensionsRequired']:
        document[key] = list(dict.fromkeys(document.get(key, []) + extensions))
    for key in ['nodes', 'meshes', 'accessors', 'materials', 'samplers', 'scenes', 'scene', 'animations', 'skins', 'asset']:
        if source_document.get(key) != document.get(key):
            raise ValueError('Changed authored semantics: ' + key)
    json_data = json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    json_data += b' ' * (-len(json_data) % 4)
    result = (struct.pack('<III', 0x46546C67, 2, 28 + len(json_data) + len(chunks))
              + struct.pack('<II', len(json_data), 0x4E4F534A) + json_data
              + struct.pack('<II', len(chunks), 0x004E4942) + chunks)
    if sha(source.read_bytes()) != source_sha:
        raise ValueError('Authored source changed while packing')
    output.mkdir(parents=True)
    target = output / source.name
    with target.open('xb') as file:
        file.write(result)
    report = {'source': source.relative_to(ROOT).as_posix(), 'sourceSha256': source_sha, 'sourceBytes': len(data),
              'file': target.relative_to(ROOT).as_posix(), 'sha256': sha(result), 'bytes': len(result),
              'compressedViews': compressed_checks, 'unchangedViews': unchanged_checks, 'images': image_checks,
              'sourceUnchanged': True, 'resampled': False, 'quantized': False,
              'authoredHierarchyMaterialsSkinWeightsAndAnimationUnchanged': True,
              'nativeAppearanceAccepted': False, 'independentGeometryDecodePending': True,
              'scope': 'Separate lossless encoded delivery candidate; no world, loader or public pointer changed.'}
    with (output / 'delivery-report.json').open('x', encoding='utf-8') as file:
        json.dump(report, file, ensure_ascii=False, indent=2)
        file.write('\n')
    print(json.dumps({key: report[key] for key in ['file', 'sourceBytes', 'bytes', 'sourceUnchanged', 'nativeAppearanceAccepted']}))


if __name__ == '__main__':
    main()
