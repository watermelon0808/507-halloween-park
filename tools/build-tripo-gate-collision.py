"""Derive game-space AABBs from the closed V03 Tripo gate's measured mesh cross-sections."""
import argparse
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils.bvhtree import BVHTree


LAYERS = (
    # Floor-to-head spans get the narrowest depth bins.
    (4.064, 6.06, .19, .135), (6.06, 9.52, .69, .29), (9.52, 11.82, .73, .36),
    # Near the crown the tighter 0.2–0.8 m stacking preserves the vault profile in flight.
    (11.82, 12.74, .92, .44), (12.74, 13.53, .92, .44), (13.53, 14.30, .92, .44),
    (14.30, 14.95, .96, .46), (14.95, 15.51, .96, .46), (15.51, 16.02, 1.03, .46),
    (16.02, 16.47, 1.03, .46), (16.47, 16.89, 1.12, .49), (16.89, 17.19, 1.12, .49),
    (17.19, 17.32, .89, .34), (17.32, 17.38, .89, .34), (17.38, 17.44, .89, .34),
    (17.44, 18.52, 1.16, .52),
    (18.52, 21.04, 1.28, .57), (21.04, 23.66, 1.31, .60), (23.66, 26.20, 1.35, .63),
    (26.20, 28.95, 1.47, .69), (28.95, 31.2, 1.47, .70), (31.2, 33.7, 1.47, .70),
    (33.7, 36.175, 1.46, .75),
)
WALK_RADIUS = .35
BODY = 1.8
MESH_PAD = .008


