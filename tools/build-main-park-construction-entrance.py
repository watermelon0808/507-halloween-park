"""Build the editable and runtime v5 entrance, tailoring room and main-street architecture."""
from collections import defaultdict
import hashlib
import json
from math import atan2, cos, pi, sin, sqrt
import os
from pathlib import Path
from random import Random
import struct
import sys

import bpy
from mathutils import Vector, Matrix
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets/production/main-park-construction/entrance"
RUNTIME = ROOT / "assets/world-v1/main-park-construction/entrance"
REVIEW = ROOT / "output/main-park-v5/construction-entrance"
FLOOR = 4.064
rng = Random(507)
batches = {}
collections = {}
materials = {}
lights = []
colliders = []
surfaces = []
night_colliders = []
sources = {}
font = None


def rgba(hex_color):
    rgb = tuple(int(hex_color[i:i + 2], 16) / 255 for i in range(0, 6, 2))
    return (*tuple(c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb), 1)


def material(name, color, roughness, metal=0, emission=0, textures=None):
    m = bpy.data.materials.new(name)
    m.diffuse_color = rgba(color)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    links = m.node_tree.links
    bs = nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = m.diffuse_color
    bs.inputs["Roughness"].default_value = roughness
    bs.inputs["Metallic"].default_value = metal
    if emission:
        bs.inputs["Emission Color"].default_value = rgba(color)
        bs.inputs["Emission Strength"].default_value = emission
        m["night_glow"] = True
    if textures:
        albedo = nodes.new("ShaderNodeTexImage")
        albedo.image = textures[0]
        links.new(albedo.outputs["Color"], bs.inputs["Base Color"])
        normal = nodes.new("ShaderNodeTexImage")
        normal.image = textures[1]
        strength = nodes.new("ShaderNodeNormalMap")
        strength.inputs["Strength"].default_value = .65
        links.new(normal.outputs["Color"], strength.inputs["Color"])
        links.new(strength.outputs["Normal"], bs.inputs["Normal"])
    materials[name] = m
    return name


def surface_textures(label, color, anisotropy=1.0):
    side = 256
    noise = np.random.default_rng(sum(map(ord, label)))
    y, x = np.indices((side, side))
    phase = noise.uniform(0, 2 * pi, 7)
    wave = sum(np.sin((i + 2) * x * 2 * pi / side + phase[i]) *
               np.cos((i + 3) * y * 2 * pi / side * anisotropy + phase[(i + 1) % len(phase)]) / (i + 2)
               for i in range(7))
    grain = noise.normal(0, 1, (side, side))
    height = wave * .09 + grain * .013
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 1.22
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 1.22
    normal_rgb = np.stack([.5 - dx, .5 - dy, .5 + .5 * np.sqrt(np.maximum(.5, 1 - 4 * dx * dx - 4 * dy * dy))], axis=-1)
    base = np.array(rgba(color)[:3], dtype=np.float32)
    albedo_rgb = np.clip(base[None, None, :] * (1 + .19 * wave[..., None] + .085 * grain[..., None]), 0, 1)

    def packed(name, values, space):
        img = bpy.data.images.new(name, side, side, alpha=True, float_buffer=False)
        img.colorspace_settings.name = space
        pixels = np.ones((side, side, 4), dtype=np.float32)
        # Byte RGB in Blender is interpreted in the declared color space.
        pixels[:, :, :3] = values
        img.pixels.foreach_set(pixels.ravel())
        tmp = SOURCE / (name + ".png")
        img.filepath_raw = str(tmp)
        img.file_format = "PNG"
        img.save()
        img.pack()
        tmp.unlink()
        return img

    color_srgb = np.where(albedo_rgb < .0031308, albedo_rgb * 12.92,
                          1.055 * albedo_rgb ** (1 / 2.4) - .055)
    return packed(label + "-albedo", color_srgb, "sRGB"), packed(label + "-normal", normal_rgb, "Non-Color")


def palette():
    stone = surface_textures("v5-travertine", "a68e76")
    mortar = surface_textures("v5-brushed-mortar", "6c6159")
    slate = surface_textures("v5-slate", "28394e")
    oak = surface_textures("v5-white-oak", "6a4935", 4)
    lime = surface_textures("v5-lime-plaster", "d4bbb0")
    material("sandstone", "a68e76", .82, textures=stone)
    material("mortar", "6c6159", .93, textures=mortar)
    material("slate", "28394e", .77, textures=slate)
    material("oak", "6a4935", .69, textures=oak)
    material("plaster", "d4bbb0", .91, textures=lime)
    for name, rgb, rough, metal in [
        ("ashlar", "b99d81", .76, 0), ("cream", "ceb69b", .78, 0),
        ("basalt", "516071", .88, 0), ("pinkstone", "987567", .8, 0),
        ("darkOak", "463335", .72, 0), ("oldOak", "805b40", .68, 0),
        ("roofEdge", "38485b", .65, .06), ("iron", "232732", .49, .54),
        ("brass", "987148", .4, .67), ("brightBrass", "d8aa64", .38, .61),
        ("blueGlass", "2f4d63", .24, .30), ("warmGlass", "a07147", .32, .06),
        ("darkGlass", "403044", .27, .12), ("silverMirror", "c3cfe3", .09, .96),
        ("felt", "462e50", .87, 0), ("violetCurtain", "503662", .83, 0),
        ("creamFabric", "e4d8c3", .85, 0), ("darkFabric", "2d3347", .83, 0),
        ("amberDress", "cf7e48", .75, 0), ("burgundyDress", "705062", .77, 0),
        ("forestDress", "3a6c65", .75, 0), ("cork", "7d6758", .93, 0),
        ("soil", "3b322d", 1, 0), ("leaf", "455e35", .85, 0),
        ("youngLeaf", "68864d", .85, 0), ("redPetal", "bc4261", .7, 0),
        ("yellowPetal", "ecb85c", .74, 0), ("whitePetal", "f0ddcc", .73, 0),
        ("lilacPetal", "a28bc7", .73, 0), ("greenPetal", "7a978f", .8, 0),
        ("orangeSkin", "c86a27", .77, 0), ("ripeSkin", "dd8641", .75, 0),
        ("amberPaper", "e5b47a", .79, 0), ("blueInk", "2c4a65", .82, 0),
        ("brownInk", "713e37", .82, 0), ("jadeInk", "34645d", .81, 0),
        ("moonFace", "0b0e16", .69, .12), ("slateAccent", "3c5067", .73, .04),
    ]:
        material(name, rgb, rough, metal)
    for name, rgb, power in [
        ("litAmber", "ffb369", 3.4), ("litGold", "ffd394", 3.9),
        ("litOrchid", "ca86f0", 1.75), ("litViolet", "8e6cc7", 1.2),
        ("litMoon", "efc48e", 6.0), ("litRed", "ff845d", 1.45),
    ]:
        material(name, rgb, .52, emission=power)


class MeshBatch:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.mats = []
        self.smooth = []

    def add(self, vertices, faces, name, smooth=False):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(offset + index for index in face) for face in faces)
        self.mats.extend([name] * len(faces))
        self.smooth.extend([smooth] * len(faces))


def mesh(zone, part, mat, vertices, faces, *, season="both", occlude=False, shadow=False, smooth=False):
    key = (zone, part, season, occlude, shadow)
    batches.setdefault(key, MeshBatch()).add(vertices, faces, mat, smooth)


def prism(zone, part, mat, points, low, high, *, axis="z", **flags):
    size = len(points)
    vertices = []
    for depth in (low, high):
        for u, v in points:
            vertices.append((u, v, depth) if axis == "z" else
                            (u, depth, v) if axis == "n" else (depth, u, v))
    # For extrusions along north the X/Z coordinate plane changes handedness.
    faces = [tuple(range(size - 1, -1, -1)), tuple(range(size, 2 * size))]
    faces.extend((i, (i + 1) % size, (i + 1) % size + size, i + size) for i in range(size))
    if axis == "n":
        faces = [tuple(reversed(f)) for f in faces]
    mesh(zone, part, mat, vertices, faces, **flags)


def box(zone, part, mat, x, n, h, width, depth, height, *, chamfer=0, **flags):
    half_x, half_n = width / 2, depth / 2
    if chamfer:
        c = min(chamfer, half_x * .45, half_n * .45)
        pts = [(-half_x + c, -half_n), (half_x - c, -half_n),
               (half_x, -half_n + c), (half_x, half_n - c),
               (half_x - c, half_n), (-half_x + c, half_n), (-half_x, half_n - c), (-half_x, -half_n + c)]
    else:
        pts = [(-half_x, -half_n), (half_x, -half_n), (half_x, half_n), (-half_x, half_n)]
    prism(zone, part, mat, [(x + u, n + v) for u, v in pts], h - height / 2, h + height / 2, **flags)


def lathe(zone, part, mat, x, n, profile, steps=24, sy=1, **flags):
    vs = [(x + r * cos(2 * pi * i / steps), n + sy * r * sin(2 * pi * i / steps), h)
          for r, h in profile for i in range(steps)]
    faces = [tuple(reversed(range(steps)))]
    for row in range(len(profile) - 1):
        faces.extend((row * steps + i, row * steps + (i + 1) % steps,
                      (row + 1) * steps + (i + 1) % steps, (row + 1) * steps + i) for i in range(steps))
    faces.append(tuple(range(len(vs) - steps, len(vs))))
    mesh(zone, part, mat, vs, faces, **flags)


