"""Build only new seven-region world-v1 source and runtime derivatives, CPU only.

First run tools/sample-world-v1-region-ground.mjs with the verified local Node.
Blender --background --factory-startup --python this_file -- sky forest ...
"""
from pathlib import Path
import sys,json,hashlib
BASE=Path(__file__).resolve().parents[1];sys.path.insert(0,str(BASE/'tools'))
from world_v1_region_kit import RegionKit
from world_v1_region_wild import build_wild
from world_v1_region_civil import build_civil
ids=sys.argv[sys.argv.index('--')+1:]if'--'in sys.argv else['sky','forest','underground','ocean','academy','ancient','anime']
for id in ids:
    if id not in ['sky','forest','underground','ocean','academy','ancient','anime']:raise ValueError('Unknown region '+id)
    k=RegionKit(id)
    if id in ['sky','forest','underground','anime']:build_wild(k)
    else:build_civil(k)
    k.finish()
