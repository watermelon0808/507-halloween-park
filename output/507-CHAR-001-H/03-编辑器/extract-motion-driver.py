"""Extract existing project animation curves with their transform hierarchy and no renderable assets."""
import hashlib
import json
import struct
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[3]
SOURCE = PROJECT / 'assets/world-v1/day-visitor/action-reference-03.glb'
DESTINATION = Path(__file__).with_name('character-motion-driver.glb')
CLIPS = {'idle', 'walk', 'run', 'jump', 'wave', 'broom', 'sit', 'cast'}

data = SOURCE.read_bytes()
magic, version, _ = struct.unpack_from('<4sII', data)
assert magic == b'glTF' and version == 2
json_length, json_type = struct.unpack_from('<I4s', data, 12)
assert json_type == b'JSON'
source = json.loads(data[20:20 + json_length])
bin_length, bin_type = struct.unpack_from('<I4s', data, 20 + json_length)
assert bin_type == b'BIN\0'
binary = data[28 + json_length:28 + json_length + bin_length]

nodes = source['nodes']
indices = [i for i, node in enumerate(nodes)
           if 'mesh' not in node and node['name'] != 'VisitorBroomMotion'
           and not node['name'].startswith(('Knu_', 'ElbowSupport', 'WristSupport'))]
node_map = {index: new for new, index in enumerate(indices)}
reduced_nodes = []
for index in indices:
    node = {key: value for key, value in nodes[index].items() if key != 'children'}
    children = [node_map[child] for child in nodes[index].get('children', []) if child in node_map]
    if children:
        node['children'] = children
    reduced_nodes.append(node)

views = []
view_map = {}
accessors = []
accessor_map = {}
out_binary = bytearray()


def add_accessor(index):
    if index in accessor_map:
        return accessor_map[index]
    accessor = dict(source['accessors'][index])
    original_view = accessor['bufferView']
    if original_view not in view_map:
        view = dict(source['bufferViews'][original_view])
        original_offset = view.get('byteOffset', 0)
        view['byteOffset'] = len(out_binary)
        out_binary.extend(binary[original_offset:original_offset + view['byteLength']])
        out_binary.extend(bytes((-len(out_binary)) % 4))
        view_map[original_view] = len(views)
        views.append(view)
    accessor['bufferView'] = view_map[original_view]
    accessor_map[index] = len(accessors)
    accessors.append(accessor)
    return accessor_map[index]


animations = []
for original in source['animations']:
    if original['name'] not in CLIPS:
        continue
    channels = []
    samplers = []
    sampler_map = {}
    for channel in original['channels']:
        target = channel['target']
        if target['node'] not in node_map:
            continue
        index = channel['sampler']
        if index not in sampler_map:
            sampler = dict(original['samplers'][index])
            sampler['input'] = add_accessor(sampler['input'])
            sampler['output'] = add_accessor(sampler['output'])
            sampler_map[index] = len(samplers)
            samplers.append(sampler)
        channels.append({'sampler': sampler_map[index], 'target': {'node': node_map[target['node']], 'path': target['path']}})
    animations.append({'name': original['name'], 'samplers': samplers, 'channels': channels})
assert {value['name'] for value in animations} == CLIPS
document = {
    'asset': {'version': '2.0', 'generator': 'Twilight Park review · transform extraction',
              'extras': {'source': SOURCE.relative_to(PROJECT).as_posix(), 'sourceSHA256': hashlib.sha256(data).hexdigest()}},
    'scene': 0, 'scenes': [{'nodes': [node_map[i] for i in source['scenes'][0]['nodes'] if i in node_map]}],
    'nodes': reduced_nodes, 'animations': animations, 'accessors': accessors, 'bufferViews': views,
    'buffers': [{'byteLength': len(out_binary)}]
}
out_json = json.dumps(document, separators=(',', ':')).encode('utf-8')
out_json += b' ' * ((-len(out_json)) % 4)
total = 28 + len(out_json) + len(out_binary)
DESTINATION.write_bytes(struct.pack('<4sII', b'glTF', 2, total)
                        + struct.pack('<I4s', len(out_json), b'JSON') + out_json
                        + struct.pack('<I4s', len(out_binary), b'BIN\0') + out_binary)
print(DESTINATION, total, {a['name']: len(a['channels']) for a in animations})