def tube(zone, part, mat, points, radius, sides=7, **flags):
    vertices = []
    vectors = [Vector(p) for p in points]
    for index, p in enumerate(vectors):
        tangent = (vectors[min(index + 1, len(vectors) - 1)] - vectors[max(0, index - 1)]).normalized()
        seed = Vector((0, 0, 1)) if abs(tangent.z) < .91 else Vector((1, 0, 0))
        u = tangent.cross(seed).normalized() * radius
        v = tangent.cross(u)
        vertices += [tuple(p + u * cos(2 * pi * j / sides) + v * sin(2 * pi * j / sides)) for j in range(sides)]
    faces = [tuple(reversed(range(sides)))]
    for row in range(len(points) - 1):
        faces.extend((row * sides + j, row * sides + (j + 1) % sides,
                      (row + 1) * sides + (j + 1) % sides, (row + 1) * sides + j) for j in range(sides))
    faces.append(tuple(range(len(vertices) - sides, len(vertices))))
    mesh(zone, part, mat, vertices, faces, smooth=True, **flags)


def ellipsoid(zone, part, mat, x, n, h, rx, rn, rz, steps=12, **flags):
    vs = [(x, n, h - rz)]
    for j in range(1, 8):
        a = -pi / 2 + pi * j / 8
        vs.extend((x + rx * cos(a) * cos(2 * pi * i / steps),
                   n + rn * cos(a) * sin(2 * pi * i / steps), h + rz * sin(a)) for i in range(steps))
    vs.append((x, n, h + rz))
    fs = [(0, 1 + (i + 1) % steps, i + 1) for i in range(steps)]
    for j in range(6):
        fs += [(1 + j * steps + i, 1 + j * steps + (i + 1) % steps,
                1 + (j + 1) * steps + (i + 1) % steps, 1 + (j + 1) * steps + i) for i in range(steps)]
    fs += [(len(vs) - 1, 1 + 6 * steps + i, 1 + 6 * steps + (i + 1) % steps) for i in range(steps)]
    mesh(zone, part, mat, vs, fs, smooth=True, **flags)


def strip_arc(zone, part, mat, center_x, height, inner, outer, low, high, start, stop, *, segments=4, **flags):
    step = (stop - start) / segments
    angle = [start + j * step for j in range(segments + 1)]
    points = [(center_x + outer * cos(a), height + outer * sin(a)) for a in angle]
    points += [(center_x + inner * cos(a), height + inner * sin(a)) for a in reversed(angle)]
    prism(zone, part, mat, points, low, high, axis="n", **flags)


def light(marker, x, n, h, power, distance, color="#ffbd78", *, mode="night", day=0, landmark=False):
    lights.append(dict(id=marker, position=[x, h, -n], candela=power, range=distance, color=color,
                       mode=mode, dayCandela=day, landmark=landmark))


def bounds(identifier, x0, x1, n0, n1, h0, h1, target=colliders):
    target.append({"id": "v5:entrance:" + identifier, "gameBounds": {
        "minX": x0, "maxX": x1, "minY": h0, "maxY": h1, "minZ": -n1, "maxZ": -n0}})


def walk(identifier, x0, x1, n0, n1, h):
    surfaces.append({"id": "v5:entrance:" + identifier, "kind": "walkable-polygon",
                     "gameVertices": [[x0, h, -n0], [x1, h, -n0], [x1, h, -n1], [x0, h, -n1]]})


def arch_window(zone, part, x, n, sill, width, height, **flags):
    radius = width / 2
    spring = sill + height - radius

    def outline(cx, sz, rs):
        return ([(cx - rs, sz), (cx + rs, sz)] +
                [(cx + rs * cos(pi * j / 14), spring + rs * sin(pi * j / 14)) for j in range(15)])

    prism(zone, part, "darkOak", outline(x, sill - .10, radius + .19), n - .22, n + .02, axis="n", **flags)
    prism(zone, part, "blueGlass", outline(x, sill, radius), n - .251, n - .22, axis="n", **flags)
    prism(zone, part + " lit panes", "litAmber", outline(x, sill + .045, radius - .049), n - .267, n - .25,
          axis="n", season="night")
    for side in (-1, 1):
        box(zone, part, "cream", x + side * (radius + .065), n - .18, (sill + spring) / 2,
            .16, .29, spring - sill + .035, **flags)
    strip_arc(zone, part, "cream", x, spring, radius, radius + .16, n - .340, n - .01, 0, pi, segments=14, **flags)
    box(zone, part, "ashlar", x, n - .22, sill, width + .42, .44, .16, chamfer=.06, **flags)
    for offset in (-.55 * radius, .55 * radius, 0):
        top = spring + sqrt(radius * radius - offset * offset) - .045
        box(zone, part, "darkOak", x + offset, n - .31, (sill + top) / 2, .047, .063, top - sill, **flags)
    box(zone, part, "darkOak", x, n - .31, spring - .10, width, .065, .055, **flags)


def lettering(zone, part, words, center, height, facing, mat, *, season="both"):
    global font
    if font is None:
        for file in ("msyhbd.ttc", "msyh.ttc", "simsun.ttc"):
            path = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / file
            if path.exists():
                font = bpy.data.fonts.load(str(path))
                break
    if font is None:
        raise FileNotFoundError("Chinese font unavailable")
    data = bpy.data.curves.new(words, "FONT")
    data.body, data.font, data.size, data.extrude = words, font, height, .013
    data.align_x, data.align_y = "CENTER", "CENTER"
    data.resolution_u = 6
    obj = bpy.data.objects.new(words, data)
    bpy.context.scene.collection.objects.link(obj)
    vg = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    converted = vg.to_mesh()
    converted.calc_loop_triangles()
    cx, cn, ch = center
    vertices = [(cx + v.co.x, cn - v.co.z, ch + v.co.y) if facing == "south" else
                (cx - v.co.z, cn - v.co.x, ch + v.co.y) if facing == "west" else
                (cx + v.co.z, cn + v.co.x, ch + v.co.y) for v in converted.vertices]
    mesh(zone, part, mat, vertices, [tuple(t.vertices) for t in converted.loop_triangles], season=season)
    vg.to_mesh_clear()
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.curves.remove(data)


def masonry_wall(zone, part, x0, x1, n, h0, h1, depth, *, width=1.7, row=.67, occlude=False):
    for i, elevation in enumerate(np.arange(h0, h1 - .001, row)):
        start = x0 - width * (.46 if i % 2 else 0)
        height = min(row, h1 - elevation)
        while start < x1:
            left, right = max(x0, start), min(start + width, x1)
            if right - left > .075:
                mat = rng.choices(["sandstone", "ashlar", "cream", "pinkstone"], [75, 14, 6, 5])[0]
                box(zone, part, mat, (left + right) / 2, n + rng.uniform(-.022, .027), elevation + height / 2,
                    right - left - .026, depth, height - .024, chamfer=.036, occlude=occlude)
            start += width


