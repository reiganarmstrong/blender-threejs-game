"""Build the wonders of the later forest: the moonwhale, the great wheel, vines, wind and thorns.

Coordinates are X right, Y up, Z toward camera. Each mesh carries linear vertex colours
whose alpha says how brightly that spot shines by itself, so one draw covers both
bark and blossom.
"""
import random
import sys
from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))

parts = []


def rgb(code):
    return tuple(((int(code[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4))


def mix(a, b, t):
    a, b = [rgb(c) if isinstance(c, str) else c for c in (a, b)]
    t = max(0, min(1, t))
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def smooth(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def spline(knots, x):
    """Read a smooth curve through (x, value) knots."""
    if x <= knots[0][0]:
        return knots[0][1]
    for i in range(len(knots) - 1):
        (x0, a), (x1, b) = knots[i], knots[i + 1]
        if x <= x1:
            before, after = knots[max(0, i - 1)], knots[min(len(knots) - 1, i + 2)]
            m0 = (b - before[1]) / (x1 - before[0]) * (x1 - x0)
            m1 = (after[1] - a) / (after[0] - x0) * (x1 - x0)
            t = (x - x0) / (x1 - x0)
            return (2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * m0 + (3 * t**2 - 2 * t**3) * b + (t**3 - t**2) * m1
    return knots[-1][1]


def through(points, steps=6):
    """Points along a smooth curve through the given ones."""
    rows = [(i, p) for i, p in enumerate(points)]
    axes = [[(i, p[k]) for i, p in rows] for k in range(len(points[0]))]
    n = (len(points) - 1) * steps
    return [tuple(spline(a, i / steps) for a in axes) for i in range(n + 1)]


class Part:
    def __init__(self, name, at=(0, 0, 0), parent=None):
        self.name, self.at, self.parent = name, at, parent
        self.verts, self.faces, self.colors = [], [], []
        parts.append(self)

    def grid(self, rows, color, closed=False, caps=False):
        """Stitch rows of points. `color` is (r, g, b, glow) or a function of row, column and point."""
        start, n = len(self.verts), len(rows[0])
        for i, row in enumerate(rows):
            for j, p in enumerate(row):
                self.verts.append(tuple(p))
                self.colors.append(color(i, j, p) if callable(color) else color)
        for i in range(len(rows) - 1):
            for j in range(n if closed else n - 1):
                a, b = start + i * n + j, start + i * n + (j + 1) % n
                self.faces.append((a, a + n, b + n, b))
        if caps:
            self.faces.append(tuple(range(start, start + n)))
            self.faces.append(tuple(reversed(range(len(self.verts) - n, len(self.verts)))))

    def tube(self, points, dark, light=None, n=8, glow=0, flute=0.0, steps=5, tip=None):
        """A limb through (x, y, z, radius) knots, lit from above, with an optional fluted bark."""
        pts = through(points, steps) if steps > 1 else points
        light = light or dark
        centers = [Vector(p[:3]) for p in pts]
        axis = Vector((0, 0, 1))
        rows, tones = [], []
        for i, p in enumerate(pts):
            along = (centers[min(i + 1, len(pts) - 1)] - centers[max(0, i - 1)]).normalized()
            if abs(along.dot(axis)) > 0.98:
                axis = Vector((1, 0, 0))
            side = along.cross(axis).normalized()
            axis = side.cross(along).normalized()
            row, tone = [], []
            for j in range(n):
                a = 2 * pi * j / n
                ridge = flute * (sin(5 * a + i * 0.33) + 0.6 * sin(3 * a - i * 0.21))
                out = axis * cos(a) + side * sin(a)
                row.append(centers[i] + out * max(0.0005, p[3]) * (1 + ridge))
                c = mix(dark, light, 0.35 + 0.5 * out.y + 0.16 * out.z + 2.2 * ridge)
                if tip:
                    c = mix(c, tip, smooth(0.45, 1, i / (len(pts) - 1)))
                tone.append((*c, glow))
            rows.append(row)
            tones.append(tone)
        self.grid(rows, lambda i, j, p: tones[i][j], True, True)

    def petal(self, root, along, up, width, base, tip, glow=(0, 0), cup=0.2, bend=0.0, rows=6, point=0.6, vein=0.3, fine=True):
        """A creased blade. `along` carries its length, `bend` curls it back over `up`."""
        root, along = Vector(root), Vector(along)
        length = along.length
        along = along.normalized()
        side = along.cross(Vector(up)).normalized()
        up = side.cross(along).normalized()
        grid, tones = [], []
        for i in range(rows + 1):
            t = i / rows
            w = width * max(0.004, sin(pi * t**point)) if 0 < t < 1 else width * 0.02
            mid = root + along * (t * length) + up * (bend * length * t * t)
            row, tone = [], []
            for k in (-1, -0.55, 0, 0.55, 1) if fine else (-1, 0, 1):
                row.append(mid + side * (w * k) + up * (cup * w * k * k))
                c = mix(base, tip, t)
                c = mix(c, (0, 0, 0), vein * (0.55 if abs(k) == 0.55 else 0) + (0.12 if k < 0 else 0))
                tone.append((*c, glow[0] + (glow[1] - glow[0]) * t))
            grid.append(row)
            tones.append(tone)
        self.grid(grid, lambda i, j, p: tones[i][j])

    def blob(self, at, size, dark, light=None, glow=0, n=8, normal=None):
        """An ellipsoid. With a normal, its third radius is measured along that direction."""
        light = light or dark
        at = Vector(at)
        w = Vector(normal or (0, 0, 1)).normalized()
        u = (Vector((0, 1, 0)) if abs(w.y) < 0.9 else Vector((1, 0, 0))).cross(w).normalized()
        v = w.cross(u)
        rows = []
        m = max(3, n // 2)
        for i in range(m + 1):
            a = pi * (0.004 + 0.992 * i / m)
            rows.append([at + (u * cos(2 * pi * j / n) * size[0] + v * sin(2 * pi * j / n) * size[1]) * sin(a) + w * cos(a) * size[2] for j in range(n)])
        self.grid(rows, lambda i, j, p: (*mix(dark, light, 0.5 + 0.5 * (p[1] - at.y) / max(size)), glow), True, True)

    def flower(self, at, normal, r, base, tip, heart="FFF6C8", n=5, glow=0.35, turn=0.0, lift=0.45):
        at, w = Vector(at), Vector(normal).normalized()
        u = (Vector((0, 1, 0)) if abs(w.y) < 0.9 else Vector((1, 0, 0))).cross(w).normalized()
        v = w.cross(u)
        for i in range(n):
            a = turn + 2 * pi * i / n
            out = u * cos(a) + v * sin(a)
            self.petal(at, (out + w * lift) * r, w, r * 0.42, base, tip, (glow * 0.4, glow), 0.3, -0.18, 4, 0.75, 0.12, r > 0.2)
        self.blob(at + w * r * 0.16, (r * 0.24,) * 3, heart, glow=1, n=6)

    def fern(self, root, dx, dz, h, dark, light, glow=0.0, pairs=11):
        """An arching frond with paired leaflets that shrink toward the tip."""
        root = Vector(root)
        spine = [root + Vector((dx * h * (0.35 * t + 0.65 * t * t), h * (1.75 * t - 0.95 * t * t), dz * h * t)) for t in (i / pairs for i in range(pairs + 1))]
        self.tube([(*p, 0.022 * h * (1 - 0.85 * i / pairs)) for i, p in enumerate(spine)], dark, light, 4, steps=1)
        for i in range(1, pairs):
            t = i / pairs
            along = (spine[i + 1] - spine[i - 1]).normalized()
            across = along.cross(Vector((0, 0, 1))).normalized()
            reach = h * (0.34 * sin(pi * min(1, t * 0.9 + 0.12)) + 0.03)
            for s in (-1, 1):
                d = across * s * 0.85 + along * 0.5 + Vector((0, -0.12, 0.3))
                self.petal(spine[i], d.normalized() * reach, (0, 0, 1), reach * 0.17, dark, mix(dark, light, 0.4 + 0.6 * t), (0, glow), 0.2, -0.2, 3, 0.7, fine=False)

    def finish(self, nodes):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([(x, -z, y) for x, y, z in self.verts], [], self.faces)
        paint = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for v, c in zip(paint.data, self.colors):
            v.color = c
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        obj = nodes[self.name] = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        x, y, z = self.at
        obj.location = (x, -z, y)
        obj.parent = nodes[self.parent.name] if self.parent else None


def wheel(rand):
    # A rose window grown from roots. Twelve spiral ribs carry two rings of living petals.
    turning = Part("Wheel")
    bark, lit, moss, sap = "2A1533", "A06A72", "4B8F6B", "FFD98A"
    R = 4.55
    for ring, (r, w) in enumerate([(R, 0.24), (R - 0.34, 0.1), (2.55, 0.15), (1.1, 0.2)]):
        for k in range(3 if ring < 3 else 2):
            pts = []
            for i in range(73):
                a = 2 * pi * i / 72
                twist = 5 * a if ring < 2 else 3 * a
                off = w * 0.75
                pts.append(((r + off * cos(twist + k * 2.09)) * cos(a), (r + off * cos(twist + k * 2.09)) * sin(a), off * sin(twist + k * 2.09), w * (0.72 + 0.16 * sin(a * 7 + k))))
            turning.tube(pts, bark, lit, 9, flute=0.06, steps=1)
    for i in range(12):
        a = i * pi / 6
        for hand in (1, -1):
            pts = []
            for u in (0, 0.25, 0.5, 0.75, 1):
                r = 0.9 + (R - 0.9) * u
                b = a + hand * 0.52 * sin(pi * u * 0.5) * (1 if hand > 0 else 0.55)
                pts.append((r * cos(b), r * sin(b), 0.1 * hand + 0.13 * sin(pi * u), (0.2 if hand > 0 else 0.1) * (1 - 0.35 * u) + 0.02))
            turning.tube(pts, bark, lit, 7, flute=0.07)
        # Buds and moss where the ribs meet the rim.
        b = a + 0.52
        at = Vector((cos(b), sin(b), 0)) * (R - 0.02)
        turning.flower(at + Vector((0, 0, 0.3)), (0.2 * cos(b), 0.2 * sin(b), 1), 0.36, "D8559E", "FFC6E4", sap, 6, 0.6, b)
        for j in range(9):
            c = b + (j - 4) * 0.055 + rand.uniform(-0.02, 0.02)
            out = Vector((cos(c), sin(c), 0))
            turning.petal(out * (R + 0.18) + Vector((0, 0, 0.1)), out * rand.uniform(0.24, 0.5) + Vector((0, 0, rand.uniform(0, 0.25))), (0, 0, 1), 0.07, "24584F", "8FE0A5", (0, 0.12), rows=3)
    turning.blob((0, 0, 0.1), (0.62, 0.62, 0.4), bark, lit, n=20)
    for i in range(16):
        a = i * pi / 8
        turning.petal((0.3 * cos(a), 0.3 * sin(a), 0.36), (0.95 * cos(a), 0.95 * sin(a), 0.42), (0, 0, 1), 0.2, "E0609C", "FFD9EC", (0.45, 0.85), 0.4, 0.12)
    for i in range(10):
        a = i * pi / 5 + 0.2
        turning.petal((0.12 * cos(a), 0.12 * sin(a), 0.46), (0.52 * cos(a), 0.52 * sin(a), 0.5), (0, 0, 1), 0.15, "FFB3D2", "FFF3E0", (0.7, 1), 0.4, 0.2)
    turning.blob((0, 0, 0.6), (0.24, 0.24, 0.2), "FFD060", "FFF9D8", 1, 12)

    # The panes. Their alpha is how much light passes, and the runtime lets it breathe.
    glass = Part("WheelGlass")
    for i in range(12):
        a = i * pi / 6
        for r0, r1, w, base, tip, turn in [(1.2, 2.5, 0.36, "7B2A8E", "FF9BD0", -0.045), (2.6, 4.35, 0.72, "39206F", "B77BFF", 0.2), (2.65, 3.7, 0.36, "C2407F", "FFC58F", 0.18)]:
            b = a + turn
            z = 0.05 if w > 0.5 else 0.12
            out = Vector((cos(b), sin(b), 0))
            glass.petal(out * r0 + Vector((0, 0, z)), out * (r1 - r0), (0, 0, 1), w, base, tip, (0.55, 1), 0.12, 0, 8, 0.85, 0.35)
    # A slow outer water lily behind the rim makes it feel far larger than its leaves.
    corona = Part("Corona")
    for layer, (n, r, length, w, z, base, tip) in enumerate([(18, 3.7, 3.7, 0.78, -0.55, "2B164F", "9358D8"), (18, 3.6, 2.9, 0.62, -0.25, "4A1C66", "E287D4"), (18, 3.7, 1.75, 0.4, 0, "7A2A6C", "FFC2B0")]):
        for i in range(n):
            a = 2 * pi * (i + 0.5 * (layer % 2)) / n
            out = Vector((cos(a), sin(a), 0))
            corona.petal(out * r + Vector((0, 0, z)), out * length * rand.uniform(0.94, 1.06), (0, 0, 1), w, base, tip, (0.1, 0.42), 0.35, 0.1, 8, 0.8, 0.3)

    # The stem climbs out of the valley and holds the axle in a fork of old wood.
    stem = Part("WheelStem")
    for k in range(4):
        pts = []
        for y in (-34, -26, -18, -11, -6, -2.5, -0.4):
            a = y * 0.21 + k * pi / 2
            r = spline([(-34, 2.9), (-18, 1.5), (-8, 0.85), (0, 0.42)], y)
            pts.append((r * cos(a) + 0.9 * sin(y * 0.16), y, r * sin(a) * 0.8, 0.45 + 0.5 * r))
        stem.tube(pts, "160B22", "6E4A66", 14, flute=0.09, steps=9)
    for s in (-1, 1):
        stem.tube([(s * 0.2, -4.4, 0, 0.7), (s * 1.5, -2.6, -0.1, 0.52), (s * 1.75, -0.6, -0.05, 0.36), (s * 0.95, 0.75, 0, 0.24), (s * 0.05, 0.75, 0.05, 0.13)], "1C0E2A", "7C5670", 11, flute=0.09)
        for y in (-7, -12, -17):
            x = 0.9 * sin(y * 0.16)
            stem.tube([(x, y - 1.5, 0, 0.5), (x + s * 2, y + 0.2, 0.2, 0.3), (x + s * 3.9, y + 0.5, 0.3, 0.14), (x + s * 5.4, y + 1.5, 0.1, 0.02)], "160B22", "6E4A66", 9, flute=0.08)
            for j in range(9):
                u = 1.3 + j * 0.45
                stem.petal((x + s * u, y + 0.3, 0.3), (s * rand.uniform(0.2, 0.7), rand.uniform(0.3, 0.9), rand.uniform(0, 0.4)), (0, 0, 1), 0.16, "1F3F4B", "72C7A4", (0, 0.06))
    for j in range(70):
        y = rand.uniform(-15, -1)
        r = spline([(-34, 3.4), (-18, 2.2), (-8, 1.45), (0, 0.9)], y)
        a = rand.uniform(0.15, pi - 0.15)
        stem.petal((r * cos(a) + 0.9 * sin(y * 0.16), y, r * sin(a) * 0.9), (cos(a) * 0.35, rand.uniform(-0.6, 0.1), 0.25), (0, 0.4, 1), 0.13, "1F3F4B", mix("2D7A68", "8FE0A5", rand.random()), (0, 0.05))

    # One leaf, broad and level, hung from its own gimbal so it never tips her off.
    pad = Part("Pad")
    rows = []
    for i in range(9):
        r = i / 8
        row = []
        for j in range(49):
            a = pi * (0.5 + 0.035) + 2 * pi * (1 - 0.035) * j / 48
            lip = 0.14 * smooth(0.86, 1, r) + 0.022 * sin(9 * a) * r
            row.append((1.56 * r * cos(a), -0.05 + lip - 0.05 * (1 - r) , 1.02 * r * sin(a) * -1))
        rows.append(row)
    pad.grid(rows, lambda i, j, p: (*mix(mix("1D6B58", "7FE6A0", 0.25 + i / 11), "D8FFC0", 0.55 * (j % 6 == 0) + 0.35 * (i == 8)), 0.1 + 0.3 * (i >= 7) + 0.2 * (j % 6 == 0)))
    under = [[(x, y - 0.012 - 0.3 * (1 - (i / 8) ** 2), z) for x, y, z in row] for i, row in enumerate(rows)]
    pad.grid(under, lambda i, j, p: (*mix("3B1C55", "B0508E", i / 8), 0.12 * (j % 6 == 0)))
    pad.tube([(0, -0.3, 0, 0.1), (0.05, -0.75, -0.4, 0.085), (0, -0.55, -1.15, 0.1), (0, -0.02, -1.7, 0.12)], bark, lit, 8, flute=0.08)
    pad.flower((1.28, 0.1, 0.55), (0.3, 1, 0.3), 0.24, "E0609C", "FFD9EC", sap, 6, 0.7)
    for s in (-1, 1):
        for k in range(4):
            x = s * (0.45 + 0.28 * k)
            pad.tube([(x, -0.14, 0.75 - 0.1 * k, 0.018), (x + 0.03, -0.45, 0.76 - 0.1 * k, 0.012), (x, -0.62 - 0.13 * (k % 2), 0.76 - 0.1 * k, 0.004)], "2D7A68", "8FE0A5", 4, steps=3)
            pad.blob((x, -0.67 - 0.13 * (k % 2), 0.76 - 0.1 * k), (0.045, 0.075, 0.045), "FFC46B", "FFF6C8", 1, 6)


def vine(rand):
    # The bough sags between two trunks out of sight, so every vine hangs from something real.
    # Both arms climb past the top of a tall phone's view.
    bough = Part("Bough")
    dark, lit = "1B1030", "8A5C72"
    bough.tube([(-11.6, 27, -3.4, 0.62), (-10.8, 16, -2.9, 0.8), (-8.5, 7.5, -2.2, 0.8), (-5.6, 4.2, -1.5, 0.72), (-3, 1.45, -0.8, 0.52), (-0.6, 0.35, -0.3, 0.42), (1.6, 0.62, -0.5, 0.36), (4.2, 2.6, -1.1, 0.33), (6.6, 6.8, -1.8, 0.35), (8.7, 15.5, -2.4, 0.4), (9.3, 27, -2.9, 0.4)], dark, lit, 16, flute=0.1, steps=9)
    bough.tube([(-5.4, 4.3, -1.3, 0.3), (-3.1, 2.1, -0.35, 0.2), (-1.2, 0.55, 0.1, 0.16), (0.2, 0.05, 0.1, 0.17), (0.9, 0.42, 0.05, 0.13), (2.6, 1.3, -0.3, 0.1), (4.4, 3.4, -0.8, 0.03)], dark, lit, 9, flute=0.12, steps=8)
    bough.tube([(-1.6, 0.8, -0.2, 0.22), (-1.9, 2.2, 0.2, 0.15), (-1.2, 3.6, 0.3, 0.1), (-1.5, 5.6, 0.1, 0.03)], dark, lit, 8, flute=0.1)
    # The knot the vine is tied with.
    for k in range(4):
        pts = [(0.24 * cos(a) * (1 + 0.1 * k) + 0.03 * k - 0.05, 0.13 + 0.16 * k - 0.2 + 0.06 * sin(a), -0.12 + 0.55 * sin(a), 0.07) for a in (2 * pi * i / 16 for i in range(17))]
        bough.tube(pts, "2F5C4C", "A8E08F", 6, steps=1)
    leaf = [("2A2450", "C76BA0"), ("33295E", "E89A84"), ("24304F", "6FBF9A"), ("3A2358", "F3B684")]
    line = through([(-11.6, 27, -3.4), (-10.8, 16, -2.9), (-8.5, 7.5, -2.2), (-5.6, 4.2, -1.5), (-3, 1.45, -0.8), (-0.6, 0.35, -0.3), (1.6, 0.62, -0.5), (4.2, 2.6, -1.1), (6.6, 6.8, -1.8), (8.7, 15.5, -2.4), (9.3, 27, -2.9)], 24)
    for x, y, z in line:
        for k in range(5):
            a = rand.uniform(0, 2 * pi)
            reach = rand.uniform(0.35, 0.95)
            back = rand.uniform(-0.5, 0.5)
            c = rand.choice(leaf)
            lift = 0.3 if rand.random() < 0.7 else -0.3
            bough.petal((x + rand.uniform(-0.2, 0.2), y + lift, z + back), (cos(a) * reach, abs(sin(a)) * reach * (1 if lift > 0 else -0.8), back * 0.9), (0, 0.4, 1), reach * 0.2, c[0], mix(c[0], c[1], rand.uniform(0.35, 1)), (0, 0.06), bend=-0.22, rows=5, fine=False)
    for x, y, z in line[::7]:
        length = rand.uniform(0.5, 1.6)
        bough.tube([(x, y - 0.3, z + 0.3, 0.025), (x + 0.12, y - 0.3 - length * 0.5, z + 0.35, 0.016), (x, y - 0.3 - length, z + 0.35, 0.004)], "2F5C4C", "A8E08F", 4)
        for j in range(5):
            u = (j + 1) / 6
            bough.petal((x + 0.12 * sin(pi * u), y - 0.3 - length * u, z + 0.34), ((-1) ** j * 0.16, -0.12, 0.05), (0, 0, 1), 0.05, "2F5C4C", "A8E08F", (0, 0.05), rows=3, fine=False)
        bough.flower((x, y - 0.32 - length, z + 0.36), (0, -1, 0.35), 0.12, "D8659A", "FFD9B0", glow=0.7)

    # An open lily she can take hold of. The stalk joins it at the origin.
    grip = Part("Grip")
    grip.tube([(0, 0.34, 0, 0.075), (0, 0.12, 0, 0.1), (0, -0.05, 0, 0.13), (0, -0.16, 0, 0.05)], "3E7A52", "C9F29A", 9)
    for layer, (n, r, w, down, base, tip) in enumerate([(6, 0.62, 0.17, -0.35, "FF8A4C", "FFE59A"), (6, 0.46, 0.14, -0.75, "FFB458", "FFF8D0")]):
        for i in range(n):
            a = 2 * pi * (i + 0.5 * layer) / n
            grip.petal((0.06 * cos(a), -0.06, 0.06 * sin(a)), (r * cos(a), r * down, r * sin(a)), (0, 1, 0), w, base, tip, (0.5, 0.95), 0.25, 0.3, 7, 0.8, 0.14)
    for i in range(5):
        a = 2 * pi * i / 5
        grip.tube([(0, -0.12, 0, 0.012), (0.07 * cos(a), -0.32, 0.07 * sin(a), 0.01), (0.12 * cos(a), -0.46, 0.12 * sin(a), 0.008)], "FFE9A0", glow=0.9, n=4, steps=3)
        grip.blob((0.12 * cos(a), -0.48, 0.12 * sin(a)), (0.035,) * 3, "FFFBE0", glow=1, n=6)
    for i in range(4):
        a = 2 * pi * i / 4 + 0.6
        grip.petal((0, 0.12, 0), (0.24 * cos(a), 0.2, 0.24 * sin(a)), (0, 1, 0), 0.07, "3E7A52", "C9F29A", bend=-0.3, rows=4)


def wind(rand):
    # A trumpet flower rooted far below. The updraft is its breath.
    horn = Part("Horn")
    rows = []
    profile = through([(0.3, -3.2), (0.42, -2.4), (0.62, -1.6), (0.82, -0.9), (1.16, -0.35), (1.62, 0), (1.95, 0.02)], 4)
    for i, (r, y) in enumerate(profile):
        u = i / (len(profile) - 1)
        rows.append([(r * cos(a) * (1 + 0.13 * u**3 * cos(6 * a)), y + 0.2 * u**4 * cos(6 * a), r * 0.72 * sin(a) * (1 + 0.13 * u**3 * cos(6 * a))) for a in (2 * pi * j / 48 for j in range(48))])
    horn.grid(rows, lambda i, j, p: (*mix(mix("3C1C70", "9A55D8", i / len(rows)), "F9D0FF", 0.75 * smooth(0.8, 1, i / len(rows)) + 0.2 * (j % 8 == 0)), 0.1 + 0.55 * smooth(0.75, 1, i / len(rows))), True)
    horn.blob((0, -0.75, 0), (0.75, 0.2, 0.55), "9FFFF0", "FFFFFF", 1, 14)
    for k in range(3):
        horn.tube([(0.22 * cos(a + y * 0.4), y, 0.2 * sin(a + y * 0.4), w) for a in [k * 2.09] for y, w in [(-22, 0.5), (-15, 0.36), (-9, 0.26), (-5, 0.2), (-2.9, 0.2)]], "1D2348", "5E8F92", 8, flute=0.08, steps=8)
    for i in range(10):
        a = 2 * pi * i / 10
        horn.petal((0.3 * cos(a), -3, 0.25 * sin(a)), (0.75 * cos(a), 0.9, 0.5 * sin(a)), (cos(a), 0, sin(a) + 0.01), 0.2, "1F4A52", "7CCFA8", (0, 0.06), bend=-0.25)
    for i in range(22):
        y = rand.uniform(-9, -3)
        a = rand.uniform(0, pi)
        s = 1 if cos(a) > 0 else -1
        horn.petal((0.3 * cos(a), y, 0.25), (s * rand.uniform(0.5, 1.3), rand.uniform(0, 0.7), rand.uniform(0, 0.4)), (0, 1, 0.5), 0.17, "1F3A55", "66C2B4", (0, 0.05), bend=-0.3)


def thorns(rand):
    # A knot of old bramble. Its heart smoulders so it reads against the cloud.
    barb = Part("Barb")
    dark, lit, sting = "1A0A1E", "7A3050", "FF5C7E"
    for k in range(9):
        tilt = rand.uniform(0, pi)
        lean = rand.uniform(-0.9, 0.9)
        r = rand.uniform(0.34, 0.58)
        n = 28
        pts = []
        for i in range(n + 1):
            a = 2 * pi * i / n
            wob = r * (1 + 0.13 * sin(3 * a + k))
            v = Vector((cos(a) * wob, sin(a) * wob * cos(tilt), sin(a) * wob * sin(tilt)))
            pts.append((v.x * cos(lean) - v.y * sin(lean), v.x * sin(lean) + v.y * cos(lean), v.z, 0.062 + 0.016 * sin(5 * a)))
        barb.tube(pts, dark, lit, 7, flute=0.1, steps=1)
        for i in range(0, n, 3):
            at = Vector(pts[i][:3])
            out = (at.normalized() + Vector((rand.uniform(-0.5, 0.5), rand.uniform(-0.5, 0.5), rand.uniform(-0.3, 0.3)))).normalized()
            size = rand.uniform(0.2, 0.42)
            barb.tube([(*at, 0.052), (*(at + out * size * 0.45), 0.03), (*(at + out * size + Vector((0, 0.04, 0))), 0.001)], lit, "B04464", 5, tip=sting, glow=0.32, steps=2)
    barb.blob((0, 0, 0), (0.3, 0.3, 0.3), "FF1E4E", "FF9A9A", 1, 14)
    # The strand it hangs by climbs into the dark.
    for k in range(2):
        pts = [(0.09 * cos(y * 1.3 + k * pi) + 0.16 * sin(y * 0.4), y, 0.09 * sin(y * 1.3 + k * pi), 0.055) for y in [0.35 + i * 0.4 for i in range(76)]]
        barb.tube(pts, dark, lit, 6, steps=1)
        for i in range(1, 76, 2):
            x, y, z, _ = pts[i]
            s = 1 if (i // 2 + k) % 2 else -1
            barb.tube([(x, y, z, 0.04), (x + s * 0.11, y - 0.05, z, 0.022), (x + s * 0.24, y - 0.02, z, 0.001)], lit, "B04464", 4, tip=sting, glow=0.15, steps=2)


def drifters(rand):
    # A paper lantern jelly: ribbed bell, bright heart, trailing frills. The runtime lets them stream.
    jelly = Part("Jelly")
    rows = []
    for i in range(10):
        a = pi * 0.56 * i / 9
        rows.append([(0.42 * sin(a) * cos(b) * (1 + 0.05 * cos(8 * b) * sin(a)), 0.36 * cos(a), 0.42 * sin(a) * sin(b) * (1 + 0.05 * cos(8 * b) * sin(a))) for b in (2 * pi * j / 32 for j in range(32))])
    jelly.grid(rows, lambda i, j, p: (*mix(mix("FFDFA0", "FF8FB8", i / 9), "FFF9E0", 0.6 * (j % 4 == 0)), 0.55 + 0.4 * (i >= 8) + 0.2 * (j % 4 == 0)), True, True)
    for i in range(9):
        a = 2 * pi * i / 9
        r, l = (0.36, 0.8) if i % 2 else (0.18, 1.35)
        jelly.petal((r * cos(a), -0.05, r * sin(a)), (0.05 * cos(a), -l, 0.05 * sin(a)), (cos(a), 0, sin(a)), 0.05, "FFC0D0", "8FD8FF", (0.9, 0.25), rows=9, point=0.35)
    fish = Part("Lightfish")
    rows = []
    for i in range(11):
        u = i / 10
        x = 0.3 - 0.52 * u
        h = 0.1 * sin(pi * (0.04 + 0.9 * u) ** 0.75) + 0.008
        rows.append([(x, h * cos(a), h * 0.45 * sin(a)) for a in (2 * pi * j / 8 for j in range(8))])
    fish.grid(rows, lambda i, j, p: (*mix("FFF6D0", "58D8FF", i / 9), 0.9), True, True)
    for s in (-1, 1):
        fish.petal((-0.2, 0, 0), (-0.26, s * 0.17, 0), (0, 0, 1), 0.06, "7BE4FF", "E8D8FF", (0.8, 0.5), rows=4)
        fish.petal((0.08, s * 0.08, 0), (-0.2, s * 0.13, 0), (0, 0, 1), 0.05, "7BE4FF", "E8D8FF", (0.8, 0.4), rows=3)


if __name__ == "__main__":
    import moonwhale

    bpy.ops.wm.read_factory_settings(use_empty=True)
    moonwhale.build(sys.modules[__name__], random.Random(11))
    for make in (wheel, vine, wind, thorns, drifters):
        make(random.Random(5))
    nodes = {}
    for part in parts:
        part.finish(nodes)
        print(part.name, len(part.verts))
    bpy.ops.export_scene.gltf(
        filepath=str(Path(__file__).resolve().parents[2] / "public/assets/models/wonders.glb"),
        export_format="GLB", export_yup=True, export_apply=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=True,
    )
