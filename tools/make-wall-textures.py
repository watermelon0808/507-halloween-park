"""Tileable dressed-limestone set for the park wall.

Generates albedo / roughness / normal at 1024², laying courses of dressed stone
with staggered joints, per-block tint, mortar shadow, fine grain and a slow
grime gradient. Everything is built on a periodic block grid so the texture
tiles seamlessly at 2 m.

Run: python tools/make-wall-textures.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets/world-v1/main-park-wall/textures'
OUT.mkdir(parents=True, exist_ok=True)

SIZE = 1024
TILE_M = 2.0
COURSES = 4          # blocks per 2 m vertically
BLOCKS = 4           # nominal blocks per 2 m horizontally
rng = np.random.default_rng(507)

yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
u = xx / SIZE
v = yy / SIZE

# Staggered courses: every other course is offset by half a block.
course = np.floor(v * COURSES).astype(np.int32)
offset = (course % 2) * 0.5
block_f = (u + offset) * BLOCKS
block = np.floor(block_f).astype(np.int32)
inside_u = block_f - block
inside_v = v * COURSES - course

# Joint width in block units (dressed stone: tight 6 mm joint at 2 m tile).
joint_u = 0.055 * (TILE_M / BLOCKS) / (TILE_M / BLOCKS)  # normalised
joint_v = 0.05
edge = np.minimum.reduce([inside_u, 1 - inside_u, inside_v, 1 - inside_v])
mortar = np.clip((0.05 - edge) / 0.05, 0, 1)

# Per-block tint from a periodic hash so the tile repeats exactly.
def hash2(a, b):
    h = (a.astype(np.int64) * 374761393 + b.astype(np.int64) * 668265263) & 0xFFFFFFFF
    h = (h ^ (h >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0

tint = hash2(block % BLOCKS, course % COURSES)
base = 0.60 + tint * 0.11

# Fine grain: two octaves of tiling noise built from hashed cells.
def value_noise(cells):
    cx = np.floor(u * cells).astype(np.int32) % cells
    cy = np.floor(v * cells).astype(np.int32) % cells
    h = hash2(cx, cy)
    # bilinear smoothing toward cell centres
    fx = u * cells - np.floor(u * cells)
    fy = v * cells - np.floor(v * cells)
    sx = fx * fx * (3 - 2 * fx)
    sy = fy * fy * (3 - 2 * fy)
    h00 = hash2(cx, cy)
    h10 = hash2((cx + 1) % cells, cy)
    h01 = hash2(cx, (cy + 1) % cells)
    h11 = hash2((cx + 1) % cells, (cy + 1) % cells)
    return (h00 * (1 - sx) * (1 - sy) + h10 * sx * (1 - sy) + h01 * (1 - sx) * sy + h11 * sx * sy)

grain = value_noise(96) * 0.55 + value_noise(32) * 0.45
grime = np.clip(1.0 - v * 0.10, 0.90, 1.0)          # almost flat: the tile repeats
weather = value_noise(8) * 0.12

albedo = (base * (0.86 + grain * 0.26) * grime).astype(np.float32)
albedo = albedo * (1 - mortar * 0.62)                 # mortar reads darker
albedo = np.clip(albedo - weather * 0.06, 0.05, 1)

# Warm limestone colour: slightly warmer in red, cooler in blue.
rgb = np.dstack([
    np.clip(albedo * 1.03, 0, 1),
    np.clip(albedo * 0.975, 0, 1),
    np.clip(albedo * 0.895, 0, 1),
])

rough = np.clip(0.72 + grain * 0.16 + mortar * 0.06, 0.55, 0.95)

# Height for the normal map: blocks stand proud of the joints, plus grain.
height = (1 - mortar) * 0.8 + grain * 0.2 - 0.2
gy, gx = np.gradient(height * 6.0)
strength = 1.15
nx = -gx * strength
ny = -gy * strength
nz = np.ones_like(nx)
length = np.sqrt(nx * nx + ny * ny + nz * nz)
normal = np.dstack([nx / length, ny / length, nz / length])
normal = (normal * 0.5 + 0.5)

Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(OUT / 'wall-stone-albedo.png')
Image.fromarray((rough * 255).astype(np.uint8), mode='L').save(OUT / 'wall-stone-roughness.png')
Image.fromarray((np.clip(normal, 0, 1) * 255).astype(np.uint8)).save(OUT / 'wall-stone-normal.png')

record = {
    'tool': 'tools/make-wall-textures.py',
    'tileMeters': TILE_M,
    'size': SIZE,
    'courses': COURSES,
    'blocksAcross': BLOCKS,
    'files': {
        'albedo': 'wall-stone-albedo.png',
        'roughness': 'wall-stone-roughness.png',
        'normal': 'wall-stone-normal.png',
    },
    'albedoRange': [float(rgb.min()), float(rgb.max())],
    'roughnessRange': [float(rough.min()), float(rough.max())],
}
(OUT / 'wall-stone.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf-8')
print('WROTE', OUT, json.dumps(record['albedoRange']), json.dumps(record['roughnessRange']))