def ring_tower(side):
    zone, label = "Gate", "West tower" if side < 0 else "East tower"
    x, n = 20.35 * side, -19.25
    lathe(zone, label + " structural shaft", "mortar", x, n,
          [(6.93, FLOOR), (6.85, FLOOR + .45), (6.52, 21.7), (6.48, 24.3)], 42, occlude=True)
    for h, radius, depth in [(FLOOR + .08, 7.22, .26), (4.43, 7.12, .68), (5.14, 6.92, .29),
                             (10.1, 6.87, .28), (15.85, 6.76, .24), (22.1, 6.83, .33),
                             (23.89, 7.11, .39), (24.26, 7.21, .36)]:
        lathe(zone, label + " cut stone stringcourses", "ashlar", x, n,
              [(radius - .09, h - depth / 2), (radius, h - depth * .30),
               (radius, h + depth * .30), (radius - .10, h + depth / 2)], 48)
    for i, h in enumerate(np.arange(5.3, 23.74, .7)):
        radius = 6.84 - (h - 5.3) * .014
        for j in range(30):
            start = 2 * pi * (j + .47 * (i % 2)) / 30
            finish = start + 2 * pi / 30
            center = (start + finish) / 2
            facing_front = abs(atan2(sin(center + pi / 2), cos(center + pi / 2))) < .20
            if facing_front and any(lower < h + .7 and h < lower + 3.25 for lower in (7, 12.15, 18.0)):
                continue
            inner, outer = radius - .21, radius + rng.uniform(-.01, .05)
            angle = [start + .006, center, finish - .006]
            pts = [(x + outer * cos(a), n + outer * sin(a)) for a in angle]
            pts += [(x + inner * cos(a), n + inner * sin(a)) for a in reversed(angle)]
            prism(zone, label + " hand-set stone facing",
                  rng.choices(["sandstone", "ashlar", "pinkstone", "cream"], [79, 12, 5, 4])[0],
                  pts, h + .018, min(h + .682, 23.76), occlude=True)
    for sill in (7.0, 12.15, 18.0):
        arch_window(zone, label + " stacked arched windows", x, n - (6.83 - (sill - 5.3) * .014),
                    sill, 2.45, 3.29)
    for j in range(25):
        a = 2 * pi * j / 25
        box(zone, label + " cornice brackets", "ashlar", x + 6.75 * cos(a), n + 6.75 * sin(a), 23.57,
            .40, .42, .48, chamfer=.05)
    roof_bottom, roof_top = 24.3, 35.0
    lathe(zone, label + " slate roof sheathing", "slate", x, n,
          [(7.23, roof_bottom), (6.76, 25.38), (4.49, 28.91), (2.44, 32.10), (.20, roof_top)], 40)
    # True stacked roof shingles break the long cone silhouette at the eave.
    for i in range(21):
        lower = roof_bottom + i * .484
        upper = lower + .47
        radius = 7.27 - i * .332
        count = max(7, int(radius * 5.9))
        for j in range(count):
            start = 2 * pi * (j + (i % 2) / 2) / count
            stop = start + 2 * pi * .94 / count
            radii = [radius, radius - .26]
            verts = [(x + r * cos(a), n + r * sin(a), h) for r, h in zip(radii, (lower, upper))
                     for a in (start, (start + stop) / 2, stop)]
            verts += [(vx * .98 + x * .02, vy * .98 + n * .02, vz - .051) for vx, vy, vz in verts]
            faces = [(0, 1, 4, 3), (1, 2, 5, 4), (9, 10, 7, 6), (10, 11, 8, 7),
                     (6, 7, 1, 0), (7, 8, 2, 1), (0, 3, 9, 6), (3, 4, 10, 9), (4, 5, 11, 10), (5, 2, 8, 11)]
            mesh(zone, label + " staggered slate shingles", rng.choices(["slate", "roofEdge", "slateAccent"], [86, 9, 5])[0],
                 verts, faces)
    lathe(zone, label + " brass finial", "brass", x, n,
          [(.28, 34.69), (.16, 35.15), (.34, 35.39), (.12, 35.67), (.055, 36.15)], 14, smooth=True)
    bounds(label, x - 6.65, x + 6.65, n - 6.65, n + 6.65, FLOOR, 24.3)


def frontal_disc(zone, part, mat, x, n, h, r, depth, **flags):
    pts = [(x + r * cos(2 * pi * j / 60), h + r * sin(2 * pi * j / 60)) for j in range(60)]
    prism(zone, part, mat, pts, n - depth, n, axis="n", **flags)


def gate():
    zone = "Gate"
    for side in (-1, 1):
        ring_tower(side)
    spring, crown = 10.4, 17.4
    for side in (-1, 1):
        for row_h in np.arange(FLOOR, 22.8, .69):
            width = 7 if row_h <= spring else sqrt(max(0, 49 - (row_h - spring) ** 2))
            if side == 1:
                limits = (width + .035, 17.25)
            else:
                limits = (-17.25, -width - .035)
            limits = (limits[0] if width else min(limits[0], 0), limits[1] if width else max(limits[1], 0))
            if not width and side > 0:
                limits = (.014, 17.25)
            if not width and side < 0:
                limits = (-17.25, -.014)
            # Deep masonry at ground; upper facing sits on the main portal volume.
            masonry_wall(zone, "Portal hand-set stone exterior", *limits, -24.75, row_h, min(row_h + .69, 22.84), .75,
                         width=1.35 + (int(row_h * 7) % 3) * .18, occlude=True)
            masonry_wall(zone, "Portal north-facing stone", *limits, -12.12, row_h, min(row_h + .69, 22.84), .68,
                         width=1.55, occlude=True)
        side_name = str(side)
        box(zone, "Vault structural wing", "mortar", side * 11.82, -18.42, 13.43, 9.65, 13.1, 18.22,
            chamfer=.07, occlude=True)
        bounds("portal wall " + side_name, min(side * 7.35, side * 17.35), max(side * 7.35, side * 17.35),
               -25.63, -11.73, FLOOR, 22.8)
        for x_offset in (9.35, 13.2):
            for sill in (7.38, 14.77):
                arch_window(zone, "Side wing inset windows", side * x_offset, -25.16, sill, 1.48 if x_offset < 10 else 1.86, 2.41)
        for h in (4.35, 10.4, 16.7, 22.61):
            box(zone, "Portal horizontal limestone trim", "ashlar", side * 12.22, -25.21, h, 9.6, .33, .29,
                chamfer=.07)
        for xx in (7.2, 16.55):
            x = side * xx
            for h in (4.4, 9.9, 10.32, 16.75, 22.46):
                box(zone, "Carved pilaster caps and bases", "cream", x, -25.36, h, 1.12, .75, .34, chamfer=.08)
            box(zone, "Vault pilaster", "ashlar", x, -25.24, 7.35, .72, .68, 5.63, chamfer=.06)

    for front in (-25.13, -12.08):
        for j in range(23):
            start, stop = j * pi / 23 + .006, (j + 1) * pi / 23 - .006
            strip_arc(zone, "Radial arch voussoirs", "cream" if j % 5 == 2 else "ashlar", 0, spring,
                      7, 7.82, front - .36, front + .27, start, stop, segments=3, occlude=True)
        strip_arc(zone, "Sculpted archivolt", "sandstone", 0, spring, 7.79, 8.01, front - .40, front + .24, 0, pi, segments=34)
        strip_arc(zone, "Bronze inlay lining the vault", "brass", 0, spring, 7.05, 7.13, front - .385, front - .29,
                  0, pi, segments=34)
    for j in range(12):
        front = -24.63 + 1.04 * j
        strip_arc(zone, "Continuous curved interior vaulted ceiling", "mortar", 0, spring, 7.12, 7.62,
                  front, min(front + 1.06, -11.81), 0, pi, segments=24, occlude=True)
        for x in (-7.18, 7.18):
            box(zone, "Stone-lined passage side reveal", "sandstone", x, front + .48, 7.25,
                .40, 1.05, 6.32, chamfer=.05, occlude=True)
        if j in (1, 5, 9):
            strip_arc(zone, "Interior coffer ribs", "ashlar", 0, spring, 6.98, 7.15, front, front + .12,
                      0, pi, segments=22)
    for x in (-6.78, 6.78):
        for i, n in enumerate((-21.8, -17.4, -13.0)):
            sconce(zone, "Vault iron sconces", x, n, 7.25, inside=True)
            light("gate-vault-" + str(x) + "-" + str(i), x * .78, n, 7.15, 37, 11)
    for i, x in enumerate((-11, 11)):
        sconce(zone, "Entrance wall lantern pair", x, -25.87, 7.5, inside=True)
        light("gate-facade-" + str(i), x, -26.72, 7.3, 78, 17, landmark=True)
    # Raised pediment face has a physical edge and layered cornice, without blocking the portal.
    prism(zone, "Front raised pediment", "sandstone", [(-16.55, 22.53), (16.55, 22.53), (0, 27.88)],
          -25.26, -24.32, axis="n", occlude=True)
    tube(zone, "Pediment stone drip molding", "cream", [(-16.55, -25.38, 22.62), (0, -25.38, 28.02),
         (16.55, -25.38, 22.62)], .18)
    box(zone, "Pediment horizontal formal beam", "ashlar", 0, -25.42, 22.60, 33.32, .51, .49, chamfer=.12)
    corners = [(-17.4, -24.4, 22.85), (17.4, -24.4, 22.85),
               (17.4, -12.12, 22.85), (-17.4, -12.12, 22.85),
               (0, -24.31, 28.0), (0, -12.07, 28.0)]
    mesh(zone, "Blue slate sloping gate roof", "slate", corners,
         [(0, 3, 2, 1), (0, 1, 4), (3, 5, 2), (1, 2, 5, 4), (4, 5, 3, 0)])
    ring_h = crown + 1.2
    for i in range(30):
        a, b = 2 * pi * (i + .035) / 30, 2 * pi * (i + .965) / 30
        strip_arc(zone, "Eclipse cut limestone frame", "ashlar" if i % 3 else "cream", 0, ring_h,
                  3.35, 3.75, -25.62, -25.27, a, b, segments=3)
    frontal_disc(zone, "Recessed eclipse dial", "moonFace", 0, -25.44, ring_h, 3.343, .17)
    ellipse_angles = np.linspace(2 * pi / 3, 2 * pi + pi / 3, 74)
    tube(zone, "Eclipse bronze ring with sixty-degree zenith opening", "brass",
         [(2.96 * cos(a), -25.92, ring_h + 2.96 * sin(a)) for a in ellipse_angles], .24, 12)
    for layer, tone, n in [( "Inlaid brushed inner metal ring", "brightBrass", -26.112),
                            ("2400 K inner band", "litGold", -26.159)]:
        strip_arc(zone, layer, tone, 0, ring_h, 2.87, 3.01, n, n + .036,
                  2 * pi / 3, 2 * pi + pi / 3, segments=85,
                  season="night" if tone.startswith("lit") else "both")
    # Crescent is an extruded curved crescent with dark surface showing through its open side.
    a = np.linspace(1.08, 5.16, 23)
    b = np.linspace(-.97, -5.32, 24)
    crescent = [(1.99 * cos(t) - .19, ring_h + 1.99 * sin(t)) for t in a]
    crescent += [(.76 + 1.69 * cos(t), ring_h + 1.69 * sin(t)) for t in b]
    prism(zone, "Eclipse dial crescent", "brightBrass", crescent, -25.81, -25.65, axis="n")
    prism(zone, "Night crescent highlight", "litMoon", crescent, -25.832, -25.81, axis="n", season="night")
    light("gate-eclipse-wash", 0, -26.7, ring_h + .55, 126, 13, "#ffc17c", landmark=True)
    for side in (-1, 1):
        for ph in range(8):
            h0 = spring + .1 + ph * .86
            x = sqrt(max(0, 49 - (h0 - spring) ** 2))
            bounds("vault-arc-clearance-" + str(side) + "-" + str(ph), min(side * x, side * 7.35),
                   max(side * x, side * 7.35), -25.1, -11.8, h0, h0 + .86)
    bounds("portal overhead clearance", -7.35, 7.35, -25.1, -11.8, crown, 22.7)
    bounds("eclipse overhang", -3.76, 3.76, -26.15, -25.27, ring_h - 3.75, ring_h + 3.75)