def load_module():
    file = Path(__file__).with_name("refine-main-park-tripo-gate.py")
    spec = importlib.util.spec_from_file_location("twilight_collision_geometry", file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class GateSection:
    def __init__(self, path):
        module = load_module()
        _, loaded = module.take_model(path)
        shell = [obj for obj in loaded if obj.get("tripo_processed") is True]
        if len(shell) != 1:
            raise ValueError("Expected exactly one Tripo V03 structure shell")
        vertices, triangles = module.model_triangles(shell)
        self.tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
        self.bounds = module.model_bounds(shell)
        self.triangles = len(triangles)
        self.stats = {"scans": 0, "adjustedScans": 0, "unpairedScans": 0}

    def scan(self, level, north):
        self.stats["scans"] += 1
        limit = self.bounds[1][0] + .5
        begin = self.bounds[0][0] - .5
        for index, jitter in enumerate((0.0, .0017, -.0034, .0061, -.0089)):
            x = begin
            open_at = None
            parts = []
            while x < limit:
                point, normal, _, _ = self.tree.ray_cast((x, north + jitter, level - jitter * .17),
                                                         (1, 0, 0), limit - x)
                if point is None:
                    break
                x = point.x + .000055
                if normal.x < -.0002 and open_at is None:
                    open_at = point.x
                elif normal.x > .0002 and open_at is not None:
                    if point.x - open_at > .003:
                        parts.append((open_at, point.x))
                    open_at = None
            if open_at is None:
                if index:
                    self.stats["adjustedScans"] += 1
                return parts
        self.stats["unpairedScans"] += 1
        return parts


def union_spans(spans, close_gap=0.0):
    merged = []
    for left, right in sorted(spans):
        if merged and left <= merged[-1][1] + close_gap:
            merged[-1] = (merged[-1][0], max(right, merged[-1][1]))
        else:
            merged.append((left, right))
    return merged


def cross_section(gate, south, north, bottom, top, fine):
    fractions = (.025, .19, .37, .58, .78, .965) if fine else (.045, .30, .55, .77, .965)
    height_fractions = (.015, .065, .19, .38, .59, .78, .967) if fine else (.028, .23, .50, .77, .968)
    return union_spans(
        [span for z in fractions for y in height_fractions
         for span in gate.scan(bottom + (top - bottom) * y, south + (north - south) * z)], close_gap=.068)


def can_combine(shapes, proposed, tolerance):
    return bool(proposed) and all(len(prior) == len(proposed) and all(
        left - outer_left <= tolerance and outer_right - right <= tolerance
        for (left, right), (outer_left, outer_right) in zip(prior, proposed)) for prior in shapes)


def approximate_slice(gate, bottom, top, depth_step, tolerance, fine):
    south, north = gate.bounds[0][1], gate.bounds[1][1]
    cells = math.ceil((north - south) / depth_step)
    grid = [south + (north - south) * index / cells for index in range(cells + 1)]
    shapes, sections = [], []
    first, geometry = grid[0], []
    for low, high in zip(grid, grid[1:]):
        sample = cross_section(gate, low, high, bottom, top, fine)
        if shapes:
            proposed = union_spans(e for shape in [geometry, sample] for e in shape)
            can_merge = high - first < (1.31 if fine else 3) and can_combine([*shapes, sample], proposed, tolerance)
            if not can_merge:
                if geometry:
                    sections.append((first, low, geometry))
                first, shapes, geometry = low, [], []
            else:
                geometry = proposed
        if not shapes:
            geometry = sample
        shapes.append(sample)
    if geometry:
        sections.append((first, grid[-1], geometry))
    return sections


def box_record(start, end, low, high, south, north):
    return (
        round(start - MESH_PAD, 4), round(end + MESH_PAD, 4), round(low, 4), round(high, 4),
        round(-north - MESH_PAD, 4), round(-south + MESH_PAD, 4),
    )


def build_colliders(gate):
    values = []
    for index, (lo, hi, step, tolerance) in enumerate(LAYERS):
        for nz0, nz1, spans in approximate_slice(gate, lo, hi, step, tolerance, index == 0):
            for x0, x1 in spans:
                if x1 - x0 < .024:
                    # Such isolated slivers are thinner than a texture bevel.
                    continue
                values.append(box_record(x0, x1, lo, hi, nz0, nz1))
    boxes = []
    for index, value in enumerate(values, start=1):
        bounds = dict(zip(("minX", "maxX", "minY", "maxY", "minZ", "maxZ"), value))
        boxes.append({"id": f"v5:tripo-gate-v03:{index:03d}", "gameBounds": bounds})
    return boxes


def subtract_spans(spans, expected):
    remains = []
    for x, z in spans:
        start = x
        for a, b in expected:
            if b <= start:
                continue
            if a >= z:
                break
            if start < a:
                remains.append((start, min(z, a)))
            start = max(start, b)
        if start < z:
            remains.append((start, z))
    return remains


def span_samples(interval):
    x, y = interval
    # Include the middle when a box connects two pieces of distant structure.
    return (x, (x + y) / 2, y)


def distance_to_model(gate, x, north, levels):
    return min(gate.tree.find_nearest((x, north, y))[3] for y in levels)


def distance_to_collision(x, z, levels, records):
    return min(
        math.sqrt(max(b["minX"] - x, x - b["maxX"], 0.0) ** 2 + max(b["minY"] - y, y - b["maxY"], 0.0) ** 2
                  + max(b["minZ"] - z, z - b["maxZ"], 0.0) ** 2)
        for y in levels for b in records)


def percent(data, q):
    return round(sorted(data)[math.floor(q * max(0, len(data) - 1))], 4) if data else 0


def precision(gate, boxes, walk=True):
    low, high = gate.bounds
    samples = 219 if walk else 170
    outside, gaps, exacts, broad = [], [], [], []
    records = [box["gameBounds"] for box in boxes]
    heights = [LAYERS[0][0] + h for h in (.089, .325, .633, .976, 1.292, 1.615, 1.743)]
    # Compare the entire player body envelope for the grounded pass.
    # The flying pass records independent representative heights across the whole façade.
    layers = [heights] if walk else [[h] for h in (7.22, 8.77, 10.32, 11.83, 12.5, 13.1, 13.9, 14.73, 15.22,
                15.83, 16.25, 16.7, 17.08, 17.37, 17.69, 19.27, 21.5, 23.17, 25.02, 28.7, 32.8, 35.1)]
    for levels in layers:
        for i in range(samples):
            n = low[1] - .025 + (high[1] - low[1] + .05) * ((i + .41) / samples)
            actual = union_spans(span for level in levels for span in gate.scan(level, n))
            counted = [b for b in records if b["minZ"] <= -n <= b["maxZ"]
                       and b["minY"] <= max(levels) and b["maxY"] >= min(levels)]
            hit = union_spans((box["minX"], box["maxX"]) for box in counted)
            outside.append(max((distance_to_model(gate, x, n, levels) for part in subtract_spans(hit, actual)
                                for x in span_samples(part)), default=0.0))
            gaps.append(max((distance_to_collision(x, -n, levels, records) for part in subtract_spans(actual, hit)
                             for x in span_samples(part)), default=0.0))
            if walk:
                central = [(l, r) for l, r in actual if r < 0], [(l, r) for l, r in actual if l > 0]
                forecast = [(l, r) for l, r in hit if r < 0], [(l, r) for l, r in hit if l > 0]
                if all(central):
                    exacts.append(min(l for l, r in central[1]) - max(r for l, r in central[0]))
                if all(forecast):
                    broad.append(min(l for l, r in forecast[1]) - max(r for l, r in forecast[0]))
    return {"sampledCrossSections": len(outside), "modelGapMin": round(min(exacts), 4) if exacts else None,
            "collisionGapMin": round(min(broad), 4) if broad else None,
            "distanceMetric": "Longest sampled discrepancy per cross-section measured to the nearest 3D model or collider surface",
            "outsideShapeM": {"median": percent(outside, .50), "p95": percent(outside, .95), "max": round(max(outside), 4)},
            "insideShapeMissM": {"median": percent(gaps, .50), "p95": percent(gaps, .95), "max": round(max(gaps), 4)}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-glb", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--audit", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    source = args.source_glb.resolve(strict=True)
    tree = GateSection(source)
    boxes = build_colliders(tree)
    for file in (args.output, args.audit):
        file.parent.mkdir(parents=True, exist_ok=True)
    report = {
        "source": {
            "filename": source.name, "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "structuralTriangles": tree.triangles, "boundsXYZInBlender": tree.bounds,
        },
        "axis": "Game X=Blender X, game Y=Blender Z, game Z=-Blender Y",
        "walkerShape": {"radius": WALK_RADIUS, "bodyHeight": BODY},
        "colliders": len(boxes),
        "groundStitchedBoxes": sum(item["gameBounds"]["minY"] == LAYERS[0][0] for item in boxes),
        "wallSidePadM": MESH_PAD,
        "groundPrecision": precision(tree, boxes),
        "upperPrecision": precision(tree, boxes, walk=False),
        "scan": tree.stats,
    }
    rows = ",\n".join("    " + json.dumps(box, separators=(",", ":")) for box in boxes)
    args.output.write_text('{\n  "colliders": [\n' + rows + '\n  ]\n}\n', encoding="utf-8")
    args.audit.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("V03 gate collision:", json.dumps(report), flush=True)


if __name__ == "__main__":
    main()
