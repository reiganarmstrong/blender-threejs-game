"""The dawn form: hair, crown, petal gown, wings and staff for the girl, mane, antlers and plume
for the hound. Every piece is authored in the space of the joint it will hang from.
X right, Y up, Z toward the camera, as in build_cast.py.

Vertices carry more than paint, so the pieces can grow and flow in the shader:
  colour alpha  when the piece starts to grow, 0 first and 1 last
  uv            along the piece from root to tip, and across it
  _spine        the middle of the piece at this point, which a growing tip narrows onto
"""

import math
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
pi, cos, sin = math.pi, math.cos, math.sin


def xyz(p):
    return Vector((p[0], -p[2], p[1]))


def linear(c):
    return [((int(c[i : i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)]


def ramp(stops, u):
    """Blend painted stops, given as (position, colour)."""
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        if u <= b:
            k = max(0, (u - a) / (b - a))
            k = k * k * (3 - 2 * k)
            return [x + (y - x) * k for x, y in zip(linear(ca), linear(cb))]
    return linear(stops[-1][1])


def curve(knots, u):
    """A smooth path through the knots."""
    f = min(max(u, 0), 1) * (len(knots) - 1)
    i = min(int(f), len(knots) - 2)
    f -= i
    a, b, c, d = [Vector(knots[max(0, min(j, len(knots) - 1))]) for j in (i - 1, i, i + 1, i + 2)]
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


def lerp(row, u):
    f = min(max(u, 0), 1) * (len(row) - 1)
    i = min(int(f), len(row) - 2)
    return row[i] + (row[i + 1] - row[i]) * (f - i)


class Piece:
    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.colors, self.uvs, self.spines = [], [], [], [], []

    def add(self, p, color, order, u, v, spine):
        self.verts.append(xyz(p))
        self.colors.append((*color, order))
        self.uvs.append((u, v))
        self.spines.append(Vector(spine))

    def strand(self, knots, widths, stops, order=0, across=(1, 0, 0), flat=0.5, n=10, steps=22):
        """A lock of hair or a stem: a tapered tube, flattened across its width."""
        start = len(self.verts)
        across = Vector(across).normalized()
        for i in range(steps + 1):
            u = i / steps
            p = curve(knots, u)
            along = (curve(knots, u + 0.02) - curve(knots, u - 0.02)).normalized()
            across = (across - along * across.dot(along)).normalized()
            up = along.cross(across)
            w = max(0.0006, lerp(widths, u))
            for j in range(n):
                a = 2 * pi * j / n
                q = p + across * cos(a) * w + up * sin(a) * w * flat
                self.add(q, ramp(stops, u), order, u, abs(2 * j / n - 1), p)
                if i:
                    k = (j + 1) % n
                    b = start + (i - 1) * n
                    self.faces.append((b + j, b + k, b + n + k, b + n + j))

    def petal(self, knots, width, stops, order=0, across=(1, 0, 0), cup=0.25, bend=0, full=0.8, steps=12, wave=0):
        """A creased blade that leaves its root narrow, swells and comes to a point.
        `bend` wraps the width round a body of that radius. `wave` ruffles the rim."""
        start = len(self.verts)
        across = Vector(across).normalized()
        cols = [-1, -0.9, -0.55, 0, 0.55, 0.9, 1]
        for i in range(steps + 1):
            u = i / steps
            p = curve(knots, u)
            along = (curve(knots, u + 0.02) - curve(knots, u - 0.02)).normalized()
            across = (across - along * across.dot(along)).normalized()
            lift = along.cross(across)
            w = width * max(0.004, sin(pi * (0.06 + 0.94 * u) ** full)) ** 0.75
            for v in cols:
                s = v * w
                q = p + across * s + lift * cup * abs(v) ** 1.6 * w
                if bend:
                    q -= lift * s * s / (2 * bend)
                q += lift * wave * abs(v) * sin(u * 13 + v * 2.2)
                self.add(q, ramp(stops, u), order, u, (v + 1) / 2, p)
            if i:
                b = start + (i - 1) * 7
                self.faces += [(b + j, b + j + 1, b + 8 + j, b + 7 + j) for j in range(6)]

    def bead(self, at, size, color, order=0):
        at = Vector(at)
        self.strand([at + Vector((0, -size * 0.98, 0)), at, at + Vector((0, size * 0.98, 0))],
                    [size * sin(pi * k / 8) for k in range(9)], [(0, color), (1, color)], order, flat=1, n=9, steps=8)

    def blossom(self, at, facing, size, order, petals=5, stops=None, open=0.6):
        """Petals about a golden heart, looking along `facing`."""
        stops = stops or bloom
        at, facing = Vector(at), Vector(facing).normalized()
        side = facing.cross(Vector((0.1, 1, 0.05))).normalized()
        up = side.cross(facing)
        for ring, (count, scale, lean) in enumerate([(petals, 1, open), (petals, 0.62, open + 0.5)]):
            for k in range(count):
                a = 2 * pi * (k + ring * 0.5) / count
                out = side * cos(a) + up * sin(a)
                r = size * scale
                self.petal([at, at + out * r * 0.45 + facing * r * lean * 0.5, at + out * r + facing * r * lean * 0.55],
                           r * 0.4, stops, min(1, order + 0.02 * k + 0.05 * ring), facing.cross(out), 0.3, steps=7, full=1.15)
        self.bead(at + facing * size * 0.16, size * 0.17, "FFE27A", order)

    def build(self):
        mesh = bpy.data.meshes.new(self.name + "Mesh")
        mesh.from_pydata(self.verts, [], self.faces)
        paint = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
        for v, c in zip(paint.data, self.colors):
            v.color = c
        # The exporter only turns positions, so this one is already in the game's axes.
        spine = mesh.attributes.new(name="_SPINE", type="FLOAT_VECTOR", domain="POINT")
        for v, p in zip(spine.data, self.spines):
            v.vector = p
        uv = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            u, v = self.uvs[loop.vertex_index]
            uv.data[loop.index].uv = (u, 1 - v)
        for f in mesh.polygons:
            f.use_smooth = True
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


# Night at the root, the rose of first light, then the sun on the tips.
dawn = [(0, "3B1838"), (0.26, "7C1E58"), (0.5, "E63E6C"), (0.76, "FF8E4C"), (1, "FFE7A0")]
rose = [(0, "4A1B52"), (0.24, "94276A"), (0.52, "EE4F78"), (0.8, "FF9C66"), (1, "FFE4AC")]
plume = [(0, "5E1A4C"), (0.3, "D63B68"), (0.62, "FF8B62"), (1, "FFE9B8")]
bloom = [(0, "FF7A8E"), (0.45, "FFC0B4"), (1, "FFF6E0")]
leafy = [(0, "C27A1E"), (0.5, "F6BE4A"), (1, "FFF3B4")]
gilt = [(0, "E79A2C"), (1, "FFDF7E")]
ivory = [(0, "D98A6A"), (0.5, "FFD9AE"), (1, "FFF4D6")]


def girl_hair():
    p = Piece("DawnHair")
    # The outer fall leaves from under her everyday hair and lifts off her back as it runs out.
    for i in range(15):
        f = (i - 7) / 7
        a = f * 1.62
        k = 0.5 + 0.5 * sin(i * 2.4)
        long = 1 - 0.2 * f * f + 0.12 * k
        sx, cz = sin(a), -cos(a)
        curl = 0.07 * sin(i * 1.9 + 0.5)
        knots = [
            (0.34 * sx, 0.05, 0.31 * cz - 0.04),
            (0.385 * sx, -0.2, 0.35 * cz - 0.09),
            (0.42 * sx + curl * 0.4, -0.46 * long, 0.35 * cz - 0.16),
            (0.49 * sx - curl, -0.74 * long, 0.38 * cz - 0.24),
            (0.60 * sx + curl, -0.95 * long, 0.46 * cz - 0.33),
            (0.70 * sx + curl * 2.4, (-1.02 + 0.11 * k) * long, 0.60 * cz - 0.42),
            (0.74 * sx + curl * 3.6, (-0.95 + 0.16 * k) * long, 0.70 * cz - 0.49),
        ]
        p.strand(knots, [0.045, 0.088, 0.097, 0.09, 0.07, 0.036, 0.001], dawn, 0.05 + 0.4 * abs(f), (cos(a), 0, sin(a)), 0.52, 10, 28)
    # Fine flyaway locks part from it and catch the light.
    for i in range(16):
        f = (i - 7.5) / 7.5
        a = f * 1.5
        k = 0.5 + 0.5 * sin(i * 3.7 + 1)
        sx, cz = sin(a), -cos(a)
        curl = 0.13 * sin(i * 2.6)
        p.strand([
            (0.37 * sx, -0.12, 0.34 * cz - 0.08),
            (0.44 * sx, -0.4, 0.40 * cz - 0.15),
            (0.55 * sx + curl * 0.5, -0.62 - 0.12 * k, 0.47 * cz - 0.26),
            (0.66 * sx - curl * 0.6, -0.84 - 0.16 * k, 0.60 * cz - 0.4),
            (0.80 * sx + curl, -0.86 - 0.1 * k, 0.78 * cz - 0.52),
            (0.86 * sx + curl * 1.6, -0.72 - 0.05 * k, 0.88 * cz - 0.6),
        ], [0.012, 0.028, 0.03, 0.024, 0.014, 0.0008], dawn, 0.35 + 0.6 * k, (cos(a), 0, sin(a)), 0.45, 7, 24)
    # Two locks fall in front of the shoulders and frame her face.
    for s in (-1, 1):
        for j in range(2):
            p.strand([
                (s * 0.335, -0.02 - 0.05 * j, 0.14 - 0.08 * j),
                (s * (0.385 + 0.02 * j), -0.28, 0.16 - 0.06 * j),
                (s * (0.40 + 0.03 * j), -0.5, 0.225 - 0.07 * j),
                (s * (0.385 + 0.06 * j), -0.7, 0.27 - 0.07 * j),
                (s * (0.43 + 0.05 * j), -0.86 + 0.08 * j, 0.3 - 0.07 * j),
                (s * (0.49 + 0.04 * j), -0.88 + 0.1 * j, 0.31 - 0.09 * j),
            ], [0.03, 0.052, 0.054, 0.044, 0.024, 0.001], dawn, 0.12 + 0.1 * j, (0.6, 0, -s * 0.8), 0.55, 9, 24)
    return p


def girl_crown():
    p = Piece("DawnCrown")

    def rim(a, y=0.25, out=0.0):
        return Vector(((0.43 + out) * sin(a) - 0.018, y, (0.408 + out) * cos(a) - 0.015))

    # A vine of gold runs round the beret, then leaves and blossoms open along it.
    for k in range(2):
        knots = [rim(2 * pi * i / 24 + 0.3, 0.252 + 0.014 * sin(i * pi / 2 + k * pi), 0.012 + 0.012 * cos(i * pi / 2 + k * pi)) for i in range(25)]
        p.strand(knots, [0.004, 0.011, 0.011, 0.011, 0.004], gilt, 0, (0, 1, 0), 1, 6, 72)
    big = [(-0.68, 0.17), (-0.12, 0.125), (0.42, 0.15), (0.98, 0.115), (1.6, 0.135), (2.35, 0.12), (3.14, 0.15), (3.95, 0.12), (4.7, 0.14), (5.2, 0.11)]
    for i, (a, r) in enumerate(big):
        o = 0.15 + 0.6 * i / len(big)
        out = Vector((sin(a), 0.42, cos(a)))
        p.blossom(rim(a, 0.268, 0.016), out, r, o, 5 + i % 2)
        for s in (-1, 1):
            b = a + s * 0.19
            at = rim(a + s * 0.07, 0.256, 0.01)
            tip = rim(b + s * 0.07, 0.27 + (0.085 if (i + (s > 0)) % 2 else -0.045), 0.075)
            p.petal([at, (at + tip) / 2 + Vector((sin(b), 0.3, cos(b))) * 0.03, tip], 0.036, leafy, o * 0.8, (0, 1, 0), 0.2, steps=7)
    # Three sprigs rise like a small diadem over her brow.
    for a, h in ((-0.42, 0.2), (0.12, 0.27), (0.66, 0.19)):
        base = rim(a, 0.29, 0.01)
        out = Vector((sin(a), 0, cos(a)))
        top = base + out * 0.075 + Vector((0, h, 0))
        p.strand([base, base + out * 0.055 + Vector((0, h * 0.5, 0)), top], [0.011, 0.009, 0.004], gilt, 0.45, flat=1, n=6, steps=10)
        for j in range(3):
            for s in (-1, 1):
                q = base.lerp(top, 0.3 + 0.24 * j) + out * 0.03
                side = Vector((cos(a), 0, -sin(a))) * s
                p.petal([q, q + side * 0.034 + Vector((0, 0.028, 0)) + out * 0.012, q + side * 0.05 + Vector((0, 0.075, 0))], 0.017, leafy, 0.55 + 0.08 * j, out, 0.2, steps=6)
        p.blossom(top, (out + Vector((0, 0.9, 0))), 0.055, 0.8, 5, open=0.9)
    return p


def girl_gown():
    p = Piece("DawnGown")
    # Three layers of petals fall from the waist, longer at the back, tips flicked out.
    for ring, (count, turn, top, r0, r1, low, wide, o) in enumerate([
        (9, 0.5, 0.74, 0.30, 0.50, 0.30, 0.175, 0.0),
        (9, 0.0, 0.80, 0.30, 0.55, 0.40, 0.165, 0.18),
        (7, 0.5, 0.86, 0.285, 0.52, 0.56, 0.135, 0.36),
    ]):
        for i in range(count):
            a = 2 * pi * (i + turn) / count
            sx, cz = sin(a), cos(a)
            back = 0.5 - 0.5 * cz
            y = low - 0.07 * back + 0.02 * sin(i * 2.7)
            z0 = -0.03
            r = r1 + 0.1 * back
            d = 0.86
            p.petal([
                (r0 * sx, top, r0 * d * cz + z0),
                ((r0 + 0.075) * sx, top - 0.14, (r0 + 0.075) * d * cz + z0),
                ((r0 + 0.15) * sx, (top + y) / 2 - 0.03, (r0 + 0.15) * d * cz + z0),
                ((r - 0.05) * sx, y + 0.05, (r - 0.05) * d * cz + z0),
                ((r + 0.075) * sx, y + 0.015, (r + 0.075) * d * cz + z0),
            ], wide, rose, o + 0.18 * back + 0.02 * i, (cz, 0, -sx), 0.12, 0.42, 0.72, 14, 0.006)
    # A mantle of petals over the shoulders, and a small upright collar.
    for ring, (count, turn, y0, r0, y1, r1, wide, o) in enumerate([
        (10, 0.0, 1.135, 0.215, 0.80, 0.445, 0.135, 0.42),
        (9, 0.5, 1.155, 0.2, 0.93, 0.40, 0.115, 0.52),
    ]):
        for i in range(count):
            a = 2 * pi * (i + turn) / count
            sx, cz = sin(a), cos(a)
            d = 0.8
            p.petal([
                (r0 * sx, y0, r0 * d * cz),
                ((r0 + 0.13) * sx, y0 - 0.05, (r0 + 0.1) * d * cz),
                ((r1 - 0.015) * sx, (y0 + y1) / 2, (r1 - 0.02) * d * cz),
                ((r1 + 0.045) * sx, y1, (r1 + 0.045) * d * cz),
            ], wide, rose if ring == 0 else [(0, "8E2A6E"), (0.4, "F0638A"), (1, "FFDCA8")], o + 0.03 * i, (cz, 0, -sx), 0.12, 0.3, 0.78, 11)
    # The sash: braided gold, a sun at the front and long ribbons behind.
    for k in range(3):
        knots = []
        for i in range(41):
            a = 2 * pi * i / 40
            w = 2 * pi * (i / 40 * 9 + k / 3)
            knots.append(((0.305 + 0.014 * cos(w)) * sin(a), 0.822 + 0.02 * sin(w), (0.265 + 0.014 * cos(w)) * cos(a) - 0.012))
        p.strand(knots, [0.013, 0.013], gilt, 0.3, (0, 1, 0), 1, 6, 80)
    for at, size, o in (((0, 1.085, 0.262), 0.062, 0.6), ((0, 0.822, 0.272), 0.05, 0.4)):
        for i in range(12):
            a = 2 * pi * i / 12
            out = Vector((sin(a), cos(a), 0))
            r = size * (1.75 if i % 2 else 1.25)
            p.petal([Vector(at), Vector(at) + out * r * 0.6 + Vector((0, 0, 0.022)), Vector(at) + out * r + Vector((0, 0, 0.004))], size * 0.27, leafy, o, (cos(a), -sin(a), 0), 0.3, steps=6)
        p.bead(Vector(at) + Vector((0, 0, 0.025)), size * 0.55, "FFF0B8", o)
    for s in (-1, 1):
        # A soft bow, then two tails that flow with her hair.
        p.petal([(0, 0.83, -0.30), (s * 0.14, 0.93, -0.35), (s * 0.29, 0.86, -0.39), (s * 0.31, 0.79, -0.38)], 0.075, ivory, 0.5, (0, 1, 0.2), 0.3, steps=12)
        for j in range(2):
            p.petal([(s * 0.015, 0.82, -0.30), (s * (0.09 + 0.05 * j), 0.66, -0.43 - 0.03 * j), (s * (0.10 + 0.12 * j), 0.48, -0.56 - 0.05 * j),
                     (s * (0.2 + 0.09 * j), 0.36 + 0.05 * j, -0.74 - 0.05 * j), (s * (0.24 + 0.14 * j), 0.35 + 0.09 * j, -0.9 + 0.02 * j)],
                    0.052 - 0.01 * j, ivory, 0.55 + 0.15 * j, (1, 0.3, 0), 0.15, full=0.6, steps=18)
        # Filigree climbs the bodice and curls away either side of the clasp.
        def on(x, y, r=0.262):
            return (x, y, math.sqrt(max(0.0, 1 - (x / r) ** 2)) * 0.224 + 0.012)
        p.strand([on(s * 0.02, 0.86), on(s * 0.10, 0.91), on(s * 0.13, 0.985), on(s * 0.075, 1.02), on(s * 0.045, 0.98), on(s * 0.075, 0.955)],
                 [0.004, 0.009, 0.009, 0.007, 0.002], gilt, 0.5, (0, 0, 1), 1, 6, 30)
    # Scrolls of gold wander down the front petals.
    for i in range(9):
        a = 2 * pi * i / 9
        def on(f, off):
            b = a + off
            r = 0.355 + 0.165 * f
            return (r * sin(b), 0.68 - 0.22 * f, (r * 0.86 + 0.006) * cos(b) - 0.03)
        p.bead(on(0.5, 0), 0.013, "FFEFB0", 0.62)
        for s in (-1, 1):
            p.strand([on(0.42, 0), on(0.62, s * 0.09), on(0.8, s * 0.16), on(0.66, s * 0.23), on(0.55, s * 0.17), on(0.64, s * 0.14)],
                     [0.003, 0.0065, 0.0065, 0.005, 0.001], gilt, 0.55, (0, 1, 0), 1, 5, 20)
    return p


def girl_wings():
    # Leaves of light, long at the top. The shader fans them open and folds them down her back.
    result = []
    for s in (-1, 1):
        p = Piece("DawnWing" + str(s))
        leaves = [(1.12, 1.16, 0.165), (0.80, 1.22, 0.175), (0.46, 1.06, 0.165), (0.10, 0.84, 0.145), (-0.30, 0.64, 0.12), (-0.72, 0.46, 0.095)]
        for i, (angle, length, width) in enumerate(leaves):
            out = Vector((s * cos(angle), sin(angle), -0.18 - 0.04 * i))
            up = Vector((-s * sin(angle), cos(angle), 0))
            root = Vector((s * 0.02, 0, -0.012 * i))
            p.petal([root, root + out * length * 0.36 + up * 0.055, root + out * length * 0.72 + up * 0.05, root + out * length - up * 0.045],
                    width, [(0, "E0486E"), (0.3, "FF7288"), (0.65, "FFAE92"), (1, "FFE8C8")], i / 6, up, 0.16, full=0.9, steps=16, wave=0.004)
        p.blossom((s * 0.01, 0, -0.03), (s * 0.3, 0.1, -1), 0.075, 0.1)
        result.append(p)
    return result


def girl_staff():
    p = Piece("DawnStaff")

    # Distance along the grip, offset in the plane of the swing, and offset toward the side.
    def pt(d, w=0.0, h=0.0):
        return Vector((h, 0.64 * d + 0.768 * w, 0.768 * d - 0.64 * w))

    bark = [(0, "8A4A2A"), (0.5, "F0C58A"), (1, "FFF2D0")]
    p.strand([pt(-0.3, 0.05), pt(-0.18, 0.0), pt(0.1, 0.012), pt(0.35, -0.012), pt(0.62, 0.02)], [0.012, 0.036, 0.04, 0.037, 0.034], bark, 0, flat=1, n=9, steps=22)
    for k in range(2):
        knots = [pt(-0.26 + 0.86 * i / 24, 0.047 * cos(i * 0.92 + k * pi), 0.047 * sin(i * 0.92 + k * pi)) for i in range(25)]
        p.strand(knots, [0.004, 0.011, 0.011, 0.008], gilt, 0.05, flat=1, n=6, steps=70)
    p.bead(pt(-0.31, 0.055), 0.036, "FFE9A0", 0)
    # The blade is one long petal of light, folded along a golden spine and curving like a young moon.
    glow = [(0, "C22A5E"), (0.28, "FF6C6E"), (0.62, "FFB878"), (1, "FFF6D8")]
    for h in (-1, 1):
        p.petal([pt(0.56, 0, h * 0.02), pt(0.85, -0.075, h * 0.03), pt(1.2, -0.055, h * 0.022), pt(1.5, 0.05, h * 0.01), pt(1.72, 0.22, 0)],
                0.105, glow, 0.25, pt(0, 1), -0.22 * h, full=0.72, steps=22)
    p.strand([pt(0.5), pt(0.85, -0.075), pt(1.2, -0.055), pt(1.5, 0.05), pt(1.7, 0.21)], [0.03, 0.026, 0.02, 0.012, 0.001], gilt, 0.2, flat=1, n=7, steps=26)
    # Two smaller petals guard the hilt, and a blossom opens where wood becomes light.
    for s, w, reach in ((1, 0.27, 0.36), (-1, -0.25, 0.3)):
        p.petal([pt(0.54), pt(0.62, w * 0.62), pt(0.6 + reach * 0.5, w), pt(0.6 + reach, w * 0.78)], 0.052, glow, 0.35, (1, 0, 0), 0.3, steps=12)
        p.strand([pt(0.45), pt(0.42, s * 0.12), pt(0.3, s * 0.17), pt(0.27, s * 0.1), pt(0.33, s * 0.085)], [0.012, 0.012, 0.009, 0.006, 0.001], gilt, 0.3, flat=1, n=6, steps=18)
    for h in (-1, 1):
        p.blossom(pt(0.57, 0.0, h * 0.035), pt(0.35, 0.15, h), 0.125, 0.45, 6, open=0.4)
        p.blossom(pt(0.3, 0.05 * h, h * 0.04), pt(0.1, 0.5 * h, h), 0.055, 0.6, open=0.5)
    for i in range(5):
        d = 0.12 + 0.1 * i
        s = 1 if i % 2 else -1
        q = pt(d, s * 0.04)
        p.petal([q, q + pt(0.05, s * 0.05), q + pt(0.13, s * 0.075)], 0.024, leafy, 0.35 + 0.08 * i, (1, 0, 0), 0.25, steps=6)
    return p


def hound_mane():
    p = Piece("DawnMane")
    # Rows of light burst from the collar and stream back over his shoulders, clear of the sweater's middle.
    for row, (count, z, r, reach, back, width, o) in enumerate([
        (21, 0.40, 0.235, 0.27, 0.08, 0.05, 0.0),
        (21, 0.34, 0.255, 0.33, 0.18, 0.054, 0.22),
        (18, 0.28, 0.262, 0.25, 0.25, 0.05, 0.42),
    ]):
        for i in range(count):
            a = 2 * pi * (i + 0.5 * (row % 2)) / count
            sx, cy = sin(a), cos(a)
            k = 0.5 + 0.5 * sin(i * 2.9 + row * 1.7)
            # Short under the chin, so his chest and forelegs stay free.
            top = 0.62 + 0.38 * max(0, cy + 0.35) / 1.35
            l = reach * top * (0.85 + 0.3 * k)
            twist = 0.09 * sin(i * 1.8 + row)
            lift = 0.05 * k
            root = Vector((r * 0.92 * sx, 0.68 + r * 0.98 * cy, z))
            out = Vector((sx, cy, 0))
            side = Vector((cy, -sx, 0))
            p.strand([
                root,
                root + out * l * 0.4 + Vector((0, 0, 0.02 - back * 0.16)),
                root + out * l * 0.78 + side * twist * 0.4 + Vector((0, lift * 0.4, -back * 0.55)),
                root + out * l * 1.02 + side * twist + Vector((0, lift, -back * 1.02)),
                root + out * l * 1.08 + side * twist * 1.8 + Vector((0, lift * 1.9, -back * 1.5)),
            ], [0.05, width, width * 0.92, width * 0.5, 0.001], plume, o + 0.3 * k, side, 0.5, 9, 16)
    return p


def hound_crown():
    p = Piece("DawnAntlers")
    horn = [(0, "A8582C"), (0.35, "F4B65A"), (1, "FFF6D2")]
    for s in (-1, 1):
        # Two slim boughs, more branch than bone, with buds on every tine.
        beam = [(s * 0.085, 0.20, -0.03), (s * 0.135, 0.33, -0.075), (s * 0.235, 0.45, -0.10), (s * 0.275, 0.60, -0.055), (s * 0.235, 0.735, 0.0)]
        p.strand(beam, [0.03, 0.026, 0.021, 0.014, 0.003], horn, 0, (0, 0, 1), 1, 8, 20)
        for at, tip, o in ((0.3, (s * 0.085, 0.47, 0.06), 0.25), (0.52, (s * 0.385, 0.565, -0.11), 0.35), (0.74, (s * 0.38, 0.735, -0.02), 0.45)):
            q = curve(beam, at)
            tip = Vector(tip)
            p.strand([q, q.lerp(tip, 0.5) + Vector((s * 0.02, -0.025, 0)), tip], [0.016, 0.012, 0.002], horn, o, (0, 0, 1), 1, 7, 10)
            p.blossom(tip, (tip - q) + Vector((0, 0, 0.09)), 0.052, o + 0.35, open=0.6)
            for d in (-1, 1):
                m = q.lerp(tip, 0.55)
                p.petal([m, m + Vector((d * 0.022, 0.035, 0.02)), m + Vector((d * 0.03, 0.085, 0.03))], 0.017, leafy, o + 0.25, (0, 0, 1), 0.2, steps=6)
        p.blossom(beam[-1], (-s * 0.2, 0.8, 0.45), 0.06, 0.8)
        # Tufts of light sweep back from the cheeks, behind the ears.
        for j in range(3):
            y = 0.02 - 0.1 * j
            p.strand([(s * 0.2, y, -0.03), (s * 0.30, y + 0.01, -0.09), (s * (0.38 - 0.02 * j), y - 0.03, -0.19), (s * (0.42 - 0.03 * j), y - 0.02 + 0.03 * j, -0.31)],
                     [0.045, 0.058, 0.04, 0.001], plume, 0.2 + 0.1 * j, (0, 1, 0), 0.5, 8, 14)
    # A lick of mane falls between them.
    for j in range(5):
        x = (j - 2) * 0.045
        p.strand([(x, 0.2, 0.05), (x * 1.2, 0.29, 0.03), (x * 1.5, 0.33 - 0.01 * abs(j - 2), -0.08), (x * 1.9, 0.29, -0.2), (x * 2.1, 0.3, -0.31)],
                 [0.03, 0.045, 0.043, 0.028, 0.001], plume, 0.15 + 0.06 * abs(j - 2), (1, 0, 0), 0.55, 8, 16)
    return p


def hound_tail():
    p = Piece("DawnTail")
    for i in range(11):
        a = 2 * pi * i / 11
        k = 0.5 + 0.5 * sin(i * 2.3)
        x, y = 0.05 * cos(a), 0.05 * sin(a)
        spread = 2.6 + 1.3 * k
        p.strand([
            (x, y, 0.0),
            (x * 1.7, 0.09 + y * 1.6, -0.12),
            (x * spread, 0.25 + y * spread * 0.8, -0.22 - 0.04 * k),
            (x * spread * 1.15, 0.43 + y * spread + 0.08 * k, -0.22 - 0.09 * k),
            (x * spread * 0.9, 0.58 + y * spread * 1.1 + 0.1 * k, -0.32 - 0.12 * k),
        ], [0.04, 0.062, 0.066, 0.04, 0.001], plume, 0.4 * k, (cos(a + pi / 2), sin(a + pi / 2), 0), 0.55, 8, 18)
    return p


def hound_paw():
    p = Piece("DawnPaw")
    # A cuff of gold, and light that streams off the heel like feathering on a great horse.
    ring = [(0.062 * sin(2 * pi * i / 20), -0.385 + 0.004 * cos(i), 0.062 * cos(2 * pi * i / 20) - 0.045) for i in range(21)]
    p.strand(ring, [0.012, 0.012], gilt, 0, (0, 1, 0), 1, 6, 30)
    for i in range(11):
        a = 2 * pi * i / 11
        sx, cz = sin(a), cos(a)
        k = 0.5 + 0.5 * sin(i * 2.6)
        heel = 0.5 - 0.5 * cz
        l = 0.06 + 0.1 * heel + 0.03 * k
        p.strand([
            (0.05 * sx, -0.37, 0.05 * cz - 0.045),
            (0.092 * sx, -0.43, 0.09 * cz - 0.035),
            (0.112 * sx, -0.485 + 0.03 * heel, (0.1 + 0.3 * l) * cz - 0.025),
            (0.118 * sx, -0.50 + 0.10 * heel + 0.03 * k, (0.1 + l) * cz - 0.03),
        ], [0.02, 0.034, 0.026, 0.001], plume, 0.2 + 0.4 * k, (cz, 0, -sx), 0.55, 7, 12)
    return p


pieces = [girl_hair(), girl_crown(), girl_gown(), *girl_wings(), girl_staff(), hound_mane(), hound_crown(), hound_tail(), hound_paw()]
for piece in pieces:
    piece.build()
    print(piece.name, len(piece.faces) * 2, "triangles")
out = Path(__file__).resolve().parents[2] / "public/assets/models/radiance.glb"
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_yup=True, export_apply=True,
    export_vertex_color="ACTIVE", export_all_vertex_colors=True, export_attributes=True, export_materials="NONE")