def sconce(zone, part, x, n, h, *, inside=False, season="both"):
    arm = .28 if inside else .36
    tube(zone, part, "iron", [(x, n + .35, h + .32), (x, n - arm, h + .32), (x, n - arm, h + .17)], .047,
         season=season)
    ln = n - arm
    lathe(zone, part, "iron", x, ln, [(.125, h - .30), (.207, h - .21), (.226, h - .09)], 8, season=season)
    lathe(zone, part, "warmGlass", x, ln, [(.156, h - .085), (.22, h + .20)], 8, season="day")
    lathe(zone, part + " illuminated core", "litGold", x, ln,
          [(.156, h - .085), (.22, h + .20)], 8, season="night")
    lathe(zone, part, "iron", x, ln, [(.25, h + .195), (.26, h + .24), (.065, h + .37)], 8, season=season)
    for i in range(8):
        a = 2 * pi * i / 8
        tube(zone, part, "iron", [(x + .155 * cos(a), ln + .155 * sin(a), h - .08),
             (x + .218 * cos(a), ln + .218 * sin(a), h + .21)], .012, sides=6, season=season)


def tiny_flower(zone, part, x, n, h, height, mat, *, season):
    stem = [(x, n, h), (x + .018, n + .022, h + height * .47), (x + .039, n + .06, h + height)]
    tube(zone, part, "leaf", stem, .013, 5, season=season)
    for i in range(2):
        hh = h + height * (.38 + i * .22)
        shift = (-1) ** i
        leaf = [(x + .08 * shift, n + .005, hh + .095), (x + .028, n + .029, hh), (x + .035, n + .083, hh + .05)]
        prism(zone, part, "youngLeaf" if i else "leaf", [(v[0], v[1]) for v in leaf], hh + .037, hh + .042,
              season=season)
    center = (x + .039, n + .06, h + height)
    for offset in range(5):
        a = 2 * pi * offset / 5
        xx, nn, zz = center[0] + .041 * cos(a), center[1] + .041 * sin(a), center[2]
        lathe(zone, part, mat, xx, nn, [(.014, zz - .008), (.041, zz + .012), (.029, zz + .035)], 5, season=season)
    lathe(zone, part, "yellowPetal", center[0], center[1], [(.022, center[2]), (.029, center[2] + .042)], 8,
          season=season)


def pumpkin_lamp(zone, x, n, h, diameter, yaw, seed):
    r, petal = diameter / 2, seed % 3
    part = "Six irregular carved pumpkin lanterns"
    for j in range(8):
        ang = yaw + 2 * pi * j / 8
        ellipsoid(zone, part, "orangeSkin" if (j + petal) % 4 == 0 else "ripeSkin",
                  x + cos(ang) * r * .45, n + sin(ang) * r * .45, h + .78 * r,
                  r * .55, r * .55, r * .78, steps=8, season="night")
    tube(zone, part, "leaf", [(x, n, h + r * 1.46),
         (x - .039, n + .021, h + r * 1.71), (x - .06, n + .015, h + r * 1.70)], r * .105,
         season="night")
    normal = Vector((sin(yaw), -cos(yaw), 0))
    right = Vector((cos(yaw), sin(yaw), 0))
    for side in (-1, 1):
        center = Vector((x, n, h + r * .86)) + normal * (r * .98) + right * (side * r * .36)
        verts = [tuple(center + right * (a * r) + Vector((0, 0, b * r)) + normal * t) for t in (-.016, .016)
                 for a, b in [(-.18, -.11), (.18, -.11), (0, .22)]]
        mesh(zone, part + " candle-cut eyes", "litGold", verts, [(0, 2, 1), (3, 4, 5),
             (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], season="night")
    center = Vector((x, n, h + r * .50)) + normal * (r * .98)
    pts = [tuple(center + right * r * a + Vector((0, 0, b * r))) for a, b in
           [(-.49, .07), (-.26, -.15), (0, -.21), (.26, -.15), (.49, .07)]]
    tube(zone, part + " carved mouth", "litAmber", pts, .033, 7, season="night")


def model_imp():
    candidates = [
        ROOT / "assets/world-v1/npc-kit/glb/npc_pumpkin_imp_final.glb",
        ROOT / "assets/production/npc-kit/glb/npc_pumpkin_imp_final.glb",
        Path("C:/Users/ROG/Documents/deepseek-harness/default-workspace/npc-kit/glb/npc_pumpkin_imp_final.glb"),
    ]
    model = next((path for path in candidates if path.exists()), None)
    if model is None:
        raise FileNotFoundError("Approved pumpkin imp source not found")
    sources["pumpkinImp"] = {"name": model.name, "sha256": hashlib.sha256(model.read_bytes()).hexdigest()}
    initial = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(model))
    bpy.context.view_layer.update()
    imported = set(bpy.context.scene.objects) - initial
    yaw = Matrix.Rotation(-pi / 2, 4, "Z")
    selected = [o for o in imported if o.type == "MESH" and not any(
        collection.name.startswith("glTF_not_exported") for collection in o.users_collection)]
    sampled = [(o, [yaw @ o.matrix_world @ v.co for v in o.data.vertices]) for o in selected]
    cloud = [v for _, vertices in sampled for v in vertices]
    lo = Vector(map(min, zip(*cloud)))
    hi = Vector(map(max, zip(*cloud)))
    origin = (hi + lo) / 2
    origin.z = lo.z
    scale = 2.8 / (hi.z - lo.z)
    collection = group_collection("Planter", "night")
    for source, vertices in sampled:
        mesh_data = source.data.copy()
        for vertex, position in zip(mesh_data.vertices, vertices):
            vertex.co = (position - origin) * scale + Vector((0, -45, FLOOR + .441))
        obj = bpy.data.objects.new("2.8 m Pumpkin Imp — " + source.name, mesh_data)
        obj["source_npc"] = "npc_pumpkin_imp_final"
        obj["cast_shadow"] = True
        collection.objects.link(obj)
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)


def planter():
    zone, x, n = "Planter", 0, -45
    lathe(zone, "Basalt planter footing", "basalt", x, n, [(5.87, FLOOR), (5.92, FLOOR + .19),
          (5.75, FLOOR + .32)], 64)
    lathe(zone, "Recessed living soil", "soil", x, n, [(5.85, FLOOR + .268), (5.85, FLOOR + .345)], 64)
    for i in range(44):
        a, b = 2 * pi * (i + .017) / 44, 2 * pi * (i + .983) / 44
        corners = [(r * cos(t), n + r * sin(t)) for r, seq in [(6, (a, (a + b) / 2, b)),
                   (5.85, (b, (a + b) / 2, a))] for t in seq]
        prism(zone, "Individually set 150 mm limestone cap", "cream" if i % 6 == 0 else "ashlar",
              corners, FLOOR + .31, FLOOR + .44)
    for mode in ("day", "night"):
        tones = ["lilacPetal", "yellowPetal", "whitePetal", "redPetal"] if mode == "day" else ["lilacPetal", "greenPetal", "redPetal"]
        for i in range(145 if mode == "day" else 82):
            a = rng.uniform(0, 2 * pi)
            r = rng.uniform(3.39, 5.63)
            if i % 9 == 1 and mode == "day":
                r *= .72
            tiny_flower(zone, "Individually sculpted flower bed", r * cos(a), n + r * sin(a), FLOOR + .345,
                        rng.uniform(.20, .55), rng.choice(tones), season=mode)
    model_imp()
    for i, (px, offset, diameter, yaw) in enumerate([(-3.22, -1.98, .61, -.45), (-1.44, -3.78, .38, .33),
            (.32, -4.05, .55, -.21), (2.29, -2.62, .44, .55), (4.05, -.81, .62, .37), (2.89, 1.88, .47, 1.9)]):
        pumpkin_lamp(zone, px, n + offset, FLOOR + .35, diameter, yaw, i)
    for i in range(16):
        a, b = -6 + i * .75, -6 + (i + 1) * .75
        depth = sqrt(max(0, 36 - max(abs(a), abs(b)) ** 2))
        if depth > 0:
            bounds("stone planter segment-" + str(i), a, b, n - depth, n + depth, FLOOR, FLOOR + .44)
    light("planter-jack-o-lantern", .35, n - 2.6, FLOOR + 1.02, 26, 6, landmark=True)
    bounds("pumpkin imp body", -.54, .54, n - .5, n + .51, FLOOR + .44, FLOOR + 3.23, target=night_colliders)


def fashion_display(zone, part, x, n, h, tone, style, *, season="both"):
    lathe(zone, part, "darkOak", x, n, [(.261, h), (.28, h + .048), (.26, h + .11)], 12, season=season)
    tube(zone, part, "brass", [(x, n, h + .08), (x, n, h + 1.59)], .042, season=season)
    points = [(h + .31, .248), (h + .47, .279), (h + .59, .216), (h + .88, .139),
              (h + 1.14, .139), (h + 1.33, .197), (h + 1.46, .182),
              (h + 1.49, .080)]
    vertices = []
    for j, (z, radius) in enumerate(points):
        for i in range(24):
            a = 2 * pi * i / 24
            r = radius + (.015 + style * .006) * (1 if j < 5 else .4) * sin(a * (4 + style) + j * .24)
            vertices.append((x + r * cos(a), n + r * .64 * sin(a), z))
    faces = [tuple(range(23, -1, -1)), tuple(range(len(vertices) - 24, len(vertices)))]
    for j in range(len(points) - 1):
        faces += [(j * 24 + i, j * 24 + (i + 1) % 24, (j + 1) * 24 + (i + 1) % 24,
                   (j + 1) * 24 + i) for i in range(24)]
    mesh(zone, part, tone, vertices, faces, season=season, smooth=True)
    lathe(zone, part, "brightBrass", x, n, [(.139, h + .873), (.142, h + .904)], 24, sy=.68, season=season)
    for side in (-1, 1):
        tube(zone, part, tone, [(x + side * .15, n, h + 1.39), (x + side * (.29 + style * .025), n, h + 1.22),
             (x + side * .32, n, h + 1.10 + style * .03)], .08, 9, season=season)


def vertical_frame(zone, part, x, n, z, width, height, yaw, material_name, face, *, occlude=False):
    c, s = cos(yaw), sin(yaw)
    point2 = lambda dx, dn: (x + dx * c - dn * s, n + dx * s + dn * c)

    def member(mat, lx, ln, h, sx, sy, sz, chamfer=0):
        hx, hy = sx / 2, sy / 2
        if chamfer:
            c = chamfer
            corners = [(-hx + c, -hy), (hx - c, -hy), (hx, -hy + c), (hx, hy - c),
                       (hx - c, hy), (-hx + c, hy), (-hx, hy - c), (-hx, -hy + c)]
        else:
            corners = [(-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)]
        prism(zone, part, mat, [point2(lx + xx, ln + nn) for xx, nn in corners], h - sz / 2, h + sz / 2, occlude=occlude)

    member(face, 0, .013, z, width, .095, height)
    for side in (-1, 1):
        member(material_name, side * (width / 2 + .067), -.044, z, .134, .20, height + .26, .026)
        member(material_name, 0, -.044, z + side * (height / 2 + .066), width + .12, .20, .132, .026)
    for side in (-1, 1):
        tube(zone, part + " inset brass line", "brass",
             [(*point2(side * (width / 2 + .021), -.15), z - height / 2),
              (*point2(side * (width / 2 + .021), -.15), z + height / 2)], .021, 6)


def wardrobe():
    zone, base = "Wardrobe", FLOOR
    box(zone, "Light stone skirting and sill", "ashlar", 28, -46, base - .035, 12.0, 12.0, .12, chamfer=.12)
    for i in range(24):
        width = .437
        for j in range(4):
            n0, n1 = -51.72 + j * 2.86, -51.72 + (j + 1) * 2.86
            box(zone, "Real flooring boards with staggered joints", "oldOak" if (i * 5 + j) % 9 == 0 else "oak",
                22.54 + (i + .5) * .452, (n0 + n1) / 2, base + .047, width, n1 - n0 - .014, .087)
    for identifier, x0, x1, n0, n1 in [
        ("north masonry wall", 22, 34, -40.34, -40),
        ("south masonry wall", 22, 34, -52, -51.66),
        ("east masonry wall", 33.66, 34, -51.66, -40.34),
        ("west pier south", 22, 22.36, -51.66, -47.42),
        ("west pier north", 22, 22.36, -44.58, -40.34),
    ]:
        box(zone, identifier, "plaster", (x0 + x1) / 2, (n0 + n1) / 2, base + 2.83,
            x1 - x0, n1 - n0, 5.66, chamfer=.028, occlude=True)
        bounds("wardrobe " + identifier, x0, x1, n0, n1, base, base + 5.66)
        box(zone, "Exterior plinth stone courses", "sandstone", (x0 + x1) / 2, (n0 + n1) / 2, base + .37,
            x1 - x0 + .13, n1 - n0 + .08, .75, chamfer=.052)
    box(zone, "Open west entrance lintel mass", "plaster", 22.19, -46, base + 4.60, .37, 2.88, 2.11, occlude=True)
    bounds("wardrobe lintel", 22, 22.37, -47.42, -44.58, base + 3.52, base + 5.66)
    for n in (-51.77, -39.95, -49.52, -42.48, -47.63, -44.37):
        box(zone, "Floor to cornice dressed west stone jambs", "ashlar", 22.015, n, base + 2.77, .43, .29, 5.55,
            chamfer=.048)
        box(zone, "Jamb plinth molding", "cream", 21.92, n, base + .22, .47, .45, .33, chamfer=.045)
    # West-facing layered moulding physically frames the only doorway.
    for n in (-47.47, -44.53):
        box(zone, "Carved arched door jamb", "cream", 21.92, n, base + 1.19, .49, .27, 2.37, chamfer=.037)
    for j in range(17):
        angle = [pi * (j + .034 + k * .466) / 17 for k in range(3)]
        pts = [(-46 + 1.72 * cos(a), base + 2.17 + 1.42 * sin(a)) for a in angle]
        pts += [(-46 + 1.42 * cos(a), base + 2.17 + 1.27 * sin(a)) for a in reversed(angle)]
        prism(zone, "17 radial door header stones", "cream" if j == 8 else "ashlar", pts, 21.58, 22.23, axis="x")
    for n in (-49.56, -42.44):
        vertical_frame(zone, "West window display carpentry", 21.765, n, base + 1.78, 2.37, 2.19, -pi / 2,
                       "darkOak", "darkGlass")
        box(zone, "Recessed display projecting sill", "sandstone", 21.56, n, base + .65, .80, 2.70, .17, chamfer=.07)
        fashion_display(zone, "West window dress mannequins", 21.43, n, base + .75,
                        "forestDress" if n < -45 else "burgundyDress", 1 if n < -45 else 2)
        for delta in (-.8, .8):
            tube(zone, "Etched west mullions", "darkOak", [(21.24, n + delta, base + .77),
                 (21.24, n + delta, base + 2.88)], .046)
        vertical_frame(zone, "Upper west window shallow timber surround", 21.76, n, base + 4.60,
                       1.44, 1.08, -pi / 2, "oak", "blueGlass")
    for x in (24.12, 27.72, 31.35):
        arch_window(zone, "South upper-story arch windows", x, -52.18, base + 3.64, 1.45, 1.68)
    for x in (22.1, 33.9):
        box(zone, "Entablature side layering", "ashlar", x, -46, base + 5.53, .46, 12.37, .28, chamfer=.05)
    box(zone, "Front timber doorway plaque", "darkOak", 21.55, -46.0, base + 4.19, .28, 4.67, .76, chamfer=.12)
    box(zone, "Metal framing behind text", "brass", 21.397, -46.0, base + 4.19, .065, 4.49, .66, chamfer=.023)
    box(zone, "Text mat", "darkOak", 21.350, -46.0, base + 4.19, .035, 4.33, .53, chamfer=.012)
    lettering(zone, "Exact title 月影换装室", "月影换装室", (21.32, -46, base + 4.2), .40, "west", "brightBrass")
    lettering(zone, "Night title lit in muted orchid", "月影换装室", (21.282, -46, base + 4.2), .40, "west", "litOrchid", season="night")
    # Low mansard perimeter is exactly 6.6 metres at the upper ridge.
    bottom = [(21.77, -52.18), (34.22, -52.18), (34.22, -39.82), (21.77, -39.82)]
    upper = [(23.10, -51), (32.91, -51), (32.91, -41), (23.10, -41)]
    mesh(zone, "Roof shaped four-sided slate and skylight surround", "slate",
         [(x, n, base + h) for h, corners in [(5.72, bottom), (6.60, upper)] for x, n in corners],
         [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)])
    for n in (-50.39, -41.61):
        box(zone, "Flat leaded dormer", "roofEdge", 28.0, n, base + 6.48, 3.1, 1.10, .23, chamfer=.07)
    for dx in (-.91, -.29, .29, .91):
        for delta in (-2.1, -1.39, -.69, 0, .69, 1.39, 2.1):
            box(zone, "Skylight lead pane separated by brass muntins", "blueGlass", 28 + dx, -46 + delta,
                base + 6.602, .53, .62, .033, chamfer=.017)
    for i, (x, n, yaw) in enumerate([(32.18, -49.3, -pi / 2), (32.18, -46, -pi / 2),
                                     (32.18, -42.7, -pi / 2)]):
        # Mirror walls are placed as three panels with inward facing outer returns.
        yaw += (i - 1) * .49
        vertical_frame(zone, "U mirror leaf " + str(i + 1), x, n, base + 1.56, 1.84, 2.65, yaw,
                       "brightBrass", "silverMirror", occlude=True)
        bounds("wardrobe mirror leaf " + str(i + 1), 31.47, 32.79, n - 1, n + 1, base, base + 2.92)
    for n in (-50.56, -41.46):
        rack_x = 26.70
        for x in (rack_x - 2.21, rack_x + 2.21):
            tube(zone, "Brass garment rack stands", "brass", [(x, n, base + .10), (x, n, base + 2.32)], .049)
            box(zone, "Rack wooden feet", "oak", x, n, base + .11, .26, 1.2, .13, chamfer=.04)
        tube(zone, "Brass hanging rail", "brass", [(rack_x - 2.35, n, base + 2.37), (rack_x + 2.35, n, base + 2.37)], .041)
        for i, tone in enumerate(["creamFabric", "burgundyDress", "darkFabric", "amberDress", "forestDress"]):
            x = rack_x - 1.7 + i * .83
            fashion_display(zone, "Visible textiles and patterned jacket sets", x, n, base + .108 + .08 * (i % 2),
                            tone, i % 3)
        bounds("wardrobe garment rack " + str(n), rack_x - 2.34, rack_x + 2.34, n - .57, n + .57,
               base, base + 2.39)
    lathe(zone, "Two-metre carpeted try-on dais", "felt", 28.77, -46, [(.98, base + .087), (1, base + .10),
          (1, base + .158)], 32)
    lathe(zone, "Dais chamfered brass footing", "brass", 28.77, -46, [(1.02, base + .09), (.998, base + .157)], 32)
    walk("wardrobe public floor", 22.00, 33.66, -51.66, -40.34, base + .09)
    walk("porch", 20.1, 22.34, -47.4, -44.59, base + .027)
    walk("fitting platform surface", 28.08, 29.46, -46.68, -45.32, base + .158)

    for i, (x, n) in enumerate([(24.0, -49.72), (24.0, -42.27), (30.55, -46.0)]):
        fashion_display(zone, "Three featured costume stands", x, n, base + .095,
                        ["forestDress", "amberDress", "burgundyDress"][i], i)
        bounds("costume display-" + str(i), x - .31, x + .31, n - .31, n + .31, base, base + 1.68)
    for i, n in enumerate((-48.3, -43.7)):
        x, yy = 19.8, base + 2.25
        tube(zone, "Two porch dress-rack lantern standards", "iron", [(x, n, base), (x, n, yy),
             (x, n - .54, yy), (x, n - .54, yy - .24)], .046)
        sconce(zone, "Porch glazed lantern", x, n - .37, yy - .36, inside=True)
        light("wardrobe-front-" + str(i), x, n - .63, yy - .4, 36, 9, "#ffc685", landmark=True)
        for j in range(4):
            x = 15.36 + j * 1.39
            lathe(zone, "Queue brass stand", "brass", x, n, [(.141, base), (.14, base + .05), (.033, base + .17),
                  (.033, base + .89), (.055, base + .96)], 8)
            if j:
                tube(zone, "Gently drooping velvet queue rope", "burgundyDress",
                     [(x - 1.39 + t * 1.39, n, base + .91 - .64 * t * (1 - t))
                      for t in np.linspace(0, 1, 7)], .026, 6)
        bounds("wardrobe queue barrier-" + str(i), 15.22, 19.67, n - .075, n + .075, base + .05, base + .96)
    box(zone, "Physical bilingual plaza-facing arrow post", "oak", 16.0, -43.04, base + 1.11, .15, .15, 2.21, chamfer=.03)
    vertical_frame(zone, "Wardrobe porch-wayfinding arrow", 15.961, -43.04, base + 2.11, 2.2, .48,
                   -pi / 2, "brass", "darkOak")
    lettering(zone, "Wardrobe wayfinding Chinese", "月影换装室", (15.89, -43.04, base + 2.13), .30, "west", "brightBrass")
    for i, (x, n) in enumerate([(26.0, -46.05), (30.8, -49.35), (30.8, -42.65)]):
        sconce(zone, "Dressing room indoor lighting fixtures", x, n, base + 3.56)
        light("wardrobe-interior-" + str(i), x, n, base + 3.27, 33, 6.5, "#ffc791", mode="both", day=17)


def main_street_stall(zone, shop_type):
    if shop_type in ("魔药铺", "月茶"):
        for j in range(14):
            x = -.99 + (j % 7) * .32 + rng.uniform(-.028, .027)
            h = 5.1 + (j // 7) * .57
            radius = .068 + (j % 4) * .012
            color = ["jadeInk", "blueInk", "brownInk", "warmGlass", "darkGlass"][j % 5]
            lathe(zone, "Display apothecary bottles and tea tins", color, x, -.19 - .035 * (j % 2),
                  [(radius, h), (radius, h + .15), (radius * .59, h + .20),
                   (radius * .44, h + .22), (radius * .42, h + .30)], 9)
            lathe(zone, "Visible bottle stoppers", "cork", x, -.19 - .035 * (j % 2),
                  [(radius * .48, h + .28), (radius * .48, h + .335)], 8)
    elif shop_type == "修表行":
        for j in range(8):
            x, h, r = -.9 + (j % 4) * .62, 5.29 + (j // 4) * .62, .13 + (j % 3) * .037
            frontal_disc(zone, "Tick shop clock rims", "brass", x, -.225, h, r, .048)
            frontal_disc(zone, "Tick shop enamel clock dials", "cream", x, -.273, h, r * .83, .02)
            tube(zone, "Fine three-dimensional clock hands", "iron", [(x + .032, -.306, h + .063),
                 (x, -.309, h), (x - .061, -.302, h - .018)], .011, 6)
    else:
        for j in range(11):
            x, h = -.94 + (j % 6) * .36, 5.16 + (j // 6) * .56
            a = .075 + (j % 4) * .021
            prism(zone, "Folded paper star sculpture", ["amberPaper", "creamFabric", "lilacPetal"][j % 3],
                  [(x + (a if k % 2 == 0 else a * .395) * cos(pi * k / 5),
                    h + (a if k % 2 == 0 else a * .395) * sin(pi * k / 5)) for k in range(10)],
                  -.32, -.172, axis="n")
    for h in (5.07, 5.64):
        box(zone, "Real recessed display shelf board", "oldOak", 0, -.09, h, 2.56, .55, .068, chamfer=.027)


def storefront(index, side, n):
    shop = {(-1, 0): "修表行", (1, 0): "魔药铺", (-1, 1): "纸扎铺", (1, 1): "月茶"}.get((side, index))
    zone = ("West " if side < 0 else "East ") + str(index + 1) + " — Main Street"
    x = side * 5.76
    body_width, body_depth = (7.04 + (index % 3) * .51, 5.35 + (.45 if side == 1 else 0))
    store_height = 5.30 + .55 * ((index + (side > 0)) % 3)
    top = FLOOR + store_height
    side_tone = ["plaster", "sandstone", "plaster", "pinkstone", "plaster"][index]
    base_top = FLOOR + 2.68
    room = (1.8 if (index + 1) % 2 == 0 else -1.85)
    box(zone, "Side walls behind dressed high street front", side_tone, 0, body_depth / 2,
        (FLOOR + top) / 2, body_width - .14, body_depth, top - FLOOR, chamfer=.045, occlude=True)
    box(zone, "Solid stone plinth and apron", "sandstone", 0, .095, FLOOR + .272, body_width + .17, .67, .56, chamfer=.075)
    masonry_wall(zone, "Layered textured upper storey limestone courses", -body_width / 2, body_width / 2,
                 .16, base_top, top - .089, .43, row=.49, width=1.26 if index % 2 else 1.52)
    for x0 in (-body_width / 2 + .17, body_width / 2 - .17):
        for i in range(9):
            h = FLOOR + .68 + i * (top - FLOOR - .68) / 9
            box(zone, "Interlocking corner quoins and narrow pilasters", "ashlar" if i % 2 else "cream",
                x0, -.105, h, .35 + (.23 if i % 2 else 0), .38, .288, chamfer=.054)
    box(zone, "Styled oak floor band", "darkOak", 0, -.092, base_top + .11, body_width + .13, .44, .23, chamfer=.047)
    box(zone, "Thin projecting stone shelf course", "cream", 0, -.153, base_top + .27, body_width + .21, .39, .13,
        chamfer=.046)
    span = 1.15 if body_width < 7.9 else 1.47
    for sep in (-1, 0, 1):
        if sep or index % 2:
            arch_window(zone, "Upper rectangular-to-arch casements", sep * (body_width / 2 - 1.36), -.08,
                        base_top + .67, span if sep else 1.06, store_height * .39)
    vertical_frame(zone, "Solid carved timber porch entrance", room, -.20, FLOOR + 1.20, 1.24, 2.08, 0,
                   "oak", "darkOak")
    for xx in (room - .41, room + .032, room + .40):
        box(zone, "Raised oak door panels", "oldOak", xx, -.28, FLOOR + 1.36, .37, .103, 1.09, chamfer=.033)
    ellipsoid(zone, "Solid bronze door handle", "brass", room + .455, -.371, FLOOR + 1.21, .034, .051, .039, steps=8)
    arch_window(zone, "Single lantern fanlight over shop door", room, -.23, FLOOR + 2.13, 1.13, .52)
    if shop:
        box(zone, "Inset dark shop-display background", "darkOak", 0, -.104, FLOOR + 1.44, 2.68, .11, 1.77,
            chamfer=.039)
        for delta in (-1.34, 1.34):
            box(zone, "Deep shopfront glazing jambs", "oak", delta, -.21, FLOOR + 1.44, .103, .22, 1.87, chamfer=.022)
        for hh in (.51, 2.38):
            box(zone, "Projecting glazing sill and lintel", "oak", 0, -.21, FLOOR + hh, 2.81, .25, .10,
                chamfer=.022)
        main_street_stall(zone, shop)
        box(zone, "Machined brass frame on Chinese shop fascia", "brass", 0, -.31, base_top + .69,
            2.92, .24, .62, chamfer=.079)
        box(zone, "Carved dark sign bed", "darkOak", 0, -.453, base_top + .69, 2.77, .086, .49,
            chamfer=.052)
        lettering(zone, "Carved fascia glyphs", shop, (0, -.508, base_top + .69), .352, "south", "brightBrass")
        lettering(zone, "Lit fascia glyphs", shop, (0, -.542, base_top + .69), .352, "south",
                  "litGold", season="night")
    else:
        for xx in (-.73, .73):
            arch_window(zone, "Large lower facade units", xx, -.075, FLOOR + .69, 1.18, 1.95)

    reach = body_width / 2 + .24
    ridge = top + 1.62 + (.24 if index % 2 else 0)
    corners = [(-reach, -.28, top), (reach, -.28, top), (reach, body_depth + .19, top),
               (-reach, body_depth + .19, top), (0, -.28, ridge), (0, body_depth + .19, ridge)]
    mesh(zone, "Shingled pitched slate with closed timber tympanum", "slate", corners,
         [(0, 3, 2, 1), (0, 1, 4), (3, 5, 2), (1, 2, 5, 4), (4, 5, 3, 0)])
    roof_tones = ["slate", "roofEdge", "slateAccent"]
    for side_roof in (-1, 1):
        for k in range(9):
            t = k / 9
            tx = side_roof * reach * (1 - t)
            hz = top + (ridge - top) * t + .046
            for j in range(12):
                tweak = -.10 if k % 2 else .08
                nn = -.21 + (body_depth + .27) * (j + .5) / 12 + tweak
                corners = [(tx, nn - .246, hz), (tx, nn + .246, hz),
                           (tx - side_roof * reach * .106, nn + .246, hz + (ridge - top) * .106),
                           (tx - side_roof * reach * .106, nn - .246, hz + (ridge - top) * .106)]
                corners += [(vx, vn, vh - .035) for vx, vn, vh in corners]
                faces = [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5),
                         (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
                mesh(zone, "Individual staggered raised slate roof tiles", roof_tones[(k * 9 + j * 4) % 12 % 3]
                     if j % 9 == 0 else "slate", corners, faces)
    tube(zone, "Copper roof ridge capping", "roofEdge", [(0, -.35, ridge + .04), (0, body_depth + .24, ridge + .04)],
         .09, 8)
    tube(zone, "Raked oak underside roof edge", "darkOak", [(-reach, -.33, top), (0, -.33, ridge + .03),
         (reach, -.33, top)], .09, 8)
    if index % 2 == 0:
        for j in range(7):
            box(zone, "Square chimneys with capped lintel", "sandstone", side * 1.9, 3.56, top + .70 + .29 * j,
                .63 + .17 * (j == 6), .61 + .19 * (j == 6), .268, chamfer=.05)

    sconce(zone, "Street shop wall sconce", body_width * .33, -.41, FLOOR + 2.38)
    # Transform the editable storefront from its local south-facing frame onto either side of the street.
    for key, buffer in batches.items():
        if key[0] == zone:
            buffer.vertices = [(x + side * local_n, n - side * local_x, z) for local_x, local_n, z in buffer.vertices]

    endpoint = x + side * body_depth
    bounds(zone.split(" — ")[0], min(x, endpoint), max(x, endpoint),
           n - body_width / 2, n + body_width / 2, FLOOR, top)
    if shop:
        light("storefront-" + str(side) + "-" + str(index), x - side * .65, n, FLOOR + 2.72, 41, 10,
              "#ffd097")


def main_street():
    for index, n in enumerate((112, 124, 136, 148, 160)):
        for side in (-1, 1):
            storefront(index, side, n)
        zone = "Street overhead sweeps"
        for side in (-1, 1):
            x = side * 5.37
            lathe(zone, "Iron lantern support poles with flared plinth", "iron", x, n,
                  [(.22, FLOOR), (.22, FLOOR + .13), (.108, FLOOR + .28), (.078, FLOOR + 6.85),
                   (.115, FLOOR + 6.93)], 9)
            lathe(zone, "Ball brass anchor caps", "brass", x, n, [(.087, FLOOR + 6.89), (.111, FLOOR + 6.97),
                  (.073, FLOOR + 7.08)], 8)
            bounds("street string post " + str(side) + "-" + str(index), x - .18, x + .18, n - .18, n + .18,
                   FLOOR, FLOOR + 7.08)
        points = [(px, n + .13 * sin(i * pi / 20), FLOOR + 5.21 + 1.69 * (px / 5.37) ** 2)
                  for i, px in enumerate(np.linspace(-5.37, 5.37, 21))]
        tube(zone, "Exact twelve metre spacing for five draped physical cables", "iron", points, .024, 7)
        for j, px in enumerate(np.linspace(-5.11, 5.11, 17)):
            hh = FLOOR + 5.21 + 1.69 * (px / 5.37) ** 2
            nn = n + .11 * sin(pi * j / 16)
            lathe(zone, "Metal lamp sockets", "iron", px, nn, [(.041, hh - .13), (.046, hh - .03), (.036, hh + .027)], 8)
            ellipsoid(zone, "Good weather white-white light bulbs", "creamFabric", px, nn, hh - .175, .054, .054, .093,
                      steps=8, season="day")
            ellipsoid(zone, "Warm moon-white evening light bulbs", "litGold", px, nn, hh - .175, .054, .054, .093,
                      steps=8, season="night")
        light("street-string-" + str(index), 0, n, FLOOR + 4.65, 61, 13, "#ffd9a5")


def group_collection(zone, season):
    scene = bpy.context.scene
    key = (zone, season)
    if key not in collections:
        parent_key = (zone, "ROOT")
        if parent_key not in collections:
            terrain = bpy.data.collections.new(zone)
            scene.collection.children.link(terrain)
            collections[parent_key] = terrain
        parent = collections[parent_key]
        group = bpy.data.collections.new(zone + " / " + season.title())
        parent.children.link(group)
        collections[key] = group
    return collections[key]


def mesh_objects():
    for (zone, part, season, occlude, shadow), buffer in batches.items():
        if not buffer.vertices:
            continue
        name = zone + " / " + part
        data = bpy.data.meshes.new(name)
        data.from_pydata(buffer.vertices, [], buffer.faces)
        valid_before = data.validate(verbose=False)
        if valid_before:
            raise ValueError("Created invalid topology: " + name)
        data.update()
        obj = bpy.data.objects.new(name, data)
        obj["season"] = season
        obj["construction_zone"] = zone
        obj["runtime_camera_occluder"] = occlude
        obj["cast_shadow"] = shadow
        group_collection(zone, season).objects.link(obj)
        indices = {}
        for label in dict.fromkeys(buffer.mats):
            indices[label] = len(indices)
            data.materials.append(materials[label])
        for poly, label, smooth in zip(data.polygons, buffer.mats, buffer.smooth):
            poly.material_index = indices[label]
            poly.use_smooth = smooth
        uv = data.uv_layers.new(name="Tileable PBR UV")
        uv_values = np.empty((len(data.loops), 2), dtype=np.float32)
        for poly in data.polygons:
            # Meter-based face projection keeps material scale consistent across modular courses.
            abs_normal = [abs(v) for v in poly.normal]
            dominant = max(range(3), key=lambda axis: abs_normal[axis])
            axes = ((1, 2), (0, 2), (0, 1))[dominant]
            denom = 1.2 if buffer.mats[poly.index] == "oak" else 1.75
            for li in poly.loop_indices:
                pos = data.vertices[data.loops[li].vertex_index].co
                uv_values[li] = [pos[axes[0]] / denom, pos[axes[1]] / denom]
        uv.uv.foreach_set("vector", uv_values.ravel())
        if len(data.vertices) > 72000 and zone == "Gate":
            print(name, "contains", len(data.vertices), "vertices", flush=True)


def mark_seasons():
    # Blender's exporter serializes objects, not Collection custom properties.
    for (zone, season), collection in sorted(collections.items()):
        if season == "ROOT":
            continue
        parent = bpy.data.objects.new(zone + " " + season.title(), None)
        parent["season"] = season
        parent["construction_zone"] = zone
        collection.objects.link(parent)
        for obj in list(collection.objects):
            if obj != parent:
                obj.parent = parent


def final_layout():
    model = RUNTIME / "entrance.glb"
    source = SOURCE / "entrance-editable.blend"
    wardrobe_data = {
        "bounds": {"minX": 22.06, "maxX": 33.67, "minY": FLOOR - .12, "maxY": FLOOR + 3.45,
                   "minZ": 40.32, "maxZ": 51.68},
        "position": [25.62, FLOOR + .09, 47.10],
        "door": [22.02, FLOOR + .027, 46.0],
        "landing": [23.3, FLOOR + .09, 46.0],
        "portal": [20.2, FLOOR + .027, 46.0],
        "yaw": -pi / 2,
        "directions": "入园广场东侧 · 朝广场开的拱门进店 · 靠近裁缝按 E 试穿",
    }
    editable_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    manifest = {
        "id": "main-park-entrance-v5", "coordinates": "Blender X east / Y north / Z elevation; game x,y,-north",
        "asset": {"id": "main-park-entrance-v5", "url": "/assets/world-v1/main-park-construction/entrance/entrance.glb",
                  "sha256": hashlib.sha256(model.read_bytes()).hexdigest(), "bytes": model.stat().st_size},
        "source": {"path": str(source.relative_to(ROOT)).replace("\\", "/"), "sha256": editable_hash,
                   "reference": "Main Park v5 / S01, S03, S07", "thirdParty": sources},
        "wardrobe": wardrobe_data,
        "lightMarkers": lights,
        "colliders": colliders,
        "walkSurfaces": surfaces,
        "nightColliders": night_colliders,
        "layout": {"entryGate": {"frontZ": 25, "crownY": 17.4, "clearWidth": 14,
                    "towers": [[-20.35, FLOOR, 19.25], [20.35, FLOOR, 19.25]]},
                   "eclipse": {"diameter": 6.4, "frameDiameter": 7.5, "gapDegrees": 60, "ringY": 18.6,
                               "shadowGap": .15, "frameDepth": .35, "innermostLightRadius": 2.94,
                               "innerLightWidth": .14, "kelvin": 2400, "minimumFrontVerticalClearance": 10.786},
                   "planter": {"center": [0, FLOOR, 45], "diameter": 12, "height": .44,
                               "edge": .15, "pumpkinImpHeight": 2.8, "pumpkinLamps": 6},
                   "wardrobe": {"extents": [12, 12, 6.6], "doorClearWidth": 2.84, "porch": [8, 6],
                                "mirrorPanels": 3, "costumeFixtures": 3},
                   "mainStreet": {"carriageway": 8, "pedestrianWidthEach": 1.5,
                                  "nightWarmStrings": 5, "streetStringInterval": 12,
                                  "streetStringNorth": [112, 124, 136, 148, 160],
                                  "shopNames": ["魔药铺", "修表行", "纸扎铺", "月茶"]}},
    }
    (RUNTIME / "layout.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    return manifest


def render_preview(scene):
    from mathutils import Quaternion
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = True
    try:
        compute = bpy.context.preferences.addons["cycles"].preferences
        compute.compute_device_type = "OPTIX"
        compute.refresh_devices()
        enabled = [d for d in compute.devices if d.type == "OPTIX"]
        if enabled:
            for device in compute.devices:
                device.use = device in enabled
            scene.cycles.device = "GPU"
    except (KeyError, TypeError, ValueError, RuntimeError):
        pass
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1440, 900, 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    preview = bpy.data.collections.new("Render verification lighting — local")
    scene.collection.children.link(preview)

    def camera_at(location, target, lens):
        camera = bpy.data.cameras.new("Play-height preview")
        holder = bpy.data.objects.new("Play-height preview", camera)
        preview.objects.link(holder)
        holder.location = location
        holder.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
        camera.lens = lens
        camera.clip_end = 550
        scene.camera = holder

    floor = bpy.data.meshes.new("Neutral adjacent surroundings proxy")
    floor.from_pydata([(-170, -140, FLOOR - .015), (170, -140, FLOOR - .015),
                      (170, 345, FLOOR - .015), (-170, 345, FLOOR - .015)], [], [(0, 1, 2, 3)])
    floor.update()
    surrounding = bpy.data.objects.new("Neutral adjacent surroundings proxy", floor)
    floor.materials.append(materials["mortar"])
    layer = floor.uv_layers.new(name="Preview ground UV")
    for i, item in enumerate(layer.uv):
        item.vector = [(0, 0), (340 / 3, 0), (340 / 3, 485 / 3), (0, 485 / 3)][i]
    preview.objects.link(surrounding)

    def light_at(name, light_type, location, color, power, size, rot=None):
        data = bpy.data.lights.new(name=name, type=light_type)
        data.color = rgba(color)[:3]
        data.energy = power
        if light_type == "POINT":
            data.shadow_soft_size = size
        if light_type == "AREA":
            data.shape = "DISK"
            data.size = size
        obj = bpy.data.objects.new(name, data)
        preview.objects.link(obj)
        obj.location = location
        if rot is not None:
            obj.rotation_euler = rot
        return data

    world = bpy.data.worlds.new("Preview exterior atmosphere")
    world.use_nodes = True
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    sun = light_at("Sun and directional sky", "SUN", (0, 0, 35), "fff1db", 1.75, 1, (.54, -.48, -1.1))
    fill = light_at("Wardrobe skylight preview fill", "AREA", (28, -46, FLOOR + 5.4), "fff1db", 310, 4.55)
    lamps = [light_at(item["id"], "POINT", (x, -z, y), item["color"], item["candela"] * 7, .28)
             for item in lights for x, y, z in [item["position"]]]
    preview_angles = [
        ("entry-day", "day", (8, -66, FLOOR + 1.65), (0, -24.4, 13.4), 25),
        ("entry-night", "night", (8, -66, FLOOR + 1.65), (0, -24.4, 13.4), 25),
        ("wardrobe-west-day", "day", (12.8, -46, FLOOR + 1.65), (28, -46, FLOOR + 2.6), 32),
        ("wardrobe-interior-day", "day", (23.22, -46, FLOOR + 1.65), (32, -46, FLOOR + 1.7), 24),
        ("main-street-night", "night", (0, 103.5, FLOOR + 1.65), (0, 160, FLOOR + 4.32), 24),
    ]
    for label, mode, location, target, lens in preview_angles:
        for (zone, season), collection in collections.items():
            if season in ("day", "night"):
                collection.hide_render = season != mode
        day = mode == "day"
        bg.inputs["Color"].default_value = rgba("b8c9e2" if day else "304769")
        bg.inputs["Strength"].default_value = .58 if day else .28
        sun.energy = 1.85 if day else .50
        sun.color = rgba("fff1db" if day else "9cbcf2")[:3]
        fill.energy = 310 if day else 120
        for marker, data in zip(lights, lamps):
            data.energy = (marker["dayCandela"] if day else marker["candela"]) * 9
        camera_at(location, target, lens)
        scene.render.filepath = str(REVIEW / (label + ".png"))
        bpy.ops.render.render(write_still=True)


def build():
    for directory in (SOURCE, RUNTIME, REVIEW):
        directory.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Main Park v5 — entrance, wardrobe and Twilight Street"
    bpy.context.preferences.filepaths.save_version = 0
    palette()
    gate()
    planter()
    wardrobe()
    main_street()
    mesh_objects()
    mark_seasons()
    bpy.context.view_layer.update()
    # Select positively exported authored geometry; any importer-only collection is separate.
    bpy.ops.object.select_all(action="DESELECT")
    for (zone, season), group in collections.items():
        if season != "ROOT":
            for obj in group.objects:
                obj.select_set(True)
    # Useful starting view for a human editing the staged source.
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active.region_3d
                space.view_distance = 82
                space.view_location = (0, -30, 8)
                space.view_rotation = Quaternion((.81, .59, .035, .045))
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / "entrance-editable.blend"), compress=True)
    glb = RUNTIME / "entrance.glb"
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format="GLB", use_selection=True,
                              export_extras=True, export_yup=True, export_apply=True,
                              export_texcoords=True, export_normals=True, export_materials="EXPORT",
                              export_animations=False, export_cameras=False, export_lights=False)
    final_layout()
    total = {"objects": 0, "vertices": 0, "triangles": 0}
    for obj in bpy.context.selected_objects:
        if obj.type != "MESH":
            continue
        total["objects"] += 1
        total["vertices"] += len(obj.data.vertices)
        obj.data.calc_loop_triangles()
        total["triangles"] += len(obj.data.loop_triangles)
    (REVIEW / "geometry-summary.json").write_text(json.dumps(total, indent=2) + "\n", encoding="utf8")
    print("ENTRANCE: saved", glb, total, flush=True)
    if "--" in sys.argv and "--preview" in sys.argv[sys.argv.index("--") + 1:]:
        render_preview(scene)


if __name__ == "__main__":
    from mathutils import Quaternion
    build()
